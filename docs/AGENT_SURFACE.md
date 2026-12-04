# Agent 操作面（HTTP + CLI）

本文描述 v1.0.0 现有接口；后续 Agent ↔ CLI 与 CLI ↔ 扩展的目标合同见 [产品书](PRODUCT_BOOK.md)。不要在当前版本执行产品书中的拟议命令。

> **给 Agent / OpenClaw / 后续自动化读的契约文档。**  
> 业务以 Application 为准；HTTP 为首选；CLI 为同机脚本入口。  
> 原则见 [DEV_SPEC.md](./DEV_SPEC.md)；部署拓扑见 [OPENCLAW.md](./OPENCLAW.md)。

Base URL（本机默认）：`http://127.0.0.1:3000`  
错误响应形状：`{ "error": "<message>" }`，非 2xx。

---

## 1. 内容库 HTTP

### 快照

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/library` | 项目列表 + 未删除内容（含正文） |

### 项目

| Method | Path | Body | 说明 |
|--------|------|------|------|
| `GET` | `/api/projects` | — | `{ items: Project[] }` |
| `POST` | `/api/projects` | `{ "name": string }` | `201` → Project |
| `PATCH` | `/api/projects/:id` | `{ "name": string }` | 重命名 |
| `DELETE` | `/api/projects/:id` | — | 归档项目并软删其下内容 |

`Project`：`{ id, name, createdAt }`

### 内容

| Method | Path | Body / Query | 说明 |
|--------|------|--------------|------|
| `GET` | `/api/contents` | `?projectId=` | 列表 |
| `POST` | `/api/contents` | `{ projectId, title?, bodyMarkdown?, source? }` | `201` 创建 |
| `POST` | `/api/contents/import` | 见下 `content_import` | 批量本地 MD 导入 |
| `GET` | `/api/contents/:id` | — | 单篇 |
| `PATCH` | `/api/contents/:id` | `{ title?, bodyMarkdown?, projectId?, stage? }` | 改标题/正文/移动/阶段 |
| `DELETE` | `/api/contents/:id` | — | 软删除 |

`stage` 取值：`"drafting" | "ready" | "published"`  
响应字段 `stage` 为细粒度：`material | organizing | editing | ready | published | failed`（`drafting` 写入后多为 `editing`）。

`Content`：

```json
{
  "id": "uuid",
  "title": "第一章",
  "status": "organized",
  "stage": "editing",
  "source": "local",
  "projectId": "uuid",
  "updatedAt": "ISO-8601",
  "bodyMarkdown": "# 第一章\n\n…",
  "trash": false,
  "localPath": "notes/AI.md",
  "localHash": "sha256-hex-or-null",
  "localImportedAt": "ISO-8601-or-null"
}
```

### `content_import`（本地 MD → 内容库）

| 项 | 值 |
|----|-----|
| Feature | `content_import` |
| HTTP | `POST /api/contents/import`；目录：`POST /api/contents/import-dir` + `GET /api/ingest/roots` |
| CLI | `pnpm cli content import --project <id\|name> (--file <path.md> \| --dir <dir>)` |
| Application | `importLibraryContents` / `importLibraryFromDirectory` |
| 约束 | 平台为准（B2）：同 project 下已有 `localPath` → **skip，不覆盖正文**；path 须相对且无 `..`；单请求最多 **100** 文件；`import-dir` 的绝对路径须在 `LINGGO_INGEST_ROOTS` 内 |

Request：

```json
{
  "projectId": "uuid",
  "files": [
    {
      "title": "可选",
      "bodyMarkdown": "# …",
      "path": "notes/AI.md",
      "hash": "可选 sha256 hex"
    }
  ]
}
```

Response `200`：

```json
{
  "created": 1,
  "skipped": 0,
  "errors": [],
  "items": [ "/* Content[] */" ]
}
```

CLI `--dir` 为 **one-shot** 扫盘（非 watch）。重复导入跳过已有路径，后续编辑使用 PATCH。

### 最小调用序列（Agent）

```http
POST /api/projects
{ "name": "Python 入门" }

POST /api/contents
{ "projectId": "<上一步 id>", "title": "第一章" }

PATCH /api/contents/<id>
{ "bodyMarkdown": "# 第一章\n\n正文…" }

POST /api/contents/import
{
  "projectId": "<project id>",
  "files": [{ "bodyMarkdown": "# AI\n", "path": "notes/AI.md" }]
}
```

---

## 2. 内容库 CLI

在仓库根目录（共享 `LINGGO_DB_PATH`，默认 `data/linggo.db`）：

```bash
pnpm cli project create <name>
pnpm cli project list
pnpm cli content create --project <id|name> [--title <title>]
pnpm cli content list [--project <id>]
pnpm cli content import --project <id|name> --file <path.md>
pnpm cli content import --project <id|name> --dir <directory>
pnpm cli library
```

输出均为 JSON，便于解析。CLI 与 HTTP 走同一 `ApplicationService`。  
`content import --dir`：**一次性**递归导入 `.md`，不会驻留 watch。

---

## 3. 测试保护

| 层 | 命令 | 覆盖 |
|----|------|------|
| Application | `pnpm --filter @linggo/application test` | `library.test.ts` 用例 CRUD |
| HTTP | `pnpm --filter @linggo/api test` | `library-routes.test.ts` 路由契约 |

新增 library 能力时：**先补 Application 测试，再补 HTTP 测试，并更新本文。**

---

## 4. 非内容库（既有，供对照）

审核 / 吸入 / 作业等仍走既有路径，例如：

- `POST /api/ingest/file`
- `GET /api/review-queue`
- `POST /api/docs/:id/review`
- `pnpm cli ingest-file` / `review` / `worker-tick`

内容库与审核链共用 DB 中的 `source_docs` / `note_versions`；带 `project_id` 的文档出现在 library API 中。

## 5. 发布与设置（本地 Agent）

| Method | Path | Body / 用途 |
|---|---|---|
| GET / PUT | `/api/settings` | `{ "bestEffortDelivery": "draft" }` 或 `publish`；当前默认 publish |
| POST | `/api/preview` | `{ platform, title, bodyMarkdown }`，只预览 |
| POST | `/api/contents/:id/publish` | `{ platforms: ["zhihu"] }`；保存、批准、入队，须用户发布指令 |
| GET | `/api/docs/:id` | 正文版本与素材 |
| POST | `/api/docs/:id/save` | `{ title, bodyMarkdown }` 保存新版本 |
| POST | `/api/docs/:id/review` | `{ noteVersionId, decision: "approve", platforms: ["zhihu"] }` |
| GET | `/api/jobs` 或 `/api/jobs/:id` | 任务列表、错误与回执 |
| POST | `/api/jobs/:id/retry` | 用户明确要求重试后执行 |
| GET / PUT / DELETE | `/api/projects/:id/platform-targets` | 项目到平台容器映射，参数见 `apps/api/src/library-routes.ts` |

HTTP 是正文读写的完整接口；CLI 没有通用 save 命令。发布模式不会因升级自动改变。BestEffort 失败不自动重发。
