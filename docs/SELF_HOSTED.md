# 本机部署

1. 安装 Node.js 22.13+ 和 pnpm 9.15.0。
2. 克隆仓库，执行 `pnpm install --frozen-lockfile` 和 `pnpm build`。
3. 在进程环境中设置需要的变量（见 `.env.example`，不会自动加载）。
4. `pnpm dev` 启动 API 与 Official Worker；加载浏览器扩展。
5. 按 [DAILY_USE](DAILY_USE.md) 用本地 Agent 编辑和投递。

可选 Docker：`docker compose -f deploy/docker-compose.yml up --build`，API 端口仅发布到宿主回环地址；扩展仍在宿主浏览器运行。本轮未验证 Docker 镜像构建。

停服务后备份数据库、素材目录和 outbox；存在 WAL 时一并保留或使用 SQLite backup。凭证单独保管。
API 尚无鉴权，不要直接暴露公网。平台支持边界见 [PRODUCT](PRODUCT.md)。
