+++
id = "blk_ca6c"
section = "s4.5"
render_as = "deflist"
cites = ["packages_adapters_data_src_index_ts_storagefor"]
origin = "agent"
rev = 3
checked = "1f6319509520260e 386c79a1 5d64ac95 c6b5a6ed 3254640e 909601c2 2d05a286 48e0906f"

[prints]
packages_adapters_data_src_index_ts_storagefor = "79342b530e893788 storageFor() packages/adapters-data/src/index.ts"
+++

Task run
: Links execution history to an isolated worktree and its commits.

Durable record
: Configured installations keep task records in Postgres and artifacts in S3-compatible storage. storageFor selects the configured adapters or uses file mode under the Factory data root.

Approval
: The driver binds approval and verification evidence to the commit.