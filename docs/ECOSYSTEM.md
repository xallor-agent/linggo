# 可选集成：Obsidian · Cursor · OpenClaw

> 产品主定位见 [VISION.md](./VISION.md)：**Linggo 承担在线编辑、AI 改稿与审发运营**。  
> 本文只描述**可选**外部工具，不构成「必须先装这些才能用产品」。

## 1. 关系

| 系统 | 相对 Linggo | 典型用途 |
|------|-------------|----------|
| **Linggo** | 产品本体 | 库、在线编辑、AI、审核、队列、统计、投递 |
| **Obsidian** | 可选写作源 | vault → 单向 import / `vault:watch` |
| **Cursor** | 可选 Agent 宿主 | 经 HTTP/MCP 调 [AGENT_SURFACE.md](./AGENT_SURFACE.md)；也可打开 vault 改本地 md 再吸入 |
| **OpenClaw** | 可选 Agent 运行时 | 与 Cursor 同一 API，见 [OPENCLAW.md](./OPENCLAW.md) |

## 2. Obsidian

- 集成面：文件系统 + 吸入 API，不是双向 SSOT。  
- 社区 MCP/Skills（如 Local REST API、kepano/obsidian-skills）服务「在 Obsidian 里给 Agent 改笔记」；**不替代** Linggo 工作台 AI。  
- 商用用户可以不装 Obsidian，只在 Web 创作。

## 3. Cursor / Agent

- 应调用 Linggo API/CLI/MCP 操作库与发布，不把 Composer 历史当内容账本。  
- 目标增量：Linggo MCP（内容/阶段/入队/统计）；与「站内 AI 改稿」并行，一条给人点、一条给 Agent 调。

## 4. 和 Obsidian「发布类插件」

Wechat Converter、知乎插件等解决「从 Obsidian 一键投草稿」。Linggo 差异化是**站内创作闭环 + 审核 + 节流 + 统计 + 多租户/商用路径**；插件可参考，不 vendor GPL 源码。
