+++
id = "blk_eacf"
section = "s4.6"
render_as = "table"
cites = []
origin = "agent"
rev = 2
+++

| Surface | Consumers | Contract |
| --- | --- | --- |
| Factory gRPC | Next.js server and CLI | Local authenticated interface defined in `factory.proto`. |
| Board agent tools | Workspace agents | Read a task, post comments, and report task status through the board port. |
| Profile commands | Driver and repository | Approved setup, test, and full-check commands run in the task worktree. |