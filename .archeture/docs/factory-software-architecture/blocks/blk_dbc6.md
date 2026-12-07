+++
id = "blk_dbc6"
section = "s7.2"
render_as = "matrix"
cites = []
origin = "agent"
rev = 2
+++

| Threat | Surface | Existing control |
| --- | --- | --- |
| Spoofing | Backend RPC | Loopback and backend token. |
| Tampering | Change after review | Compare current commit against approval and evidence. |
| Repudiation | Publication and execution history | Durable task records, traces, and signed evidence receipts. |
| Information disclosure | Agent environment | Environment filtering and provider-specific review isolation. |
| Denial of service | Execution capacity | Bounded worker and agent capacity, time limits, and emergency stop. |
| Elevation of privilege | Agent publication | Human approval and driver-controlled publication. |