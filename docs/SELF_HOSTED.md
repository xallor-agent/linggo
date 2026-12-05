# 本机部署与数据

本版部署单个用户级 CLI 包及浏览器扩展，Skill 同包安装。没有独立 Web/API/Worker 或 Docker 服务启动流程。

开发：`pnpm install --frozen-lockfile` → `pnpm build` → `pnpm cli setup --json`，浏览器加载 `apps/extension` 后自动连接。

发行：扩展设置页提供固定发行版的 Windows x64 安装指引；安装器验证摘要、签名及分阶段复制的文件，部署到当前用户目录，不要求管理员权限。旧版本和用户自定义 Skill 不静默覆盖。

数据默认 `~/.linggo/local.db`、`assets/`；配对凭据和 IPC 凭据只存本机。`LINGGO_HOME` 可隔离测试环境；`LINGGO_SKILL_HOME` 仅供测试/自定义技能根路径，默认用户 `.agents/skills`。备份整个数据目录，先停止后台以获得一致副本。

仅监听回环地址，不能把端口转发到公网作为远程服务。远端传输适配尚未交付。旧 v1.0 数据不会被新后台自动重放、清理或迁移。
