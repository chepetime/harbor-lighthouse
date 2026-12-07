+++
id = "blk_cba0"
section = "s4.8"
render_as = "deflist"
cites = ["packages_dispatcher_src_dispatcher_ts_dispatcher"]
origin = "agent"
rev = 3
checked = "c674825945f1f641 c1b6e24e 35329693 fddfcbf7 adb389d9 671ee252 18101765"

[prints]
packages_dispatcher_src_dispatcher_ts_dispatcher = "ca399ca434b144ef Dispatcher packages/dispatcher/src/dispatcher.ts"
+++

Queued and working
: The dispatcher owns admitted work and holds capacity while a turn runs.

Blocked and failed
: The next permitted action depends on the task stage, execution outcome, and cleanup record.

Awaiting approval
: The owner approves the verified commit or asks for a revision.