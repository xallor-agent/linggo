# Linggo Vision

主线是 **插件 + 本地 Agent 编辑**。扩展负责浏览器账号、平台适配和投递体验；本地 Agent 负责写作、润色、结构调整，通过 HTTP/CLI 操作 Linggo。

后续产品收敛为 **CLI + Skill + 扩展**：CLI 提供工具入口并管理内置桥接，Skill 指导 Agent，扩展承接平台预览、可选付费 AI 审核入口、用户确认和投递。完整目标流程及实现边界见 [产品书](PRODUCT_BOOK.md)；当前版本仍是既有 HTTP/CLI 架构。

不再建设独立网页编辑平台或站内 AI 助手，不绑定某种编辑器或模型。Codex、Cursor、OpenClaw 等是可选择的 Agent 宿主；Obsidian、Markdown 文件是可选输入源。

## 边界

- 本地文件可用于创作；提交到 Linggo 的内容版本、审核、作业、回执以 SQLite 为事实来源。
- Agent 经 Application 的 HTTP/CLI 接口保存内容。重复 `content import` 会跳过已有路径，更新正文应使用 PATCH；不承诺文件双向同步。
- 扩展持有 BestEffort 登录态，服务端不托管 Cookie。格式化留在 formatter，扩展负责平台传输。
- Official 由 Worker 执行；BestEffort 失败永久停放，用户明确重试后才重新投递。
- `simulated` 不算真实投递。成功以平台草稿或公开发布的回执为准。

优先投入 CLI 桥接、Skill、扩展预览与可靠投递，再推进可选付费 AI 审核；MCP 暂不建设，调度延后。阶段与验收见 [ROADMAP](ROADMAP.md)。
