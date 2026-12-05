# Linggo · 灵构

**浏览器插件 + 本地 Agent 编辑**的多平台内容发布工具。

用 Codex、Cursor、OpenClaw 等本地 Agent 写作、改稿，通过 HTTP API 保存内容和创建发布任务；Linggo 扩展在本机浏览器中使用登录态完成多平台投递。v1.0.0 已移除独立网页编辑平台。

```text
本地 Markdown / Agent
        ↓ CLI 导入 / HTTP 创建、读取、修改
本机 API → Application → SQLite（内容版本、审核、任务、回执）
        ↓                          ↓
浏览器扩展（BestEffort）     Worker（Official）
        ↓                          ↓
                 平台草稿 / 公开发布
```

## 快速开始

需要 Node.js 22.13+、pnpm 9.15.0、Chrome 或 Edge。

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

API：`http://127.0.0.1:3000`。在浏览器扩展管理页启用开发者模式，加载 `apps/extension`，打开侧边栏并登录目标平台。详见 [扩展安装](apps/extension/README.md)。

本地 Agent 通过 [HTTP + CLI 契约](docs/AGENT_SURFACE.md) 编辑与发布；可直接使用 [本机日用流程](docs/DAILY_USE.md)。不绑定某一种 Agent。

## 能力边界

- 已有：Markdown 导入、项目/内容 CRUD、版本与审核、发布队列、扩展认领与回执。
- 知乎、CSDN、掘金、博客园、头条已有草稿/直发适配；简书仅草稿，小红书仅登录检测。限制见 [PRODUCT](docs/PRODUCT.md)。
- 公众号 Official 路径默认 dry-run；真实账号端到端验收仍待完成。
- MCP、定时配额、完整统计和多租户计费尚未交付。
- `simulated` 仅表示本地模拟；`drafted` 才是平台草稿，`published` 表示公开。BestEffort 当前默认直发，使用前通过 API 明确设置 `draft` 或 `publish`。
- BestEffort 失败不自动重发；查看错误并按需调用重试接口。

本机 API 尚无鉴权，默认仅监听回环地址。配置通过进程环境变量传入（`.env.example` 是变量清单，启动脚本不会自动加载 `.env`）。

[产品书：CLI + Skill + 扩展（目标设计）](docs/PRODUCT_BOOK.md) · [产品方向](docs/VISION.md) · [当前产品边界](docs/PRODUCT.md) · [当前 Agent 接口](docs/AGENT_SURFACE.md) · [路线图](docs/ROADMAP.md) · [变更记录](CHANGELOG.md)

[产品设计对抗性评审](docs/PRODUCT_REVIEW.md)记录架构与扩展交互建议的取舍。

MIT，见 [LICENSE](LICENSE)。
