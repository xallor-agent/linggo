# 本地 Agent 接入

Codex、Cursor、OpenClaw 等本地 Agent 通过已安装的 Linggo Skill 调用 CLI，不直接操作 WebSocket、数据库或浏览器 Cookie。

`linggo doctor --json` 检查连接；`linggo preview` 准备文章；`linggo publish` 创建可执行任务并交由扩展自动执行；`linggo status` 查询结果。草稿是默认终点，公开必须显式选择模式。

完整命令与恢复流程见 [AGENT_SURFACE](AGENT_SURFACE.md)。当前没有 MCP 或远端传输适配。
