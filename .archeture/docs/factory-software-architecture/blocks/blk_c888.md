+++
id = "blk_c888"
section = "s7.1"
render_as = "deflist"
cites = ["packages_agents_src_agent_sessions_ts_buildagentsession"]
origin = "agent"
rev = 3
checked = "9d2ceea80338132a 7356bcef 49b5f189 a330f072 7e17d718 1ee975a4 dd109007 8960034e 9bbe1fbb f94f9ba4"

[prints]
packages_agents_src_agent_sessions_ts_buildagentsession = "ec10233ce64de6a9 buildAgentSession() packages/agents/src/agent-sessions.ts"
+++

Backend boundary
: The server authenticates local RPC. Web clients interact through the Next.js server.

Agent boundary
: Factory supplies a filtered environment to agent processes. Provider capabilities and review sandboxing depend on the transport.

Remote content
: The backend fetches linked GitHub issues for board agents. The prompt labels issue text as external source material.