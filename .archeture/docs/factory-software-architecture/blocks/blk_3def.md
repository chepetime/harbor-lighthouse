+++
id = "blk_3def"
section = "s4.5"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  Board[Board task] --> Run[Task run]
  Run --> Head[Worktree commit]
  Run --> Record[Stage, outcome and attempts]
  Run --> Evidence[Logs, spans and artifacts]
  Head --> Receipt[Approval and evidence receipt]