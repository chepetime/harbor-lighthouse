+++
id = "blk_aa0a"
section = "s4.4"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart TD
  Apps[Web and CLI] --> Client[Backend client]
  Backend[Backend] --> Compose[Compose]
  Backend --> Dispatcher[Dispatcher]
  Compose --> Driver[Driver]
  Compose --> Adapters[Adapters]
  Driver --> Core[Core]
  Dispatcher --> Core