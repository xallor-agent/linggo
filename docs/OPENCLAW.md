# 本地 Agent 与 Linggo

Codex、Cursor、OpenClaw 等本地 Agent 负责创作，通过 HTTP API 或同机 CLI 操作 Linggo，接口见 [AGENT_SURFACE](AGENT_SURFACE.md)。

```text
本地 Agent → HTTP :3000 / CLI → Application → SQLite
浏览器扩展 → API claim/complete → 平台草稿或公开发布
```

本机 API 默认仅监听回环地址，尚未提供鉴权；云端远程访问不是本版本交付路径。Agent 聊天历史不是内容和发布账本。可选 webhook 只是通知，不参与业务决策。
