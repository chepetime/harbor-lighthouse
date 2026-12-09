# TODO

The tasks that remain to fulfill the [product vision](VISION.md), grouped by phase, then the earlier build steps and other follow-ups. The README lists what works today. [docs/vision/roadmap.md](docs/vision/roadmap.md) has the phases and exit criteria, and [docs/HANDOFF.md](docs/HANDOFF.md) has the background.

## Phase 0: baseline

- [ ] **Cancel during model output** and a provoked rate limit: not captured yet (see the baseline's "Not covered yet").
- [ ] **Codex cancel leaves the shell tool running** (baseline finding 1): stop the descendants or record cleanup as uncertain. Phase 2 interrupt, phase 4 cleanup record. *The app-server runner stops them and reports `clean` (verified); the default `codex exec` runner still reports `uncertain`.*
- [ ] **Codex loads `~/.agents/skills`** despite `--ignore-user-config` (finding 3).
- [ ] **Flaky cost assertion** in `packages/backend/test/features.test.ts:238`: once in about six full runs, the feature cost is 1.9 instead of 1.7, which suggests a step ran twice. It did not happen when the file ran alone.
- [ ] **Update dependencies from a fresh lockfile:** the Claude Agent SDK is at 0.3.323 (`packages/adapters-claude/package.json`, `TESTED_RUNTIMES` in `packages/core/src/agents.ts`). Run the update on current `main`, then capture new provider fixtures with `scripts/capture-provider-fixtures.ts` before raising the `TESTED_RUNTIMES` pin. An older attempt on a branch (SDK 0.3.331/0.3.332) went stale against `main` and was dropped.

## Phase 2: Codex app-server prototype

- [ ] **Failed resume:** tell a rejected session from a broken transport. A fresh start says so and gets context rebuilt from the task. *Done in the adapter: `CodexResumeRejected` (`resumeRejected: true`). Open: no caller does the fresh start with rebuilt context yet.*
- [ ] **Supplemental input and approvals:** only after a test against the pinned CLI. Tool screening stays refused for Codex until approval requests meet the step guard's controls. *The schema has `turn/steer`; not used, `supplementalInput: false`. Approval requests are declined; a guarded step is refused.*
- [ ] **App-server isolation:** app-server has no `--ignore-user-config`, so user MCP servers and skills load ([finding 2](docs/runtime-baseline.md#app-server-findings)). Fix before the flag becomes the default.
- [ ] **Runtime `inspect()`** of the installed CLI version (ADR 0005 moved it to phase 2): not done. The initialize answer carries the version in `userAgent`.

- [ ] **App-server descendant kill by PID:** survivors are killed by the PID listed before the close, about 3 s later. Check the command line too, so a reused PID is never killed.

## Phase 3: Claude consolidation

- [ ] **Review turns end at a backend restart** (they ran on before): decide whether shutdown should wait for them, or resume them on start.
- [ ] **Persistent sessions by workload policy** (review chats persist; task steps still choose per call): continuing work (implementation, research, review chats) persists and saves its session ID early. Classification and formatting calls stay disposable.
- [ ] **Streaming input and interruption** through the SDK, advertised only after a check on the installed SDK and CLI.

## Phase 4: durable operations

- [ ] **Configuration precedence:** application → runtime → agent → project → execution overrides. Permission limits combine conservatively; an override never widens them.
- [ ] **Restart reconciliation with fencing:** an ownership generation per execution. Unstarted work runs again. Running work with possible side effects becomes interrupted until reconciled. A PID alone proves nothing. This replaces the **Dead-run check** below.
- [ ] **One scheduler:** limits per machine, provider account and agent, plus work-directory exclusivity, across tasks, chats, reviews and children. A parent that waits for children does not hold their slot.
- [ ] **Separate timers** (lower priority: the default stall is 20 min and one Claude Bash call is capped at 10 min, so a quiet tool cannot stall today): startup, semantic inactivity and active-tool limits. Diagnostics never renew progress. Machine sleep does not count as silence.
- [ ] **Usage checkpoints:** cumulative vs turn-local counters, reported vs estimated vs unavailable cost. Repeated snapshots are not counted twice.
- [ ] **Stop and Halt** (below) on the new cancellation contract: Stop is a request, and the app says "stopped" only after evidence.

## Evidence receipts

- [ ] **Allow test changes from the CLI and web**, as a person's explicit choice on revise, like `--accept-blocking`.
- [ ] **Receipt on the task page** and its digest in the PR body (the PR body has the claims, not the digest yet).

## From open-inspect/background-agents

A cloud, multi-user system; most of it maps to the "Later" remote-runtime work. These ideas apply locally now:

- [ ] **Queue a follow-up** sent while a review turn runs, instead of refusing it; the receipt says `queued` (`SupplementReceipt`).
- [ ] **Named boot phases:** show "fetching", "preparing worktree", "setup", "agent starting" for a review or run, not only `preparing`.
- [ ] **Durable child grants:** a `delegate` grant is in memory, so a child cannot be checked after a restart. Store the parent–child link.

## UI: the board

The direction is in [docs/vision/ui.md](docs/vision/ui.md). It can start now, beside the runtime phases.

- [ ] **Sidebar:** Search, projects with their active tasks and state icons. (The "New task" button is in the board's top bar.)

## Phase 5: product generalization

Answer the open questions in [docs/vision/entities.md](docs/vision/entities.md#open-questions) first.

- [ ] **Optional repository:** `Project` and task schemas (`packages/core/src/schemas.ts`) no longer require `repo`. A repository is a project resource.
- [ ] **Project kinds:** person, product, initiative, each with its default page (agreements and next meetings; priorities and decisions; outcome and milestones).
- [ ] **Task fields:** primary project, related projects, accountable owner, current assignee, acceptance criteria, artifacts, parent and dependencies. Task status separate from workflow stage.
- [ ] **Conversations** as records that can exist before a task, link to many tasks and record decisions.
- [ ] **Knowledge items** with source, scope, validation status and supersession, extended from repository facts (`packages/core/src/memory.ts`). Promotion: finding → proposed → confirmed → current.
- [ ] **Context assembler** with a manifest of the source versions each execution used.
- [ ] **Non-code artifacts:** a reviewed document or research result completes a task.
- [ ] **Navigation:** Inbox, Tasks, Projects, Conversations. Inbox items become attention items; resolving one does not approve the work.
- [ ] **Journeys end to end:** prepare a 1:1, implement a ticket together, delegate a feature.

## Earlier build order

These sections follow the earlier build order. They wait until after phase 4 unless a phase above absorbs them. [docs/vision/roadmap.md](docs/vision/roadmap.md#later) lists them.

## Now

In this order. Items marked *(see …)* are described in full in that section.

1. - [ ] **Setup guide against a live backend:** start the stack and walk `/welcome` end to end: agents, add a project, approve its profile, land on the board. It has passed unit tests and Storybook only. Renew the Claude sign-in first (`claude auth login`).
2. - [ ] **First paid run on a real project:** take one change-elections feature end to end (the profile is approved). Do not mirror to Jira or open a PR until the run is checked.
3. - [ ] **Update dependencies from a fresh lockfile** and capture the provider fixtures again: the installed Claude CLI (2.1.339) and Codex (0.174.0) are newer than the tested versions. *(see Phase 0)*
4. - [ ] **Codex cancel leaves the shell tool running:** a stopped task can keep changing its worktree. *(see Phase 0)*
5. - [ ] **Codex isolation:** user skills and MCP servers still load in Codex turns. *(see Phase 0, finding 3, and Phase 2, app-server isolation)*
6. - [ ] **Flaky cost assertion** in `packages/backend/test/features.test.ts`. Each flake is now recorded in `logs/script-failures.jsonl`. *(see Phase 0)*
7. - [ ] **Coder sandbox: deny reads of secrets.** Review turns already have this sandbox; the coder does not. *(see Safety)*
8. - [ ] **Fence the driver's `task.json` writes** with the ownership generation, as `run.json` writes already are, so an old backend cannot overwrite a task after a restart. *(see Phase 4, restart reconciliation)*
9. - [ ] **One scheduler** with shared limits across tasks, chats, reviews and children. *(see Phase 4)*
10. - [ ] **Quick savings,** sized with the numbers from item 2: Opus for the spec only, one cached planning session, QA from evidence. *(see Vision step 7, Quick savings)*

## Vision steps 1–4: finish what is open

- [ ] **Tending gaps:** thread replies post as the signed-in `gh` account. (A removed `pr-opened` worktree now stops tending cleanly with an inbox item.)
- [ ] **Tool timings for review turns:** the turn log has no timestamps on either path. In-process turns can now add them when they write each line.
- [ ] **More end-to-end flows:** the inbox and tending, against the seeded build. (The feature flow from grill to QA is covered.)

## Vision step 5: links and team import

- [ ] **Jira import:** the team's tickets per project, with type, status, assignee, and the created and resolved dates.
- [ ] **GitHub import:** the team's PRs, with author, state, opened and merged dates, review rounds and reverts.
- [ ] **Team baseline metrics:** lead time, review rounds and revert rate per ticket type, beside the same numbers for my agent-run work.

## Vision step 6: workflows, rules and controls

- [ ] **Per-task workflows** in YAML: full, quick fix, research and manual, chosen by task class.
- [ ] **Research workflow** for tasks classified as research.
- [ ] **Slicer:** split large tasks into smaller ones.
- [ ] **Inline review at the gate:** threads on the diff in the app, not only approve or revise. Record the time I spend, not only the wait.
- [ ] **Counsel step:** an agent judges each of my review comments before the coder acts on it.
- [ ] **Browser QA** for web apps, behind a proxy, from the profile's `qa_targets`.
- [ ] **Tool grants and the broker:** see [Tools](#tools) below.
- [ ] **Gateways:** OpenRouter and custom gateways. Each run records its gateway, and metrics split spend by it.
- [ ] **Pi** as a third agent beside Claude and Codex.
- [ ] **Another provider (eve or similar):** add it as an `AgentCli` plus a `ModelRunner`, with its capabilities.
- [ ] **Codex review turns:** they need deny rules that hold for wrapped commands. Options: a Codex rules file plus no network, or prefetched PR data. *Revisit after phase 2.*
- [ ] **Loop guard and context warnings for review turns and Codex:** they need tool hooks (a `--settings` hook command for detached Claude turns). *Phases 2–3.*
- [ ] **Opening hours,** with overtime that needs a reason.
- [ ] **Stop and Halt:** Stop lets runs finish, Halt ends them now. *Phase 4.*
- [ ] **Limits per repo and per effort level.**
- [ ] **Dead-run check:** find runs whose process died and recover or fail them. *Replaced by phase 4 restart reconciliation.*
- [ ] **Usage-limit skip:** skip a provider until its usage limit resets, and retry the task automatically at the reset time.

## Tools

The design is in [docs/vision/tools-and-reviews.md](docs/vision/tools-and-reviews.md). The backend is the tool broker: agents get project tools through a backend MCP server, never credentials.

- [ ] **Grants in project settings:** the tools of a project and the highest level of each. A workflow step can narrow them. Child tasks get the grants of their parent. Keep the `tending` and `tools` fields when the settings form saves.
- [ ] **Broker MCP server:** extend the `delegate` server so that a grant token also exposes the project's tools at the step's level. Calls from another project's token fail.
- [ ] **Credential store:** the backend holds the tokens (macOS Keychain, or the storage secrets), not the agent environment. `harbor doctor` and the settings page show the status and expiry of each credential.
- [ ] **Pre-run check:** a run does not start when a tool it needs is not granted or its credential has expired. An inbox item says which one.
- [ ] **Publish gate:** a `publish` write becomes an inbox item with the exact payload (comment text, ticket fields, Slack message). The write runs only after I approve it. Earned autonomy (step 9) can lift the gate per task class and tool.
- [ ] **Tool spans:** every broker call is a span with the tool, the level, an argument summary with secrets removed, the result size and the duration. Add per-tool calls, failures and latency to `GetMetrics`.
- [ ] **Untrusted content:** mark the text from PRs, tickets, Slack and web pages as untrusted in prompts. A turn that read untrusted text cannot `publish` without the gate, even with earned autonomy.
- [ ] **Remove shell access** to services that the broker covers: no `gh api`, `acli` or `curl` to those hosts from agent turns. The sandbox network rules enforce this, and the deny list stays as a second layer.
- [ ] **Read caches:** fetch PR data, the diff and CI logs once per head SHA and share them between the review, tending and QA turns. This also replaces the "prefetched PR data" option for Codex review turns.
- [ ] **GitHub tools:** read a PR, its files, diff, checks, CI logs, threads and history. Draft: a pending review with inline comments. Publish: submit a review, reply to a thread, resolve a thread.
- [ ] **Jira tools:** read an issue, its links and its epic; search with JQL. Publish: create tickets, comment, transition. Uses the project's `task_manager` settings.
- [ ] **Confluence and Fathom tools** (read) for the grill and spec steps.
- [ ] **Slack tools:** read a thread. Publish: post to the project's channel, for example "PR ready for review".
- [ ] **Figma tools** (read) for the spec and the UI QA checks, from the profile's `design_sources`.
- [ ] **Sentry and New Relic tools** (read) for the review risk check and for upstream proposals.
- [ ] **Local services tool:** start and stop the project's Docker services for one worktree, with free ports. change-elections needs this for its tests (`scripts/with-worktree-services.sh`).
- [ ] **Browser tool** for QA: open the running app behind the proxy, take screenshots, read the console. Screenshots go to the QA report and the PR.
- [ ] **Bot identity:** decide if the factory posts as my account or as a bot account. Every comment from an agent says so in a footer.
- [ ] **Fake tool adapters** for tests, and one end-to-end flow where a run uses a broker tool.
- [ ] **Outside MCP servers per agent:** the agent profile accepts `mcp` (`name`, `url`, `token_env`; `packages/core/src/agent-profiles.ts:18`), and the Claude adapter accepts `request.mcpServers`, allows their tools and still screens them with the guard (`packages/adapters-claude/src/index.ts:268`). Nothing reads `profile.mcp` or `token_env` into a turn yet, so the agent page says "Not available yet" (`apps/web/src/app/projects/[project]/agents/[id]/page.tsx:495`). Agent turns never load the user's own connectors: `settingSources: []`, `strictMcpConfig: true` and `ENABLE_CLAUDEAI_MCP_SERVERS=false` (`index.ts:278-306`), and Codex skips `config.toml`. Open questions:
  - Decide whether this path stays or the broker replaces it. With `token_env`, the bearer token is sent in the agent's MCP config, which goes against "never credentials" above.
  - Check whether the hosted Slack (`mcp.slack.com`) and Atlassian (`mcp.atlassian.com`) MCP servers accept a static bearer token from a backend. They mostly sign people in through a browser login.
  - Add servers only to the agents that need them, because each one adds its tool definitions to the agent's context. Show the configured servers on the agent page and the MCP page.

## Automated PR reviews

The flow is in [docs/vision/tools-and-reviews.md](docs/vision/tools-and-reviews.md). The factory reviews team PRs too. A review stays a draft until I approve it, and the factory never approves or merges a PR.

- [ ] **PR watcher:** read the open PRs of each project every few minutes, in the same ticker as tending.
- [ ] **Review policy per project:** which PRs get an automatic review (my review is requested, labels, paths, size, author, drafts, bots, release PRs) and a monthly budget.
- [ ] **Risk tiers:** set the review depth and budget from the diff size and risky paths (migrations, auth, payments, infra). Paths come from the project's review profile.
- [ ] **Second opinion:** high-risk PRs also get a Codex review. Disagreements go to the inbox. Needs the Codex review-turn rules (step 6).
- [ ] **Draft reviews on GitHub:** post the findings as a pending review with inline comments on the right lines. A `review` inbox item opens with each finding.
- [ ] **Edit and approve in the app:** keep, edit or remove each finding, then submit. Record the time I spend.
- [ ] **Incremental re-review:** on a new push, review only the new commits. Mark each earlier finding fixed, still open or no longer relevant.
- [ ] **Author replies:** when the author answers a finding, the agent drafts a reply for my approval.
- [ ] **Self-review before the human:** blocking findings on a factory PR go to tending as fixes before the PR reaches my inbox.
- [ ] **Do not repeat other reviewers:** skip findings that a person or another bot already left on the same lines.
- [ ] **Finding outcomes:** fixed, dismissed by me, disputed by the author, or resolved without a change. Store them per finding.
- [ ] **Misses:** issues that people raised and the agent did not, and reverts or incidents after a reviewed PR. Link them to the review.
- [ ] **Review metrics** in `GetMetrics` and the Weekly page: time to first review, cost per review by risk tier, precision, recall, my time per review, Claude and Codex agreement.
- [ ] **Learn from outcomes:** dismissed findings and misses feed the project's review profile and the facts, so the next reviews improve.
- [ ] **Review spans** for every turn, with the PR, the risk tier and the finding counts. Durable grants, so that a review that outlives a restart can still delegate.

### Review panel (specialist reviewers)

The design is in [docs/vision/tools-and-reviews.md](docs/vision/tools-and-reviews.md#a-review-panel-specialist-reviewers-under-one-lead). senior-pr-review stays the lead and the rules.

- [ ] **Benchmark set first:** about 30 merged change-elections PRs with known results (comments from people that led to a change, reverts, hotfixes). Measure the current skill on it: precision, recall, cost, wall time.
- [ ] **Context bundle per head SHA** in the backend: diff, stat, commits, ticket, CI logs, base versions of touched files, callers, history, review profile, `tests_on_base.sh` and `diff_coverage.py` results. Shared with tending and QA (the read cache in [Tools](#tools)).
- [ ] **Triage in code:** risk, size and lens triggers from the skill's path rules (§2b, §3c), with a Haiku check only for open cases.
- [ ] **Specialists as child runs:** each one is traced, budgeted and takes an agent slot. The bundle is the start of each prompt, so the specialists share the cache.
- [ ] **Lead in judge mode:** a senior-pr-review mode that takes the candidates in the review context, verifies them, removes duplicates, applies the suppression lists and the cap, and writes the payload.
- [ ] **Low risk stays a single pass** on Sonnet. Move `REVIEW_MODEL` from a constant to the router.
- [ ] **Codex as the adversarial second opinion** at High risk. Needs the Codex review-turn rules (step 6).
- [ ] **Run the benchmark on the panel** and compare it with the current skill. Switch automatic reviews to the panel only if recall is higher and precision and cost are not worse.
- [ ] **Specialist grading:** candidates that survive the lead and lead to a change, against cost, per specialist and per project. Move a weak specialist to a cheaper model or turn it off for that project.
- [ ] **Trace the skill's sub-agents** while the single-session skill stays in use: read the Agent tool calls from the turn log as child spans, not only `cost.subagents`.

## Vision step 7: model router, cost tracing and cost savings

The design and the paid-run numbers are in [docs/vision/models-and-costs.md](docs/vision/models-and-costs.md).

### Quick savings (do first)

- [ ] **Right-size the planning steps:** Opus for the spec only. Run tickets and QA on Sonnet (a model per feature step, not one `FACTORY_FEATURE_MODEL`). Compare the critique findings and the first-pass rate with the first paid run ($8.37, planning $4.91 on Opus).
- [ ] **One planning session:** grill, spec, tickets and critique continue one session (resume or fork), with the 1 h cache TTL. These steps hit the cache about 5% of the time today. Goal: above 80%.
- [ ] **Stable prompt prefix:** put the system prompt, skill, facts and repo map first and the task text last, in every step. Add the cache hit per step to `GetMetrics`.
- [ ] **QA from evidence:** QA reads the spec, the diff, the test results and the screenshots, not the whole repo again (866k input tokens in the paid run).
- [ ] **Skip repeat work:** no review for an unchanged SHA, no browser QA for a diff with no UI change.

### Router

- [ ] **Record each decision** on the model span: the route, the reason and the policy (pinned, learned, default).
- [ ] **Pinned routes** in YAML per step and per task class. A pin always wins.
- [ ] **Learned routes:** the cheapest route whose first-pass rate is within a margin of the best one, after a minimum number of runs.
- [ ] **Model-switch approvals:** a learned change goes to the inbox with its evidence and applies after approval.
- [ ] **Offline tries:** test a cheaper route with replay (step 9) before it takes live work. Live tries only for low-risk classes, on a small share of runs.
- [ ] **Provider fallback:** at an outage or a usage limit, move the call to an equal route on another provider with the needed capabilities, or wait.
- [ ] **Effort per step** from call grading.
- [ ] **Budgets from history:** set each task's budget from the cost of past runs of its class.
- [ ] **Escalation rules:** the first failure of each check is free. A repeated environment failure never goes up to a stronger model. Stop when the loop guard finds a turn stuck twice.

### Cost tracing

- [ ] **Price table** (versioned): input, output, cache write (5 min and 1 h), cache read and the batch discount per model. Compute the cost of Codex calls, and check the reported Claude costs.
- [ ] **Billing mode on spans:** `api` or `subscription`. For subscription calls, record the list-price cost and the quota share used.
- [ ] **Other costs:** paid tool APIs, CI minutes when known, and my time at a rate I set. Cost per outcome adds them all.
- [ ] **Spend limits:** daily and monthly, per project and in total. An inbox item at 80%; new runs wait at 100%.
- [ ] **Monthly reconcile** of the ledger with the provider's usage reports.
- [ ] **Cost on the pages:** the cost per span in the trace page, and spend by provider, model, step and billing mode in the Weekly page.

### More savings

- [ ] **Shared repo map** per base SHA (files, modules, scripts, facts) that every step reads instead of exploring.
- [ ] **Cheap readers:** exploration and summaries go to child tasks on Haiku or Codex.
- [ ] **Batch API** (50% off) for retro, evals, nightly replay, memory review and upstream proposals.
- [ ] **Tool pruning for SDK runs** too, not only for review turns.
- [ ] **Short output:** structured answers, and diffs instead of whole files.

### Count savings

- [ ] **Savings per class:** (median cost of the 20 runs before − cost after) × runs. A saving counts only if the first-pass rate, the review findings and the revert rate hold. Otherwise roll the change back.
- [ ] **Savings on the Weekly page:** savings by change, and the cost per outcome over time.

## Vision step 8: retro and evals

- [ ] **Daily retro:** read finished runs and propose fixes. Proposals go to the inbox to accept or reject.
- [ ] **Evals** for the classifier and the routing steps.
- [ ] **Nightly model-pin check.**

## Vision step 9: earned autonomy, replay and quotes

- [ ] **Replay:** rerun a stored task (repo state, prompt, verification from its run span) on a new model, and compare the result with the original.
- [ ] **Quotes:** at spec time, predict cost, time and the chance to pass the first time. Flag a run that moves away from its quote.
- [ ] **Earned autonomy:** a task class with a long series of clean passes loses its approval gate. One revert brings it back.

## Vision step 10: outcomes and upstream

- [ ] **Cost per outcome:** count cost per shipped outcome, not per PR. Add the attention metric (my minutes per shipped outcome).
- [ ] **Product metric link:** record if a feature moved its product metric.
- [ ] **Upstream proposals:** read the backlog, incidents and review findings, then draft specs for me to accept or reject.

## Safety

- [ ] **Coder sandbox, next steps:** deny reads of secrets (`~/.ssh`, `~/.npmrc`, `~/.aws`, `~/.config/gh`, keychains) using `filesystem.denyRead` / `credentials`.
- [ ] Optionally sandbox the verification commands too. They currently run as your shell user.

## Workflow

- [ ] **`harbor task cleanup`:** remove worktrees and branches of tasks that are pr-opened, rejected or failed.
- [ ] **Rebase or refresh a task branch** when `main` moves on, so a PR doesn't start with conflicts (see bb64645e).
- [ ] **Resume a model step after a restart:** steps return a session id now; keep sessions (`persistSession`) and pass `resume` when a run continues.

## Web app

- [ ] **Chat-style task view:** show the task as a conversation (prompt, coder and reviewer turns, revise notes, approval) with a toggleable sidebar listing all task events.
- [ ] **Use the new components across the app:** the affect-ui free components (`packages/affect-ui`) and shadcn/ui, following [docs/frontend-component-patterns.md](docs/frontend-component-patterns.md), instead of hand-rolled markup.
- [ ] **Better ticket UI:** improve how the app shows tickets.
- [ ] **Loading states:** when I open a page such as PR Reviews or tickets, the page changes at once and shows a loading state until its data arrives.
- [ ] Replace the remaining placeholder cards with real views.

## Other

- [ ] Reconcile the hand-written code with turri output if turri becomes available again (see ADR 0002).
