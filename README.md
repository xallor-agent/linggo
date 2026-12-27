# Linggo · 灵构

**CLI + Skill + 浏览器扩展**，把本地 Agent 创作的 Markdown 送到平台预览，并由扩展投递到目标平台。

## 使用流程

1. 安装/加载浏览器扩展，在侧栏 查看安装引导。
2. 在浏览器所在 Windows 电脑执行发行版安装命令，安装用户级 CLI 和共享 `~/.agents/skills/linggo/`。
3. CLI 启动服务后，扩展自动连接。
4. Agent 调用 CLI 提交文章，扩展打开完整平台预览。
5. 核对平台、账号、草稿/公开模式后执行 `publish`；CLI 创建可执行任务，扩展自动投递。
6. CLI 和扩展查询同一任务账本；失败不自动再次发布。

Linggo 自有账号、订阅、付费和 AI 审核留待后续开发，本版没有相应占位登录或收费入口。发布平台的登录态仍由浏览器扩展读取。

```text
Agent + Skill → CLI → 本地后台 / SQLite / Formatter
                           ↕ 本机自动连接
                      浏览器扩展 → 目标平台
```

## 开发启动

需要 Node.js 22.13+ 和 pnpm 9.15.0：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm cli setup --json
```

从源码运行时先执行 `pnpm --filter @linggo/extension build`，再在 Chrome/Edge 的扩展管理页面加载 `apps/extension`，setup 启动服务后扩展自动连接。开发者模式加载不等于浏览器商店上架。终端会启动隐藏后台，不需要单独开 API/Worker。

```bash
pnpm cli preview fixtures/sample-note.md --platform csdn --json
pnpm cli platforms --json
pnpm cli publish PREVIEW_ID --account ACCOUNT_REF --mode draft --json
pnpm cli status JOB_ID --json
```

`publish` 是明确的投递指令：默认创建可执行任务，扩展作为本地 CLI 与平台之间的桥梁自动执行。`--mode draft` 停在草稿箱；公开必须显式指定 `--mode publish`。只有需要人在扩展侧栏参与预览和确认时，才显式加 `--require-confirmation`。用户级发行包安装后直接使用 `linggo` 替代 `pnpm cli`。

## 当前边界

- 已有浏览器适配：知乎、CSDN、掘金、博客园、头条；具体草稿/公开能力和凭证条件以扩展检测为准。稳定账号身份无法核实时停止执行。
- 小红书仅预览/登录检测，未接通发布；公众号当前仅提供平台预览，新运行时未开放 Official 投递。没有把旧 dry-run 当成真实成功。
- 本轮自动验证包括模拟平台回执和隔离浏览器 UI；真实平台账号投递需要按平台验收。
- Windows x64 本地安装是发行包首个支持环境；远程 SSH/WSL/容器传输和其他系统安装未交付。
- 本地 Markdown 可直接引用 SVG：扩展手动导入和 CLI 预览都会转换为 PNG。CLI 使用本机 Chrome（可设 `LINGGO_CHROME_PATH`）；PNG/JPEG/GIF/WebP 可直接读取。图表本地渲染需要 Chrome/Edge，Graphviz 需要本机 dot。渲染失败明确报错，不自动上传图表到第三方。

[操作指南](docs/DAILY_USE.md) · [CLI 合同](docs/AGENT_SURFACE.md) · [当前能力](docs/PRODUCT.md) · [目标产品书](docs/PRODUCT_BOOK.md) · [设计评审](docs/PRODUCT_REVIEW.md) · [变更记录](CHANGELOG.md)

MIT，见 [LICENSE](LICENSE)。
