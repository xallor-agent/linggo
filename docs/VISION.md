# Linggo Vision

## Mission

把多源笔记与站内创作变成**可在线编辑、可 AI 加工、可审核、可调度、可多平台分发**的内容运营平台，并以**自有产品**长期交付——而不是「装 OpenClaw + 一堆 skills」，也不是「只做 Obsidian 发布插件」。

**分发成功的定义**：平台侧出现真实草稿（`drafted`）或经确认的公开（`published`）。  
本地 stub / dry-run / scaffold（`simulated`）只服务开发与预演，**不算**产品完成。

## Product shape（可商用控制面）

Linggo 是用户日用的**内容工作台与运营控制面**，核心能力在产品内闭环：

| 模块 | 职责 |
|------|------|
| **内容库** | 多源吸入、项目组织、生命周期 |
| **工作台** | **在线编辑**（Markdown）+ **AI 改稿** + 平台预览 |
| **发布中心** | 排队、节流/定时、多平台投递、失败呈现与**手动**重试、统计（BestEffort 失败不自动重入队） |
| **设置** | 连接器、凭证、扩展桥等 |

```text
多源输入（本地 MD / Obsidian vault / 未来 Notion…）
        │ 单向 ingest
        ▼
   Linggo（SSOT：库 · 正文 · 审核 · 调度 · 作业 · 回执）
        │
        ├─ Web 工作台：在线编辑 + AI 加工 + 预览
        ├─ 审核通过 → 待发池 → 节流出队
        └─ Outbox → Worker / Extension → 平台草稿 → 统计
```

Obsidian、Cursor、OpenClaw 是**可选集成**（吸入笔记、Agent 调 API），**不是**把「写作 / AI」永久外包出去的产品前提。商用路径上，用户应能只开 Linggo 完成编辑与发布运营。

## One Source of Truth

内容版本、审核决策、调度意图、发布任务、平台回执——唯一事实来源是 **linggo 数据库**。

- 外部文件可删可改，**不等于**删除或改写平台已投递记录。
- Agent workspace、浏览器 localStorage **不得**当笔记或作业真相。

## Product pillars

1. **创作与 AI** — 站内在线编辑为默认写作面；AI 助手改稿、润色、结构化为产品能力（可接自有/第三方模型，经 Application，不写第二 SSOT）。
2. **审核与内容生命周期** — Content 状态机；未批准不进入可调度待发池。
3. **节流队列与分发** — Outbox + `ready_at` / 日配额等节奏；Official / BestEffort 投递。BestEffort `complete`/`claim` 失败 outbox **permanent**，仅发布中心手动「重试」（防平台限流）。
4. **统计与可观测** — 以 Job / 回执为账本：积压、成功率、吞吐。

## Design Principles

1. **Agent-operable**：绝大多数操作可通过 **API 或 CLI**（及后续 MCP）完成；UI 与 Agent 共用同一用例。详见 [DEV_SPEC.md](./DEV_SPEC.md)。
2. **Product over Plugin**：OpenClaw / 第三方发布插件可拔；拔掉后产品主路径（编辑、队列、stub/Official）仍可跑。
3. **Platform owns the loop**：在线编辑与 AI 改稿是一等能力；外部工具增强而非替代商用闭环。
4. **Official first**：Cloud 只承诺 Official API；BestEffort 仅 Self-hosted Runner / 扩展。
5. **Ports over vendors**：队列、凭证、发布、模型调用以接口为准。
6. **Two lifecycles**：Content ≠ PublishJob；调度失败不回滚审核结论。
7. **References are read-only**：浅克隆 + pin SHA。
8. **Thin runtimes**：Worker/Runner 只 reserve → use case → ack；节流规则在 Application/DB。

## Non-goals

- ClawHub skill 清单当产品交付模型
- 强制用户必须先装 Obsidian / Cursor 才能写作
- Cloud 托管 Cookie 代发
- OpenClaw Gateway / 外部聊天记录当 SSOT
- Domain 完整 DDD 仪式、P0 强制 BullMQ / Render IR

## Architecture Constraints

1. 凡业务状态（含正文真相、调度意图、统计事件）必须落 DB。
2. Worker 无业务状态；可杀可起。外部 cron 只可「叫醒扫队列」。
3. Publisher / Capability **不得**修改 Content 生命周期。
4. **Domain 禁止依赖**：无 DB、HTTP、Queue、Logger、具体 Clock（可用注入的 Clock port）。
5. Runner：**Target** 不直连 DB（经 API）；单机 self-hosted 可经同一 Application 入口过渡。
6. Webhook / Slack / Email / OpenClaw 通知 = **Integration**，不是 Domain 不变量。
7. AI 改稿写入正文必须走 Application（与手动编辑同一路径），禁止只改前端本地态。

可选集成说明见 [ECOSYSTEM.md](./ECOSYSTEM.md)。详见 `docs/adr/`。
