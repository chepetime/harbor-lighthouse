+++
id = "blk_b776"
section = "s4.9"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  Browser[Browser] --> Web[Host Next.js process]
  Web --> Backend[Host backend process]
  Backend --> Worktrees[Host Git worktrees]
  Backend --> Agent[Host provider processes]
  Backend --> PG[Postgres container]
  Backend --> S3[S3-compatible container]