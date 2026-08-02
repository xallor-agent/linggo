# Linggo 开发规格书（准则优先）

> 本文是**开发与 Agent 协作**的入口规格。实现细节以代码与 ADR 为准；原则冲突时以本文 + [VISION.md](./VISION.md) 为准。

---

## 0. 首要准则：Agent-operable（可被 Agent 操作）

**绝大多数产品操作必须能通过 API 或 CLI 完成，而不依赖人工点击 UI。**

| 要求 | 说明 |
|------|------|
| **同一用例** | UI、HTTP、CLI、Agent 调用同一 Application 用例，禁止在视图层复制业务写入逻辑 |
| **可脚本化** | 新建项目、在某项目下创建内容、改阶段、移动、删除、导入、审核、发布调度等，均应有稳定入口 |
| **可机读** | CLI / API 输出以 JSON（或明确结构化文本）为主，便于 Agent 解析 |
| **可参数化** | 导航类副作用（如「创建后是否打开工作台」）必须是显式参数，默认取不打断批量操作的值 |
| **UI 是壳** | Web 负责展示与确认；不得成为唯一能完成业务的路径 |

### 示例：在某项目下创建一篇内容

```bash
# CLI
pnpm cli project create "Python 入门"
pnpm cli content create --project "Python 入门" --title "第一章"

# HTTP（本机 OpenClaw / 云端 OpenClaw 相同，仅换 Base URL）
POST /api/contents
{ "projectId": "<uuid>", "title": "第一章" }
```

| 层 | Status |
|----|--------|
| Application `library.ts` | **就绪** |
| HTTP `/api/projects` `/api/contents` `/api/library` | **就绪** |
| CLI `project` / `content` / `library` | **就绪** |
| Web 内容库 | **就绪（调 API；SQLite 为 SSOT）** |
| OpenClaw 部署说明 | [OPENCLAW.md](./OPENCLAW.md) |
| Agent 完整契约 | [AGENT_SURFACE.md](./AGENT_SURFACE.md) |

Agent / 开发者新增能力时的检查清单：

1. 业务写入是否只在 **Application**（不变量不在 Web/CLI 复制）？
2. 是否有 **HTTP**（首选）？CLI 是否对称，或已写明「仅 HTTP」例外？
3. Agent 能否**不打开浏览器**完成该能力的写入？
4. [`AGENT_SURFACE.md`](./AGENT_SURFACE.md) 是否已更新？
5. 是否有测试锁住契约？
6. 是否引入第二 SSOT / 双向同步？
7. 导航、toast 等 UX 副作用是否只在适配层？
8. 默认参数是否偏向可批量、可无人值守？

浏览器专属 UX（拖拽、目录授权会话扫描）允许；**不得**成为唯一写入路径。

---

## 0.05 产品主路径 vs 可选集成

| 路径 | 说明 |
|------|------|
| **主路径（商用）** | Web 内容库 + 工作台在线编辑 + 站内 AI 改稿（经 Application 写回）+ 审核/队列/统计 |
| **可选集成** | Obsidian vault 吸入、Cursor/OpenClaw 调 API/MCP — 增强而非替代主路径 |

AI / 手动编辑写正文必须走同一 Application 路径，禁止只改前端本地态。  
详见 [VISION.md](./VISION.md)、[ECOSYSTEM.md](./ECOSYSTEM.md)。

---

## 0.1 功能开发契约（Feature Development Contract）

### Application invariant

业务不变量只在 Application：project 校验、provider、path normalize 与安全拒绝、去重、不覆盖正文、batch 上限等。HTTP / CLI / Web **禁止**复制或放宽规则。

### Source import contract

```text
外部源（Local MD / 未来 Notion…）
        ↓  Import Layer（单向）
   Content DB（SSOT）
        ↓
   AI / Editor / Publish
```

禁止 Source ↔ Content 双向同步。  
**本地删除文件 ≠ 删除平台内容。**

### Path security

`local_source_path` 存 **normalized** 相对路径（`/`、去 `./`、去首尾 `/`）。  
拒绝：`..`、绝对路径、盘符（如 `C:`）、空 path。客户端与 Application 各 normalize 一次。

### Agent surface contract

新能力至少一条非 UI 写入路径（HTTP 优先，CLI 对称优先），并更新 AGENT_SURFACE。

### CLI vs Web 目录语义

| 入口 | 语义 |
|------|------|
| CLI `content import --dir` | **one-shot** 扫盘导入，非 watch |
| Web 选目录 | **会话扫描**（页面打开期间；关页即停） |

---

## 1. Agent 友好的持久化（SSOT）

**未上云 ≠ 用浏览器 localStorage 当库。** 本机阶段的持久化就是磁盘上的数据库；上云后只换存储后端，不换操作契约。

### 1.1 唯一事实来源

| 数据 | SSOT | 禁止 |
|------|------|------|
| 项目、内容、正文、阶段、审核、发布作业 | **SQLite**（本机默认 `data/linggo.db`）→ 经 Application | 浏览器 localStorage / OpenClaw workspace / 双写缓存当真相 |
| UI 偏好（当前筛选、名称联想等） | 浏览器 localStorage（可选） | 把正文/项目写进此处 |
| Agent / Web / CLI 写入 | 同一 Application → 同一 DB | API 成功后再「映射一份」到 localStorage |

```text
本机 Web 开发：  浏览器 → Vite 内嵌 /api（同 SQLite）→ Application → data/linggo.db
本机 Agent/CLI： HTTP :3000 或 pnpm cli（同一 DB 文件）
上云：           Web / Agent → HTTP(网关) → Application → 云 DB
```

形态不变；**不要**为「还没服务器」再开一条内容级 localStorage 库。  
本地只开 Web 时，Vite `embedded-api` 插件已提供内容库 HTTP，避免因 API 进程未起而 502/500。

### 1.2 Agent 友好要求

1. **单一 SSOT**：内容只在 DB；Agent 不读、不写浏览器存储当库。
2. **唯一写入面**：HTTP（首选）或 CLI（同机脚本）；禁止绕过 Application 直接改 DB 文件格式当契约（备份除外）。
3. **可机读导出**：`GET /api/library` / `pnpm cli library` 返回 JSON；备份可拷贝 `data/linggo.db`（及 `-wal`/`-shm`）。
4. **可迁移**：换机器 = 带上 DB + 同一 API；不是搬浏览器 Origin 存储。
5. **浏览器只做壳缓存**：登录态、UI 偏好；正文与项目永远走 API。
6. **禁止双写**：不得「API + localStorage 内容镜像」；调试成本高，且 Web 与 Agent 会分叉。

### 1.3 允许的后续增强（仍围绕 DB）

- `export` / `import` HTTP（JSON 快照），便于 Agent 批处理与迁移
- 定时备份 DB 到目录
- 上云 Token / 多租户（存储仍是 DB，不是 localStorage）

演示态若仍留在 UI prefs（如早期发布任务列表），应尽快迁入 API/DB，不得扩大为第二内容库。

### 1.4 检查清单（改持久化时）

- [ ] 新业务字段是否只落 DB / Application？
- [ ] Agent 能否仅靠 HTTP/CLI 完成读写，不依赖打开浏览器？
- [ ] 是否引入了第二份内容真相（localStorage、文件旁路、OpenClaw/Cursor workspace）？
- [ ] 备份/迁移路径是否文档化（DB 文件或 library JSON）？

契约细节见 [AGENT_SURFACE.md](./AGENT_SURFACE.md)。

---

## 2. 与其它文档的关系

| 文档 | 职责 |
|------|------|
| [VISION.md](./VISION.md) | 使命与商用产品形态 |
| [PRODUCT.md](./PRODUCT.md) | 产品边界、节流/统计语义 |
| [ECOSYSTEM.md](./ECOSYSTEM.md) | 可选集成（Obsidian / Cursor / OpenClaw） |
| [AGENT_SURFACE.md](./AGENT_SURFACE.md) | Agent HTTP/CLI 契约与测试 |
| [OPENCLAW.md](./OPENCLAW.md) | Cursor / OpenClaw 拓扑 |
| [ROADMAP.md](./ROADMAP.md) | Status / 里程碑 |
| [adr/](./adr/) | 单点架构决策 |
| **本文** | 开发与 Agent 协作的操作面 + 持久化准则 |

---

## 3. 运行时分层

```text
UI (apps/web)  ──┐
CLI (apps/cli) ──┼──► Application use cases ──► Domain / SQLite（SSOT）
HTTP (apps/api)──┘
OpenClaw/Agent ──► 只调 HTTP 或 CLI（不直连 localStorage）
```
