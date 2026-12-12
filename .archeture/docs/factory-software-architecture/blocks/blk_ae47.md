+++
id = "blk_ae47"
section = "s4.7"
render_as = "sequence"
cites = []
origin = "agent"
rev = 2
+++

sequenceDiagram
  participant U as Owner
  participant B as Backend
  participant Q as Dispatcher
  participant D as Driver
  participant G as GitHub
  U->>B: Start run
  B->>Q: Persist and schedule
  B-->>U: Run accepted
  Q->>D: Execute in worktree
  D->>D: Verify and review commit
  U->>B: Approve commit
  U->>B: Open pull request
  B->>D: Recheck gate and publish
  D->>G: Push branch and open pull request