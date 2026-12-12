+++
id = "blk_a35e"
section = "s4.1"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  User[Repository owner] --> Factory[Local Factory installation]
  Factory --> Repo[Registered Git repository]
  Factory --> GitHub[GitHub]
  Factory --> Models[Claude or Codex]