# 本机日用

定位：在 Linggo 里**编辑 + AI + 审发**。可选集成见 [ECOSYSTEM.md](./ECOSYSTEM.md)。

## 架构

| 进程 / 工具 | 职责 |
|-------------|------|
| API + Web | 内容库、工作台（在线编辑 / AI / 预览）、发布中心 |
| Worker | Official（stub / wechat_oa） |
| **浏览器扩展** | BestEffort（知乎草稿） |
| Obsidian / Cursor | 可选：吸入笔记或调 API |

## 一键启动

```bash
pnpm install
pnpm dev
```

打开 http://localhost:5173 ：

- **内容库**：项目与文档、本地导入  
- **工作台**：在线编辑、平台预览、AI 助手  
- **发布中心**：任务与平台  

## 扩展（知乎）

见 [apps/extension/README.md](../apps/extension/README.md)。

## 配置

复制 `.env.example` → `.env`。微信未接真号前保持 `LINGGO_WECHAT_DRY_RUN=1`。
