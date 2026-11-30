# Spec and Standards sub-agent briefs

Read at Medium and High risk, before spawning the sub-agents of SKILL.md §3b.

**Spec sub-agent.** Give it the raw signal from §2a (first report, error, stack frame), the ticket's description and acceptance criteria, **every ticket comment with its author**, and the PR body, each labelled as such. Tell it that a later comment overrides the description where they conflict. Brief: "Report (a) what the original signal or acceptance criteria ask for that the code is missing or implements only in part; (b) behavior in the diff the ticket did not ask for, only when it changes runtime behavior; (c) requirements that look implemented but where the implementation looks wrong. Quote the ticket, comment or signal line for each." Skip it when there is no ticket and the PR body states no requirements.

**Standards sub-agent.** Give it the standards sources the profile names. Without a profile: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md` and any `.cursorrules` or `.github/copilot-instructions.md` at the repo root, plus any doc page §2g selected. Add the text of `$SKILL_DIR/lenses/cleanup.md`, `$SKILL_DIR/lenses/conventions.md` and the profile's known-dismissed list. Paste the smell baseline below in full. Brief: "Report (a) every place the diff breaks a documented standard: cite file + rule; (b) any baseline smell: name it and quote the hunk. A documented breach can be hard; a baseline smell is always a judgement call, labelled 'possible <smell>'. A documented repo rule overrides the baseline. Skip anything Biome, oxlint, tsc, or pre-commit enforces. Skip formatting and naming taste."

Smell baseline (Fowler, _Refactoring_ ch. 3). Each reads *what it is* → *fix*:

- **Duplicated Code**: same logic shape in more than one hunk or file, or a copy of an existing helper. → extract and call from both.
- **Middle Man**: a function or class that mostly delegates onward. → call the real target.
- **Speculative Generality**: parameters, hooks, or abstraction the ticket does not need. → inline until a real need shows.
- **Feature Envy**: a function that reaches into another module's data more than its own. → move it to that data.
- **Data Clumps**: the same few params travel together through several signatures. → one type.
- **Primitive Obsession**: a raw string or number stands in for a domain concept with an existing type or enum. → use that type.
- **Repeated Switches**: the same `switch`/`if` cascade on the same value in several places. → one shared map.
- **Shotgun Surgery**: one logical change forces scattered edits that will recur. → gather into one module.
- **Divergent Change**: one module edited for several unrelated reasons. → split.
- **Message Chains**: long `a.b().c().d()` walks the caller should not know. → one method on the first object.
- **Mysterious Name**: a name that misleads about what the code does (not taste). → rename.
- **Refused Bequest**: an implementer that overrides most of what it inherits. → composition.

Also have it check: dead code this PR orphans, exports only tests use, unused GraphQL operations, new dependencies with no stated reason, and reuse misses against the shared packages the profile names.

Never publish from the Standards axis: comment placement or wording, import order, naming taste, test-count commentary, or a "second copy" of fewer than ~5 lines.
