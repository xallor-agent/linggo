# Linggo

中文名：**灵构**。

可商用的**内容运营平台**：在线编辑、AI 改稿、审核、按节奏多平台出草稿、统计复盘。

核心逻辑在本仓库——不是「装 OpenClaw + skills」，也不是「只做 Obsidian 旁路发布」。

---

## 这是干什么的？

同一篇内容要发公众号、知乎等平台时，需要：**在哪写、怎么用 AI 改、审过没、何时发、失败怎么重试、各平台账怎么算**。

**Linggo 主路径：**

1. **内容库** — 多源吸入或站内新建，管生命周期  
2. **工作台** — **在线编辑** + **AI 加工** + 平台预览  
3. **发布中心** — 排队、节流/定时、多平台投递、统计  
4. **设置** — 连接器与扩展桥  

默认投递终点是平台**草稿**，不自动公开。

Obsidian / Cursor / OpenClaw 为**可选集成**（见 [docs/ECOSYSTEM.md](docs/ECOSYSTEM.md)）。

**现在适合：** 把产品闭环跑通、本机验证。  
**商用目标：** 用户不必依赖外部笔记 App 才能完成编辑与运营（真发、调度、统计、多租户等仍按路线图演进）。

---

## 原理（你需要知道的几条）

### 1. 产品链路

```text
多源输入 ──► 内容库 ──► 工作台（编辑 + AI）──► 审核/待发 ──► 节流出队 ──► 平台草稿
                              │
                         SQLite SSOT
```

### 2. 两条生命周期，不要混

| 线 | 管什么 | 典型状态 |
|----|--------|----------|
| **Content** | 这篇内容本身 | ingested → … → in_review → approved / rejected |
| **PublishJob** | 「发到某个平台」 | pending → … → drafted / published / failed |

### 3. 官方能力 vs 尽力而为

| 层级 | 含义 | 谁跑 |
|------|------|------|
| **Official** | 平台正式 API | `worker`（失败可按规则退避重试） |
| **BestEffort** | 浏览器登录态 | 本机 **Chrome 扩展**（失败不自动重入队，仅发布中心手动重试） |

### 4. 流水线

```text
站内编辑 / AI 写回 / 本地 md ingest
    ▼
SQLite（版本、审核、调度、作业、回执）
    │ 审核通过 → 待发池 → ready_at / 配额放行
    ▼
Outbox → worker / extension → 平台草稿 + 统计
```

---

## 现在能跑到什么程度？

| 能力 | 状态 |
|------|------|
| 内容库 + 工作台在线编辑（Vditor） | ✅ |
| 工作台 AI 助手 | ⚠️ 骨架/演示；接真模型为演进项 |
| 本地 md / vault 吸入 | ✅ |
| Outbox 队列 | ✅ 骨架 |
| 定时 / 日配额节流 | ❌ **S1** |
| 发布统计仪表 | ⚠️ **A1** |
| 公众号真实草稿 | ❌ **R1** |
| 知乎真实专栏草稿 | ⚠️ **R2** |
| Linggo MCP | ❌ **C1** |
| 多租户计费 | ❌ 骨架 |

详见 [docs/ROADMAP.md](docs/ROADMAP.md)。

---

## 快速开始

需要 **Node.js 22+**、pnpm。

```bash
pnpm install
pnpm -r run build
cp .env.example .env
pnpm dev
```

Web：http://localhost:5173  

更多：[docs/DAILY_USE.md](docs/DAILY_USE.md) · [docs/VISION.md](docs/VISION.md) · [docs/PRODUCT.md](docs/PRODUCT.md)

---

## 文档导航

| 文档 | 内容 |
|------|------|
| [VISION.md](docs/VISION.md) | 使命与商用产品形态 |
| [PRODUCT.md](docs/PRODUCT.md) | 边界、节流/统计语义 |
| [ECOSYSTEM.md](docs/ECOSYSTEM.md) | 可选：Obsidian / Cursor / OpenClaw |
| [DEV_SPEC.md](docs/DEV_SPEC.md) | Agent-operable 开发规格 |
| [AGENT_SURFACE.md](docs/AGENT_SURFACE.md) | HTTP + CLI 契约 |
| [ROADMAP.md](docs/ROADMAP.md) | 里程碑 |

## License

MIT — 见 [LICENSE](LICENSE)。
