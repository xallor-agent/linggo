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
- [x] 简书/小红书/头条探测分型（`probe_blocked`/`probe_network`；扩展 **0.7.38**）；头条 planned→detect
- [x] 头条号图文草稿 deliver（Wechatsync tutorial `article/publish`；扩展 **0.7.39**）
- [x] 头条号直发（live `save:1`+`entrance=main`；扩展 **0.7.40**）；小红书仍 detect-only
- [ ] 简书：探测已分型；**真草稿**仍建议在非公司网/WAF 环境验收（403 时侧栏不再假「需登录」）
- [ ] **简书直发（阻塞）**：当前仅 Writer notes 草稿（无 publish capability）。2026-08-08 联调：点发布要求**绑定手机号**，验证码一直收不到 → **live 抓包暂停**；账号侧绑手机/换号可用后再抓「发布」合同并接线
- [ ] 头条号：人工验收草稿/直发；图床/封面；`_signature`/挑战页若挡写再评估
- [ ] **小红书（延后）**：live 长文链已备忘（渲图→`v2/note`），链路重（ProseMirror/图床/反爬）；需另抓「上传图文」与「存草稿」+ 签名方案后再评估 deliver — [`docs/plans/xiaohongshu-besteffort-capture.md`](docs/plans/xiaohongshu-besteffort-capture.md)

## 产品

- [ ] 「项目」文案演进为「空间 / 内容项目 / Campaign」（表名可不改）
- [ ] **项目 ↔ 平台落点（专栏/分类/文集）**：T1 竖切已落地；T2+ 见 [`docs/plans/project-platform-taxonomy.md`](docs/plans/project-platform-taxonomy.md)
- [ ] 内容库 export/import JSON 快照 HTTP
- [ ] 多租户细粒度权限（现仅校验 project 存在）
