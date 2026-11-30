# Comments

A comment says what the code cannot. Agents read comments as current facts, so a comment that repeats the code or tells its history goes stale and misleads the next change.

Write a comment for:

- a reason or constraint the code does not show: why a path must be resolved, why a limit is 4 times longer;
- outside behavior the code depends on: a CLI flag's effect, a provider's timeout;
- units, formats and when a value is absent: `Seconds; absent when the source gives no timing`;
- a one- or two-line file header that says what the file is for;
- tool directives (`@ts-expect-error`, `oxlint-disable-next-line`), each with its reason.

Do not write:

- history: what the code used to do, who changed it, "we found";
- measurements and their dates: they go in [learnings](LEARNINGS.md);
- plan tags: "phase 2", "ADR 0005", "finding 1", "vision step 3". Link the decision from the doc that owns it instead;
- PR numbers and commit hashes: they belong in the commit message;
- commented-out code: git keeps it;
- a doc that repeats the name: `/** Locks that were removed. */` on `removed`.

`node scripts/comment-check.mjs` enforces the mechanical part (history, measurements, plan tags, PR and commit references, commented-out code) as part of `pnpm lint`. Pass file paths to check only those. A name-repeating doc is a review judgement, not a check.
