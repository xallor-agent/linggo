# Linggo v1.0.0 产品主线调整设计

## 背景

当前仓库把 `apps/web` 在线编辑平台作为产品主路径，但用户希望主线回到“插件 + 本地 Agent 编辑”：本地 Agent 负责内容创建、读取和保存，浏览器扩展负责持有平台登录态并完成 BestEffort 投递，API/CLI 提供统一的本机操作面。

## 目标

- 移除在线 Web 编辑平台及其构建、开发和文档入口。
- 保留并强化 API、CLI、Chrome 扩展和核心包的本地闭环。
- 把本地 Agent 编辑路径写清楚并与现有 API/CLI 契约一致。
- 将主分支标记为 `v1.0.0`，发布说明准确反映当前能力和边界。

## 非目标

- 不重写现有平台适配器或发布协议。
- 不新增云端 Agent、托管 Cookie 或第二套内容数据库。
- 不在本轮新增 MCP；先以 CLI + HTTP API 作为本地 Agent 接口。

## 架构与迁移

1. 删除 `apps/web` 目录及其工作区包。
2. 根 `package.json` 删除 `dev:web`，`dev` 脚本改为启动 API、Worker 和本地 Agent/扩展所需服务；保留单独的 `dev:api`、`dev:worker`。
3. API 继续作为唯一应用入口，保留内容库、版本保存、审核、队列、任务和扩展 claim/complete 路由；删除仅服务网页编辑器的 CORS/嵌入式 Web 依赖或配置。
4. CLI 作为本地 Agent 的脚本接口，支持导入 Markdown、创建/列出内容、审核入队、查看任务、worker tick；正文读取和保存版本复用现有 HTTP 接口，本轮不新增 CLI save 命令。
5. 扩展继续持有浏览器会话并通过 API claim/complete；扩展 README 改为产品主路径说明。
6. README、VISION、PRODUCT、ECOSYSTEM、DAILY_USE、ROADMAP 和 Agent surface 文档同步到“插件 + 本地 Agent 编辑”定位，删去在线编辑平台为主路径的表述。
7. 根版本文件与扩展 manifest 版本统一为 `1.0.0`；新增 `CHANGELOG.md` 的 `v1.0.0` 条目。

## 验证

- `pnpm install --frozen-lockfile`
- `pnpm -r run build`
- `pnpm -r run test`
- `pnpm e2e:stub`
- 检查工作区不再包含 `apps/web`，且根脚本与文档不再引用 Web 编辑平台。
- 创建本地提交并打 `v1.0.0` 标签；推送主分支和标签到原 GitHub 远端。
