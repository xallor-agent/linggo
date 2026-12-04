# Linggo 开发规格

产品主线是插件 + 本地 Agent 编辑，详见 [VISION](VISION.md)。

## 操作面

- HTTP 是 Agent 的完整接口，CLI 是同机脚本入口。正文读取/修改目前通过 HTTP；不要声称 CLI 已有 save 命令。
- 业务规则只在 Application；API、CLI、扩展不得复制状态机或直接改数据库。
- 新功能需提供可机读接口、行为测试，并同步 [AGENT_SURFACE](AGENT_SURFACE.md)。
- 扩展 UI 负责浏览器登录、平台状态和投递；不恢复独立网页编辑平台。

## 数据与导入

- SQLite 保存已提交正文、版本、审核、任务、回执。
- 本地 Markdown 是创作/导入源；不做双向同步。本地删除不删除远端投递记录。
- `content import --dir` 一次性扫描；同项目已有路径会跳过，编辑用 PATCH。
- 导入相对路径拒绝 `..`、绝对路径、盘符和空路径；HTTP 目录导入受 `LINGGO_INGEST_ROOTS` 限制。
- 同一 API、CLI、Worker 必须使用同一 `LINGGO_DB_PATH`。

## 运行时

本地 Agent → HTTP/CLI → Application → Domain/SQLite；扩展经 API 认领 BestEffort，Worker 处理 Official。
Domain 不依赖 HTTP/DB/队列；formatter 负责 Markdown 转换，扩展是平台传输适配器。
BestEffort 失败不自动重入队。公开发布和重试必须来自用户明确指令。

## 验证

运行 `pnpm build`、`pnpm test`；模拟闭环用隔离数据库运行 `pnpm e2e:stub`。修改共享包后 rebuild 并重启已有 API/Worker；扩展变更后更新版本、跑扩展测试并重新加载。
自动测试不等于真实账号发布验收。
