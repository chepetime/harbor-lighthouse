# Factory definition (Open Factory Spec)

This directory describes Harbor Lighthouse as an [Open Factory Spec](https://github.com/warpdotdev/open-factory-spec) (OFS) v0.1 tree. `factory.yaml` is the entry point.

The runtime does not read this tree yet. Its values must match the code, and `pnpm check:factory` (part of `pnpm lint`) fails when they do not:

- every file validates against the vendored OFS schemas in [`vendor/open-factory-spec`](../vendor/open-factory-spec/README.md);
- the OFS cross-file rules that apply to the sections present hold (for example one forge per repository);
- `workerDefaults` equals the agent defaults in `packages/core/src/agent-profiles.ts`.

## Harbor extensions

Harbor-specific fields live under `x-harbour`, as OFS allows for `x-` keys:

- `projects: registered-at-runtime`: projects are registered with the backend, so `repositories` lists only this repository.
- `pending`: OFS sections not described yet. The check refuses a listed section that exists, so remove it from the list in the change that adds the section. While `workers` is pending, the OFS rule that a tree has exactly one foreman worker is not enforced.

## Adoption order

Each step describes one section and closes the gap it exposes:

1. Skeleton: `factory.yaml` and the check.
2. Workers: agent profiles as `workers/<name>/worker.md`, Mika as the foreman.
3. Skills and stage prompts.
4. Blueprint: the code loop and the feature flow; ladders and deterministic gates as extensions.
5. Governance: repository profiles as network policy, secrets and checks.
6. Automations: pickup and tending as declared triggers.
7. Scorers.
8. Benchmarks.
