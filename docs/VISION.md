# Linggo Vision

主线是 **插件 + 本地 Agent 编辑**。扩展负责浏览器账号、平台适配和投递体验；本地 Agent 负责写作、润色、结构调整，通过 HTTP/CLI 操作 Linggo。

不再建设独立网页编辑平台或站内 AI 助手，不绑定某种编辑器或模型。Codex、Cursor、OpenClaw 等是可选择的 Agent 宿主；Obsidian、Markdown 文件是可选输入源。

## 边界

- 本地文件可用于创作；提交到 Linggo 的内容版本、审核、作业、回执以 SQLite 为事实来源。
- Agent 经 Application 的 HTTP/CLI 接口保存内容。重复 `content import` 会跳过已有路径，更新正文应使用 PATCH；不承诺文件双向同步。
- 扩展持有 BestEffort 登录态，服务端不托管 Cookie。格式化留在 formatter，扩展负责平台传输。
- Official 由 Worker 执行；BestEffort 失败永久停放，用户明确重试后才重新投递。
- `simulated` 不算真实投递。成功以平台草稿或公开发布的回执为准。

优先投入扩展稳定性、安装体验、平台适配、本地 Agent 操作契约；MCP 和调度能力按 [ROADMAP](ROADMAP.md) 演进。
