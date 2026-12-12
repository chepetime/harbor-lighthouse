+++
id = "blk_bf0e"
section = "s7.1"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  Browser[Browser] --> Web[Next.js server]
  Web -->|Authenticated loopback| Backend[Factory backend]
  Backend -->|Scoped run context| Agent[Agent runner]
  Backend -->|Host-managed access| GitHub[GitHub]
  Backend --> Storage[Records and artifacts]