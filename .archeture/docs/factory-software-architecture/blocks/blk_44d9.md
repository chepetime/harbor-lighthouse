+++
id = "blk_44d9"
section = "s4.2"
render_as = "deflist"
cites = ["packages_backend_src_service_ts_backendservice"]
origin = "agent"
rev = 3
checked = "354bc892e1a810ad c402eb8f c066432e 19058968 1e8afc2b dea334ff 89d229e9 1980759e 2ad99526"

[prints]
packages_backend_src_service_ts_backendservice = "014c00f87638c813 BackendService packages/backend/src/service.ts"
+++

Backend
: BackendService composes orchestration services, the dispatcher, and the driver.

Dispatcher
: Applies worker and shared agent capacity limits before execution.

Driver
: Runs workflow steps, checks the approval gate, and publishes changes through adapters.

Core
: Defines domain rules and records consumed by the operational packages.