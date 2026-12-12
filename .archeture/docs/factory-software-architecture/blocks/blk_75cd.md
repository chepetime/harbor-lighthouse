+++
id = "blk_75cd"
section = "s4.8"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  Queue[Queued] --> Work[Work and verification]
  Work --> Gate[Awaiting approval]
  Work --> Blocked[Blocked or failed]
  Blocked --> Work
  Gate --> Work
  Gate --> Approved[Approved]
  Approved --> PR[Pull request open]