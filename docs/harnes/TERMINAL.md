# Terminal workflow

1. Confirm `pwd` and `git status --short` in the assigned worktree.
2. Locate files with `rg --files <package>`; search the relevant symbol with `rg -n <symbol> <package>`. Read the matching range before expanding scope. The root `.ignore` hides the lockfile, generated RPC descriptor, recorded test streams, size baselines and dated planning snapshots from `rg`; add `--no-ignore-dot` when one of them is the subject. For Claude Code, a Read hook (`scripts/hooks/guard-large-reads.mjs`) refuses whole-file reads of those files and of any file over 500 lines or 64 KB; pass offset and limit, or set `FACTORY_ALLOW_LARGE_READS=1`. Send broad searches to the `explore-haiku` agent, which returns `file:line` conclusions.
3. Run the smallest check that exercises the changed behavior. A pure package test runs as `node --test packages/<package>/test/<name>.test.ts`; web uses Vitest, described in [browser checks](BROWSER.md). Rules about the repository itself (links, hooks, factory commits) run as `node --test tests/repo`.
4. Use [changed CI checks](../agents/ci.md) for cross-package changes. `pnpm check` is the full fallback when scope cannot be established.

Capture verbose command output in a session-specific temporary log and retain the command's actual exit status. Print a short failure excerpt and log path; expand only when diagnosis needs more. A filtered log with no matches is not proof of success. Batch independent reads; keep edits and dependent checks sequential.

Repeat a passing check only after a relevant edit or new evidence. After the same failure repeats, inspect its cause or change the hypothesis before retrying. Keep generated logs, request transcripts and dependencies out of exploratory searches unless they are the subject of the task. Preserve raw evidence without pasting it wholesale into the conversation.
