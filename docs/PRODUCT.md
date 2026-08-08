# Product boundaries

**Linggo** = 可商用的内容运营平台：在线编辑 · AI 改稿 · 审核 · 节流队列 · 多平台投递 · 统计。  
Obsidian / 本地 MD / 未来 Notion 等是**输入连接器**；Cursor / OpenClaw 是**可选 Agent 运行时**。详见 [VISION.md](./VISION.md)、[ECOSYSTEM.md](./ECOSYSTEM.md)。

**Product success = real platform drafts (and optional publish) + usable in-product edit/AI loop + operable cadence & observability — not stub/dry-run.**  
Stub / dry-run / local scaffold exist only for CI and local rehearsal.

## One-liner

> 在 Linggo 里写、用 AI 改、审过再按节奏发到各平台草稿箱，并算得清账。

## What ships（本仓库交付）

| 能力 | 交付物 |
|------|--------|
| **在线编辑** | Web 工作台（Vditor 等）读写库内正文 |
| **AI 改稿** | 工作台 AI 助手（演进：接真实模型；经 Application 写回） |
| **内容库** | 项目、阶段、多源吸入、批量操作 |
| **审核** | Content / Review 状态机、批准后入待发池 |
| **节流队列** | Outbox + 调度语义（`ready_at`、日配额 — 演进中） |
| **统计** | 以 Job / 回执为账本的积压与成功率（演进中） |
| **投递** | Official Worker + BestEffort 本机扩展 |
| **自托管 / 商用骨架** | API、CLI、`docker compose` / `pnpm dev` |

## What does not ship as the product

- 「装 OpenClaw + ClawHub skills」当唯一交付模型
- 「用户必须在 Obsidian 写完再来 Linggo 点发送」当唯一创作路径
- Cloud 托管知乎 / 小红书等 Cookie 代发
- 上游品牌名进包名或产品名
- 把 stub / `simulated` 当成「已发布成功」

## Support tiers

| Tier | Meaning | Cloud SaaS | Self-hosted |
|------|---------|------------|-------------|
| **Official** | Platform official API | Supported | Supported |
| **BestEffort** | Browser / cookie automation via local Runner / extension | **Not supported** (no cookie vault in cloud) | Supported, best-effort, no SLA |
| **Unsupported** | No stable path | Not offered | Not offered |

### Platform matrix

| Platform | Tier | Reality today | Target |
|----------|------|---------------|--------|
| stub | Official (dev) | Always **simulated** (local files) | CI only |
| WeChat OA | Official | API coded; default **dry-run → simulated**; live path incomplete | **R1**: real `draft/add` + assets |
| Zhihu | BestEffort | 浏览器扩展 → 创建草稿后 `PUT .../publish` 直发 `published`；图床经 `zhihu-images` MediaProvider | R2：话题失败兜底；CSDN OBS 待抽离同构 |
| CSDN | BestEffort | 浏览器扩展 → `saveArticle` 草稿（status=2）或直发（status=0）；设置项 `bestEffortDelivery` | 图床/标签完善 |
| 掘金 | BestEffort | 扩展 0.7.24 → TransportSpec + `juejin-imagex` + draft/publish；claim 可填分类/专栏（项目设置粘贴）；`listJuejinCategories` | 标签/多专栏；专栏列表下拉（U5）；人工浏览器验收 |
| 博客园 | BestEffort | Cookie 草稿 + OpenAPI PAT 直发（令牌仅存扩展；`none/present/invalid`；落地自 0.7.25）；无 PAT 时 publish 降级草稿 | MetaWeblog 不采用；分类/合集 taxonomy |
| 简书 | BestEffort | 扩展 → Writer notes 草稿；claim 可带项目→文集映射（粘贴 notebook ID） | 直发需官方/逆向；扩展拉文集下拉 |
| 小红书 | BestEffort（部分） | 扩展可检登录；投递未接线（社区长文适配器私有） | 长文 ProseMirror / 签名 |
| 头条 / … | Unsupported → BestEffort | — | Later |

## Cadence（节流）语义 — Target

| 概念 | 含义 |
|------|------|
| **待发池** | 已审核、等待调度放行的内容/作业 |
| **`ready_at` / `scheduled_for`** | 不到点 Worker 不认领 |
| **日配额 / 节奏策略** | 如「每个工作日 09:00 从池中取 1 篇出队」 |
| **失败重试** | 规则落 DB，不把节奏真相放进外部 cron |

## Analytics（统计）语义 — Target

以 PublishJob / PlatformPost（及审核事件）聚合：待审/待发/失败积压、按平台成功率、按项目吞吐、计划 vs 已发。Agent 经同一只读 API 查询。

## Lifecycle terms

| Term | Meaning |
|------|---------|
| **render** | Platform-shaped artifacts locally; no upload |
| **simulated** | Dry-run / stub / scaffold — **not** on the platform |
| **drafted** | Uploaded to the platform **draft box** (real) |
| **published** | Public on platform — **off by default**; explicit confirm |

Default for Linggo-edited BestEffort (知乎): **published** (edit/QA happens in Linggo).  
Official / high-risk platforms may still stop at **drafted** until confirmed.

## Responsibility

- Users own platform accounts and must comply with each platform’s ToS.
- BestEffort may trigger risk control or bans; linggo provides no indemnity.
- Official tier failures are retried as jobs; BestEffort failures are surfaced without guaranteed recovery.

## Security notes

- `CredentialStore` abstracts secrets (env for single tenant; encrypted vault later).
- Cloud multi-tenant only holds Official API credentials, never BestEffort session cookies.
- AI 供应商密钥与平台凭证分域存储，不进前端。
