# OpenClaw / Cursor 与 Linggo

OpenClaw 与 **Cursor** 都是可选的 **Agent 运行时**，不是 SSOT，也**不替代**站内 AI 改稿与在线编辑。  
主产品形态见 [VISION.md](./VISION.md)；可选生态见 [ECOSYSTEM.md](./ECOSYSTEM.md)。

## 拓扑

```text
Linggo Web（编辑 + 站内 AI）──► Application ──► SQLite
本机 Cursor ──HTTP / 未来 MCP──► Linggo API
本机/云端 OpenClaw ──HTTP──► Linggo API
反向: Linggo ──webhook──► 通知通道（agent-bridge）
```

## Agent 应调用的入口（摘要）

完整契约：[AGENT_SURFACE.md](./AGENT_SURFACE.md)。

Web 与 Agent **共用同一 API**；禁止把 OpenClaw / Cursor 工作区或 localStorage 当作笔记或作业事实来源。

## 原则

见 [DEV_SPEC.md](./DEV_SPEC.md) 第 0 条、[adr/0001-core-is-ssot.md](./adr/0001-core-is-ssot.md)。
