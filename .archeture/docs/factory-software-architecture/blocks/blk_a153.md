+++
id = "blk_a153"
section = "s6"
render_as = "adr"
cites = []
origin = "agent"
rev = 2
+++

### Local backend ownership

The backend owns long-running work across client disconnects and handles interruption recovery. See [ADR 0003](https://github.com/chepetime/factory-elections/blob/main/docs/adr/0003-local-backend-service.md).

### Postgres and S3 storage

Structured records and artifacts use separate storage adapters. See [ADR 0004](https://github.com/chepetime/factory-elections/blob/main/docs/adr/0004-postgres-and-s3-data-services.md).

### Execution contract and package boundaries

Execution ownership, outcome, and cleanup have distinct contracts. Domain rules remain in core and operational orchestration lives behind package boundaries. See [ADR 0005](https://github.com/chepetime/factory-elections/blob/main/docs/adr/0005-execution-contract.md) and [ADR 0006](https://github.com/chepetime/factory-elections/blob/main/docs/adr/0006-package-boundaries-after-the-backend-split.md).