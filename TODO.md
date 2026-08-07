# Future / 延后事项

本文件记录**有意不做进当前实现**、但已达成共识的后续能力。实现前先过 [docs/DEV_SPEC.md](docs/DEV_SPEC.md) Agent 检查清单。

## 内容摄入

- [ ] `local_last_seen_hash`：扫描时记录本地最新 hash，UI「本地有更新 / 查看差异」（**仍不自动覆盖正文**，遵守 B2）
- [ ] 通用 Content Ingestion Framework 抽象（Notion / Obsidian / Git / 网页剪藏复用同一 Import Port）
- [ ] Notion / 语雀 / Obsidian 官方导入（`provider` 区分；单向 Import → Content DB）
- [ ] 支持 `.markdown` / 未来 pdf·docx·html 解析（Drop Zone 文案已面向「导入内容」）
- [ ] Import job 队列与断点续传（超大 vault）
- [ ] 接入 `pnpm vault:watch` 与内容库 project 绑定（关浏览器也可 one-shot/轮询；非双向同步）

## Agent / 平台

- [ ] API Token / 云端鉴权
- [ ] AGENT_SURFACE 机器可读清单（若需要再考虑 YAML；现以 Markdown 表为准）
- [ ] 发布任务演示态迁入 API/DB（离开 localStorage UI prefs）
- [x] 博客园 `cnblogs` BestEffort：扩展检测 + Markdown 草稿投递（`i.cnblogs.com/api/posts`）；图床未做
- [ ] 简书：公司网易 403 时需换网络验证真草稿

## 产品

- [ ] 「项目」文案演进为「空间 / 内容项目 / Campaign」（表名可不改）
- [ ] **项目 ↔ 平台落点（专栏/分类/文集）**：调研与分阶段计划见 [`docs/plans/project-platform-taxonomy.md`](docs/plans/project-platform-taxonomy.md)（未开工；§3 未摸清项须补调研后再实现）
- [ ] 内容库 export/import JSON 快照 HTTP
- [ ] 多租户细粒度权限（现仅校验 project 存在）
