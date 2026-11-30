# Posting to GitHub

Read only when the user asks to post, or picks a §7 option that posts.

The user's request to post (or the number of an option from §7) is the go-ahead. Do not preview or ask for a second confirmation.

**Open PRs only.** Immediately before posting, run `gh pr view "$PR_NUMBER" --json state --jq .state`. If it is not `OPEN`, do not post, approve or comment, even when the user asked. Say the PR is merged or closed and offer a follow-up ticket or fix PR instead. Never `APPROVE` a PR whose decision is `Needs attention`.

Post **one pull-request review**, never loose comments. The payload carries the body (`meta.review_note`, often empty) and the anchored findings and confirmation item. The body is for the author, not a record of the review: never paste the scope, the verified list, residual risks or the decision into it. GitHub already shows the event and the comment count.

1. **Identify which comments.** "Post all" → every finding and the confirmation item; "post #1, #3" or "post f-0" → by number (1 = `f-0`) or title; "post the review" with no findings → the body alone. Ask only when you cannot tell which set they mean.
2. **Event.** `COMMENT` by default. `REQUEST_CHANGES` or `APPROVE` only when the user says "request changes" or "approve", or picks the §7 option that names it; the review is posted under their account, so the verdict is theirs to give. "Approve" with no findings posts an `APPROVE` review with the `review_note` body (it may be empty).
3. **Post the review** from a JSON file built from the payload:

   ```bash
   REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
   COMMIT_SHA="$(gh pr view "$PR_NUMBER" --json headRefOid --jq .headRefOid)"
   python3 - "$PAYLOAD" "$COMMIT_SHA" "$EVENT" > review.json <<'EOF'
   import json, re, sys
   d = json.load(open(sys.argv[1])); ids = set(sys.argv[4:]) if len(sys.argv) > 4 else None
   items = [(f"f-{i}", f) for i, f in enumerate(d.get("findings", []))]
   items += [(f"q-{i}", q) for i, q in enumerate(d.get("open_questions", []))]
   comments = []
   for id_, c in items:
       if ids and id_ not in ids: continue
       m = re.match(r"\s*(\d+)(?:\s*-\s*(\d+))?", c.get("line_range") or "")
       if not c.get("file") or not m: continue
       start, end = int(m.group(1)), int(m.group(2) or m.group(1))
       item = {"path": c["file"], "line": end, "side": "RIGHT", "body": c.get("comment") or c.get("explanation", "")}
       if start != end:
           item.update({"start_line": start, "start_side": "RIGHT"})
       comments.append(item)
   print(json.dumps({"commit_id": sys.argv[2], "event": sys.argv[3], "body": d["meta"].get("review_note") or "", "comments": comments}))
   EOF
   gh api --method POST "/repos/${REPO}/pulls/${PR_NUMBER}/reviews" --input review.json
   ```

   Pass selected ids (`f-0`, `q-0`) as extra arguments after `$EVENT` to post a subset. A line the diff does not touch is rejected by GitHub; when that happens, move the anchor to the nearest changed line in the same hunk and re-post that one comment, do not drop the anchor.
4. **Report results.** The review URL, the comment count, and any comment GitHub rejected and why.

**Rule:** a request to post covers that one review only. It does not authorize posting on a later review.
