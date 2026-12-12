+++
id = "blk_6cea"
section = "s4.7"
render_as = "deflist"
cites = ["packages_driver_src_workflow_ts_driver_approve"]
origin = "agent"
rev = 3
checked = "e9d3641e3b96aa4f 28d921e2 cd8d2d48 ea74f71f 91e832ad 0dfd96ba 45cf9294"

[prints]
packages_driver_src_workflow_ts_driver_approve = "8cfd316288dc8124 approve() packages/driver/src/workflow.ts"
+++

Acceptance
: Backend acceptance and execution are separate. Closing the client leaves accepted work with the backend.

Publication
: Driver.approve records approval for a specific commit. Publication checks the gate again before it pushes.