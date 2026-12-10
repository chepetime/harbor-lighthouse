import { agentEnvironment, envNames, type AgentCli } from '@factory/core';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'definitions',
  'skills',
  'senior-pr-review',
);
/** A review turn with no new output for this long is stopped. Claude Code's Bash tool stops a
 * command after 10 minutes at most, so a working agent always writes output well within this. */
export const REVIEW_STALL_MS = Number(process.env.FACTORY_REVIEW_STALL_MS ?? 30 * 60_000);
/** Most one review turn may spend. */
export const REVIEW_TURN_BUDGET_USD = Number(process.env.FACTORY_REVIEW_BUDGET_USD ?? 25);
/** Most the child tasks of one review turn may spend together. */
export const REVIEW_DELEGATE_BUDGET_USD = Number(process.env.FACTORY_REVIEW_DELEGATE_BUDGET_USD ?? 10);

/**
 * The agent allowlist (packages/core/src/agent-env.ts), not the backend's environment. It also
 * keeps out CLAUDECODE and CLAUDE_CODE_*, so the agent does not think it is nested in the session
 * that started the backend.
 */
export function agentEnv(provider: AgentCli['id']): NodeJS.ProcessEnv {
  return agentEnvironment(provider, process.env, envNames(process.env.FACTORY_AGENT_ENV_ALLOW));
}
