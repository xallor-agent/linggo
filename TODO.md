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
- [x] **平台运行时合同** C0–C6 + 多模型 Act on A1–A6（扩展 0.7.19）；S* 重梳见 [`docs/plans/platform-adapter-runtime.md`](docs/plans/platform-adapter-runtime.md) §9.2–9.4
- [x] 运行时收尾 R1–R3 + S5a（扩展 0.7.20）：delivery key、transport 合流/清理、侧栏仅草稿、简书消费 taxonomy
- [x] 简书 notebook **S5b/T1** 竖切：映射表 + claim taxonomy + HTTP + 项目设置粘贴 ID（扩展拉 notebooks 下拉未做）
- [x] 掘金 J1–J3（扩展 **0.7.22**）：TransportSpec + `juejin-imagex` MediaProvider（模块化，未堆进 index.js）
- [ ] 掘金 J5 人工验收 + 可选 e2e：[`docs/plans/juejin-besteffort-parity.md`](docs/plans/juejin-besteffort-parity.md)
- [ ] 简书：公司网易 403 时需换网络验证真草稿

## 产品

- [ ] 「项目」文案演进为「空间 / 内容项目 / Campaign」（表名可不改）
- [ ] **项目 ↔ 平台落点（专栏/分类/文集）**：T1 竖切已落地；T2+ 见 [`docs/plans/project-platform-taxonomy.md`](docs/plans/project-platform-taxonomy.md)
- [ ] 内容库 export/import JSON 快照 HTTP
- [ ] 多租户细粒度权限（现仅校验 project 存在）
