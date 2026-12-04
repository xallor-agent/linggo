# 本地 Agent 与编辑器

| 组件 | 职责 |
|------|------|
| Linggo 扩展 | 登录状态、平台适配、任务投递 |
| 本地 API / CLI | 内容持久化、审核、队列、回执 |
| Codex / Cursor / OpenClaw | 用户选用的本地 Agent：写作、编辑、调用 HTTP/CLI |
| Obsidian / Markdown 编辑器 | 可选文件创作入口 |

Agent 编辑完成后，通过 `PATCH /api/contents/:id` 保存正文。文件首次导入可用 CLI，重复导入不会覆盖库内正文；不要把聊天记录当已保存内容。

当前没有 Linggo MCP 服务。使用现有 [HTTP + CLI](AGENT_SURFACE.md)，无需为某个模型或编辑器重建发布逻辑。
