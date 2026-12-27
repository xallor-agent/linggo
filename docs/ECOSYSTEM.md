# Agent 与编辑器

Linggo 的用户级 CLI 是统一入口，共享 Skill 位于 `~/.agents/skills/linggo/`。支持该共享路径的 Agent 可以使用同一份操作指南，不要求在安装时选择 Agent。

用户继续在已有编辑器、Markdown 文件或 Agent 中写作。调用 CLI 提交后生成不可变平台预览；修改原文件后再生成新预览。发布使用明确账号和模式；CLI `publish` 是投递授权，扩展自动完成平台侧执行。

本版没有 MCP、Linggo 自有账户或 AI 审核。跨设备、SSH/WSL 的连接仍是后续设计；不要把当前本机 IPC/WS 端口直接暴露到网络。

命令见 [AGENT_SURFACE](AGENT_SURFACE.md)，本机流程见 [DAILY_USE](DAILY_USE.md)。
