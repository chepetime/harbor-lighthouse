+++
id = "blk_c782"
section = "s4.2"
render_as = "diagram"
cites = []
origin = "agent"
rev = 2
+++

flowchart LR
  Web[Next.js server] --> RPC[Backend gRPC server]
  CLI[Factory CLI] --> RPC
  RPC --> Queue[Dispatcher]
  RPC --> Services[Board, agents, features and PR reviews]
  Queue --> Driver[Driver]
  Services --> Driver
  Driver --> Core[Core rules]
  Driver --> Adapters[Provider, Git, and process adapters]
  RPC --> Evidence[Evidence and storage adapters]