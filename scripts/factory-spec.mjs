#!/usr/bin/env node
// Validates factory/ as an Open Factory Spec tree: each file against the vendored JSON Schemas, the
// spec's cross-file rules for the sections present, and Harbor's own rules (x-harbour, and values
// that must equal the runtime's code). See factory/README.md.
// Usage: node scripts/factory-spec.mjs [tree]   (default: factory/)
import { existsSync, globSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { parse } from 'yaml';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const SCHEMAS = join(repo, 'vendor/open-factory-spec/schemas');

/** Where each schema-validated file lives in a tree, and whether it is YAML or frontmatter Markdown. */
const FILES = [
  { pattern: 'factory.yaml', schema: 'factory', format: 'yaml' },
  { pattern: 'workers/*/worker.md', schema: 'worker', format: 'markdown' },
  { pattern: 'automations/*/automation.md', schema: 'automation', format: 'markdown' },
  { pattern: 'runners/*.yaml', schema: 'runner', format: 'yaml' },
  { pattern: 'webhooks/*.yaml', schema: 'webhook', format: 'yaml' },
  { pattern: 'scorers/*/scorer.md', schema: 'scorer', format: 'markdown' },
  { pattern: 'benchmarks/*/suite.yaml', schema: 'benchmark-suite', format: 'yaml' },
  { pattern: 'benchmarks/*/tasks/*.yaml', schema: 'benchmark-task', format: 'yaml' },
];

/** OFS sections, each present when its directory exists (the blueprint lives in factory.yaml). */
export const SECTIONS = [
  'workers',
  'skills',
  'stages',
  'blueprint',
  'automations',
  'runners',
  'webhooks',
  'scorers',
  'benchmarks',
];

const HARBOUR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['projects', 'pending'],
  properties: {
    projects: { const: 'registered-at-runtime' },
    pending: { type: 'array', uniqueItems: true, items: { enum: SECTIONS } },
  },
};

const HARNESS_OF_PROVIDER = { claude: 'claude-code', codex: 'codex', pi: 'pi' };

function compiler() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  // The upstream schemas have no $id and reference each other by file name, so each gets a base URI.
  for (const file of readdirSync(SCHEMAS).filter((name) => name.endsWith('.schema.json'))) {
    const schema = JSON.parse(readFileSync(join(SCHEMAS, file), 'utf8'));
    ajv.addSchema({ ...schema, $id: `https://ofs.invalid/${file}` });
  }
  return {
    validate(name, value) {
      const check = ajv.getSchema(`https://ofs.invalid/${name}.schema.json`);
      return check(value) ? [] : check.errors.map((e) => `${e.instancePath || '/'} ${e.message}`);
    },
    harbour: ajv.compile(HARBOUR_SCHEMA),
  };
}

/** The YAML mapping of a file: the whole document, or the frontmatter of a Markdown file. */
export function readMapping(text, format) {
  const source = text.replace(/\r\n?/g, '\n');
  if (format === 'yaml') return parse(source, { uniqueKeys: true }) ?? {};
  const match = /^---\n([\s\S]*?\n)?---(\n|$)/.exec(source);
  if (!match) throw new Error('must begin with a --- frontmatter block closed by a --- line');
  return parse(match[1] ?? '', { uniqueKeys: true }) ?? {};
}

function sectionPresent(tree, factory, section) {
  if (section === 'blueprint') return factory?.blueprint !== undefined;
  return existsSync(join(tree, section));
}

function crossFileRules(tree, factory, pending) {
  const errors = [];
  const forges = factory.codeForges ?? [];
  if (forges.length > 1) {
    for (const repo of factory.repositories ?? []) {
      if (!repo.codeForge) errors.push(`factory.yaml: ${repo.owner}/${repo.name} must declare codeForge`);
    }
  }
  if (!pending.includes('workers')) {
    const roles = globSync('workers/*/worker.md', { cwd: tree }).map(
      (file) => readMapping(readFileSync(join(tree, file), 'utf8'), 'markdown').workerRole,
    );
    if (roles.length === 0) errors.push('workers: a factory must declare at least one worker');
    const foremen = roles.filter((role) => role === 'foreman').length;
    if (foremen !== 1) errors.push(`workers: exactly one worker must be the foreman, found ${foremen}`);
  }
  for (const section of pending) {
    if (sectionPresent(tree, factory, section)) {
      errors.push(`x-harbour.pending lists ${section}, which the tree now has; remove it from the list`);
    }
  }
  return errors;
}

/** Errors when workerDefaults differs from the agent defaults the runtime applies. */
export async function runtimeDefaultRules(factory) {
  const { AgentProfile, parseModelRef } = await import('../packages/core/src/index.ts');
  const model = AgentProfile.shape.model.parse(undefined);
  const effort = AgentProfile.shape.effort.parse(undefined);
  const expected = {
    type: HARNESS_OF_PROVIDER[parseModelRef(model).provider],
    model: parseModelRef(model).model ?? model,
    reasoningLevel: effort,
  };
  const actual = factory.workerDefaults?.harness ?? {};
  return Object.entries(expected)
    .filter(([key, value]) => actual[key] !== value)
    .map(
      ([key, value]) => `factory.yaml: workerDefaults.harness.${key} must be ${value}, as in AgentProfile`,
    );
}

function readTree(tree, ofs) {
  const errors = [];
  const values = new Map();
  for (const { pattern, schema, format } of FILES) {
    for (const file of globSync(pattern, { cwd: tree })) {
      if (lstatSync(join(tree, file)).isSymbolicLink()) {
        errors.push(`${file}: symbolic links are not followed in a factory tree`);
        continue;
      }
      try {
        const value = readMapping(readFileSync(join(tree, file), 'utf8'), format);
        values.set(file, value);
        errors.push(...ofs.validate(schema, value).map((message) => `${file}: ${message}`));
      } catch (error) {
        errors.push(`${file}: ${error.message}`);
      }
    }
  }
  return { errors, values };
}

/** Every rule violation in the tree, as `path: message` lines; empty when the tree is valid. */
export async function validateFactoryTree(tree) {
  if (!existsSync(join(tree, 'factory.yaml'))) return ['factory.yaml: missing'];
  const ofs = compiler();
  const { errors, values } = readTree(tree, ofs);
  const factory = values.get('factory.yaml');
  if (!factory) return errors;
  const extension = factory['x-harbour'];
  if (!ofs.harbour(extension)) {
    errors.push(...ofs.harbour.errors.map((e) => `factory.yaml: x-harbour${e.instancePath} ${e.message}`));
    return errors;
  }
  errors.push(...crossFileRules(tree, factory, extension.pending));
  errors.push(...(await runtimeDefaultRules(factory)));
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tree = join(repo, process.argv[2] ?? 'factory');
  const errors = await validateFactoryTree(tree);
  if (errors.length) {
    for (const error of errors) console.error(`${relative(repo, tree)}/${error}`);
    console.error(`factory-spec: ${errors.length} problem(s) in the factory tree (factory/README.md).`);
    process.exit(1);
  }
  console.log(`factory-spec: ${relative(repo, tree)}/ is a valid Open Factory Spec 0.1 tree.`);
}
