# The structured payload

Read before writing the payload (SKILL.md §5). It defines `meta`, `findings` and `open_questions`, and how a posted comment is written.

## meta

```python
meta = {
    "skill_version": "4.0.3",          # this skill's frontmatter version — always set

    "branch": "feature/ABC-123-foo",
    "base": "main",                    # $BASE, or the PR's baseRefName
    "url": "https://github.com/org/repo/pull/2785",  # None if no PR
    "pr_number": 2785,                 # None if no PR
    "pr_title": "feat(...): ...",      # None if no PR
    "pr_state": "OPEN",                # OPEN | MERGED | CLOSED; None if no PR (§1)

    "jira_key": "ABC-123",             # ticket key or "#123"; None if not found
    "jira_summary": "...",             # ticket title; None if not found

    "files_changed": 7,
    "commits": 4,

    "risk_level": "high",              # low | medium | high (§2b)
    "size": {"lines": 212, "files": 7, "excluded": "pnpm-lock.yaml, 2 snapshots"},
    "split_proposal": [],              # High risk + large only (§2b)

    # Needs attention | Request changes | Needs discussion | Comment | Approve (§4)
    "decision": "Request changes",

    "risk_reason": "Changes the auth hook chain that runs on every sign-in.",  # one sentence; required

    # What is broken or missing today, restated from the RAW SIGNAL (§2a), not the
    # PR body. Written for a reader who has not seen the PR. Under 35 words. Required.
    "problem": "Repeat social sign-ins no longer refresh the provider username, "
               "so display names go stale.",
    # How the diff fixes it. The mechanism, not the file list. Under 45 words. Required.
    "solution": "Merges the avatar and username account hooks into one object instead "
                "of spreading one over the other, so both `update.before` hooks run.",

    # §2a and §3a. source: "Jira first report", "Sentry ISSUE-123", "user report", or "none".
    "problem_signal": {"source": "Sentry WEB-4F2", "url": "https://...",
                       "mismatch": None},   # one sentence when the PR describes a different problem
    "problem_fit": {"verdict": "root cause",            # root cause | symptom | unclear
                    "evidence": "auth/hooks.ts:41 on base spreads `avatarHooks` over `usernameHooks`",
                    "simpler_fix": "None found",
                    "prior_fixes": ["a1b2c3d fix(auth): refresh avatar on sign-in"]},
    # §3a proof. Every key states what ran and the result, or why it did not run.
    "proof": {"reproduction": "auth.spec.ts 'repeat sign-in refreshes username' fails on base",
              "tests_on_base": [{"test": "apps/auth/src/hooks.spec.ts", "base": "fail",
                                 "head": "pass", "note": None}],
              "mutation": "Not run: repo policy (AGENTS.md)",
              "diff_coverage": "18/20 changed lines; uncovered hooks.ts:57-58 (error branch)",
              "ci": "hooks.spec.ts ran in Unit Tests, passed"},
    # §2d: consumers of changed names that the diff does not touch. file:line + one clause.
    "uncovered_consumers": ["apps/api/src/user/user.service.ts:88 reads account.username"],
    "confidence": "high",              # high | medium | low (§4); required
    # The exact production signal that confirms the fix after deploy. Required.
    "post_merge_signal": "Sentry WEB-4F2 has no new events 24 h after the deploy.",

    # The verdict only, under 40 words: the decision and up to three blockers named
    # in plain terms. Never "Reviewed against the PR body", "no Jira key" or
    # "tests not run": those belong in not_verified or the footer, not here.
    "summary": "Request changes. Two blockers: hidden content stays reachable "
               "through share links, and the two related writes are not atomic.",

    # Paths you traced and found sound. Short noun phrases, 3-8 items. This is what
    # an Approve covers. An empty list on an Approve is itself a signal to the reader.
    "verified": ["import lock vs anonymize and erase", "SSRF and redirect allowlist",
                 "guest-merge ordering"],
    # What you did not check, and why, in one clause each: every gate step you
    # skipped (§3a), a consumer you could not read, a ticket fetch that failed.
    "not_verified": ["Lambda cold start on arm64: no local build",
                     "Ticket ABC-123: fetch failed"],
    # Accepted tradeoffs and known limits that ship with the PR. One line each.
    # tag: rollback | data | ux | ops. Only consequences the author accepted knowingly
    # (disclosed in the PR body or ticket) or inherent to the chosen approach. An
    # undisclosed defect with a concrete path is a finding, not a residual risk. A
    # difference between what the ticket text says and what the code does is never a
    # residual risk: it is a spec finding (should-fix for copy, must-fix for behavior),
    # and it makes the decision at least Comment.
    "residual_risks": [
        {"tag": "ux", "text": "Existing creators get a photo only on their next sign-in; no backfill."},
    ],

    # At most ONE, and only when its answer decides whether the PR is safe to
    # merge. Otherwise None. Don't restate the title inside it.
    "needs_confirmation": "Does the share link intentionally bypass the visibility check?",

    # The body of the posted PR review, or None. 0-3 sentences the AUTHOR can act on:
    # a path you did not check that they should, or a one-line verdict when there are
    # no inline comments. Never the scope, the verified list, residual risks or counts;
    # those are the reviewer's record and stay on the report screen. No labels, no lists.
    "review_note": "I did not run the Spanish translate path for nested keys; worth one manual check before merge.",

    # What this review spent. wall_seconds = now - REVIEW_STARTED_AT. Count your own
    # tool calls since §1. One entry per sub-agent, from the tokens and duration the
    # Agent tool reports on completion (round seconds). Always set.
    "cost": {
        "wall_seconds": 380,
        "main_tool_calls": 14,
        "subagents": [
            {"name": "spec", "model": "sonnet", "tokens": 78448, "seconds": 38},
            {"name": "standards", "model": "sonnet", "tokens": 81235, "seconds": 30},
        ],
    },
}
```

A `high` risk with an Approve must read as "high blast radius, verified sound", and `verified` must show what was traced. The renderer refuses a payload without `confidence` or `post_merge_signal`, and refuses `Approve` or `Comment` when a `tests_on_base` entry passed on base, unless that entry has `"purpose": "preservation"` (a behavior-preserving change, §3a).

## findings

```python
findings = [
    {
        "severity": "critical" | "must-fix" | "should-fix",
        "axis": "correctness" | "spec" | "standards",
        "title": "Short, one-line summary",
        "file": "apps/web/src/foo.ts",        # repo-relative path
        "line_range": "42-58",                 # "42", "42-58", or "42:58"; optional
        "impact": "Who hits it and how often; voter-facing or internal; reversible or not. "
                  "One sentence.",
        "explanation": "Cause: the failing scenario and the changed behavior that produces it. "
                       "Shown in the report; not posted verbatim.",
        "fix": "The smallest repair, one sentence.",
        "evidence": [                          # the file:line trail a reader can follow
            "apps/web/src/share.ts:120 resolveShare skips canView",
            "apps/web/src/feed.ts:88 feed path applies canView",
        ],
        "comment": "This restore sets every stored label as the selection, and "   # see "Style of writing in comments"
                   "`registry.ts:221` sends that list straight to the mutation. A voter who "
                   "queued a four-tag pitch before the deploy and signs in after it gets a 400 "
                   "twice, then an endorsement with zero tags and no warning. Should a queued "
                   "payload over the cap keep the first three, or prompt to re-pick?",
    },
]
```

`comment` is the postable comment: one paragraph (see "Style of writing in comments"). Every finding and question needs `file` and a parseable `line_range` on the right side of the diff; the app cannot anchor a comment otherwise. When the cause lives outside the diff, anchor on the changed line that triggers it and name the second location inside the comment. The `fix` field keeps the smallest repair for the report screen; the posted comment does not carry it.

## open_questions (rare — usually empty)

At most **one**, and only for a **concrete risk the review tried and failed to verify** whose answer decides merge safety — the same item as `meta.needs_confirmation`, expressed as a postable question, **≤25 words**. Not a place for "is this intentional?" musings; those almost never lead to a change and dominate comment volume. Leave the list empty otherwise. Never repeat the title inside the explanation.

```python
open_questions = [
    {
        "title": "Does the share link intentionally bypass the visibility check?",
        "explanation": "If intentional, a code comment on `resolveShare` would make "
                       "that explicit; if not, it's a privacy regression.",
        "file": "apps/web/src/share.ts",       # required
        "line_range": "120-135",               # required
        "comment": "`resolveShare` returns the post without the `canView` check the feed applies, "
                   "so a hidden post stays reachable by anyone who holds its share link. Is that "
                   "intended for share links? If so, a comment here should say why.",
    },
]
```

Test for question vs finding: if "yes, that was intentional" fully settles it, it's a question; if you'd still want the code changed after that answer, it's a finding.

A deliberate deviation from the ticket that the PR body discloses is not a question either: the facts are settled, only the owner's choice is open. Publish it as a `spec` should-fix whose fix is "update the ticket's acceptance criterion or the code", and put its consequence in `residual_risks`.

## Style of writing in comments

- Write the way a teammate would say it out loud. Full sentences, no bullet salad.
- Explain the *why*; name the source ("ABC-123 acceptance criterion 3", "docs/auth.md"), not "the spec".
- Point to `file:line`; don't quote large diff chunks back.
- Be direct: "Consider X" when you mean "do X" is dishonest; a strict "must do X" on genuine taste doesn't belong here at all.
- No emojis, no "great work!" preamble, no severity prefix in the body (the `severity` field already encodes it). Identifiers in backticks, not bold.
- Two short sentences beat one joined with an em dash.

**Every posted comment is one paragraph, 25 to 60 words, anchored to the lines it talks about.** It carries, in this order and without headings or paragraph breaks: what the code does here (a fact the reader can verify, naming a second location inline when the cause lives there), the concrete consequence (who hits it, with what input, what they see), and an ask only when it adds information. The ask is the outcome, never the patch. It belongs when the finding is **must-fix** or **critical** (state the required outcome; a question there reads as optional), when more than one reasonable fix exists and the author has to choose, or when the consequence does not make the outcome self-evident. Otherwise stop after the consequence. An ask that restates the consequence as an imperative is padding.

Write it as speech, not as a filled template. Do not say "at this line" or repeat the line numbers the anchor already shows. Do not state a general rule ("two copies drift") as its own sentence when the consequence already carries it. Join observation and consequence with "so" or a comma when they fit in one sentence. A comment that reads as three stacked blocks is not postable; a comment with no verifiable observation is a hunch, drop it or verify it first.

Example, anchored on a duplicated helper: "This copies the `claimKey` rules from `createClaimKeyer` in `claim-sources.ts:95`, which is exported but not on `workflowUtils`, so only the spec calls it. The stance and judicial workflows will drift the moment one copy changes. Can this call the shared keyer instead?"
