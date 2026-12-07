> 2026-12-07 退役说明：简书已从 1.5.0 全面移除。下文提及的简书代码路径、文集映射、计划与历史能力均已失效，不得据此恢复支持。

> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：Linggo 项目 ↔ 各平台落点（专栏 / 分类 / 文集）

状态：**进行中**（T1+T2 竖切已落地；T3+ 与专栏列表下拉仍 open）  
日期：2026-08-06 · 更新：2026-08-08（T2）  
相关：[PRODUCT.md](../PRODUCT.md) · [REFERENCES.md](../REFERENCES.md) · [juejin-besteffort-parity.md](./juejin-besteffort-parity.md) · 扩展 `apps/extension/platforms/*`

---

## 1. 目标（产品意图）

Linggo 内容库有 **项目**（例：`Python`）。批量/单篇投递到各 BestEffort（及后续）平台时，应能落到该平台对应的 **容器**（专栏 / 分类 / 合集 / 文集等），而不是一律空字段或「第一个文集」。

约束与诚实原则：

- 各平台「专栏」**不是同一概念**；映射必须按平台能力分层，禁止假装全平台统一。
- 落点由 **平台 API 字段** 控制（草稿与直发路径可能不同）；缺映射时允许发草稿但须标明「未归栏」，禁止假绿「已进专栏」。
- **多数平台不能可靠地用 API 创建容器**；默认策略是「站内建好 → Linggo 绑定 id」。

---

## 2. 已调研清楚的结论

### 2.1 社区怎么做（对照）

| 来源 | 模式 | 结论 |
|------|------|------|
| **Wechatsync** | 几乎不映射 | `Article` 可有 `category`/`tags`，适配器对 cnblogs/csdn/juejin 多写空/`0`/`[]`；仅掘金实现 `getCategories()` → `tag_api/v1/query_category_briefs` |
| **简书 / 语雀类** | 容器取第一个 | `notebook_id` / `book_id` = 列表首项；**无按名匹配** |
| **elog → WP/Halo** | 按名匹配 + 可创建 | front-matter → id；缺失则 `createCategory`——**仅自建 CMS**，不能套到掘金/CSDN/博客园 |
| **掘金社区工具** | 绑定已有专栏 | publish 可传 `column_ids[]`；**创建专栏**多依赖站内，开放创建不可靠 |

**含义：** Wechatsync **不是**「项目→专栏」的现成模板；Linggo 若做映射是差异化能力，但要自建数据模型与列表 API。

### 2.2 Linggo 现状（代码事实）

| 层 | 现状 |
|----|------|
| **Project** | 内容库文件夹：`projects` 表 + `source_docs.project_id`；CRUD/移动文档。**无**平台外键 |
| **publishFromLibrary** | `contentId` + `platforms[]`；无 taxonomy 参数 |
| **claim / DeliverJob** | 仅 `title` / `contentHtml` / `contentMarkdown?` / `deliveryMode`——**无落点字段** |
| **扩展 deliver** | 除简书外，taxonomy 字段一律空或硬编码；简书 = `notebooks[0].id` |
| **映射 UI / 表** | **不存在** |
| **PRODUCT** | 掘金目标写过「必填分类标签」；知乎「话题失败兜底」——均未接线 |

### 2.3 各平台：草稿 / 直发 · 落点字段（已在仓内核对）

| 平台 | 落点概念 | 草稿 API / 字段 | 直发 API / 字段 | Linggo 当前写入 | 列表 API（已知） | 创建容器 API |
|------|----------|-----------------|-----------------|-----------------|------------------|--------------|
| **掘金** | 分类、标签、专栏、主题 | `article_draft/create`：`category_id`, `tag_ids` | `article/publish`：`column_ids`, `theme_ids` | `"0"` / `[]` / `[]` / `[]` | **有（社区）**：`GET tag_api/v1/query_category_briefs`（Wechatsync；Linggo **未调**） | **未知**（见 §3） |
| **博客园** | 分类、合集、站点分类、标签、团队 | `POST i.cnblogs.com/api/posts`：`categoryIds`, `categories`, `collectionIds`, `siteCategoryId`, `tags`, `blogTeamIds` | BestEffort **仅草稿**（非 draft 直接拒） | 全 `null` / `[]` | **未摸清**（见 §3） | **未摸清** |
| **CSDN** | 个人分类、标签 | 同接口 `saveArticle`：`categories`, `tags`（字符串） | 同接口；`status`/`pubStatus` 区分草稿/直发 | `""` / `""` | **未摸清** | **未摸清** |
| **简书** | 文集 `notebook` | `GET /author/notebooks` → `POST /author/notes`（`notebook_id`）→ `PUT` 正文 | **无**公开直发（PRODUCT：需官方/逆向） | **`notebooks[0].id`** | **有（Linggo 已用）**：`/author/notebooks` | **无**（错误提示先站内创建） |
| **知乎** | 话题（非「专栏文件夹」）；专栏是文章形态本身 | 草稿 create/PATCH：**无话题字段** | `PUT .../publish` 现传 `{}` | 未接线；失败文案提示编辑页补话题 | **未摸清** 话题搜索/绑定接口 | N/A（绑已有话题） |
| **微信 OA** | 公众号草稿箱（无项目级专栏夹） | Official `draft/add` | 另链发布 | 无 taxonomy | N/A | N/A |
| **小红书** | — | 投递未接线 | — | — | — | — |

### 2.4 结构要点（已确认）

1. **掘金字段拆两步**：分类/标签在 **草稿 create**；专栏在 **publish**。仅发草稿时，「项目→专栏」可能落不到专栏，只能落到分类（若填）。
2. **CSDN**：同一 `saveArticle`，草稿/直发都能带 `categories`/`tags`。
3. **博客园**：body 已预留分类/合集位，但当前产品路径只有草稿。
4. **简书**：唯一「真选落点」，但策略是第一个文集——应按映射改为指定 `notebook_id`。
5. **claim 是断点**：不扩展 `ExtensionClaimedJob` / `DeliverJob`，扩展无法按项目填字段。

---

## 3. 尚未调研清楚（必须写明）

下列项**不能当已实现依据**；开工对应平台前需补调研并回写本 Plan。

### 3.1 列表 / 解析 API（高优先级缺口）

| 平台 | 缺口 | 已知线索 | 需要确认 |
|------|------|----------|----------|
| **掘金专栏** | 用户「我的专栏」列表 endpoint、响应里 id/title 字段 | 社区有专栏详情/文章列表逆向；publish 吃 `column_ids` | **我的专栏列表** URL、鉴权、分页；与 `category_id` 是否可同时设 |
| **掘金标签** | 可选标签列表 / 搜索 | draft 有 `tag_ids: []`；PRODUCT 提必填标签 | 列表 API、是否强制、草稿阶段能否只填分类 |
| **博客金分类 / 合集** | 用户分类列表、合集列表 | POST body 字段名已对齐社区 | GET 哪个 path；id 类型（int/string）；合集 vs 分类是否互斥 |
| **CSDN 个人分类** | 分类列表 API；`categories` 字符串格式（名？逗号分隔？） | Wechatsync 传 `''` | 列表 endpoint；写入格式；标签 `tags` 格式与上限 |
| **知乎话题** | 搜索话题、绑定到草稿/发布的真实请求 | 产品提示「补话题」；publish 现 `{}` | 绑定发生在 publish 前哪一步；请求字段名；是否可多话题 |
| **博客园站点分类 / 团队** | `siteCategoryId` / `blogTeamIds` 语义与可选值 | body 有字段 | 个人博客是否用得上；列表来源 |

### 3.2 创建容器 API

| 平台 | 缺口 |
|------|------|
| 掘金 | 能否 API **创建专栏**？社区倾向「仅绑定已有」——需抓包或文档确认后写死产品文案 |
| 博客园 | 新建分类/合集是否有写 API，还是仅后台 UI |
| CSDN | 新建个人分类是否有 API |
| 简书 | 新建文集：目前明确 **未接线**；是否存在可用 POST（未调研） |
| 知乎 | 话题为平台全局，无「创建专栏夹」模型 |

**Plan 默认假设（可被推翻）：** 全平台「绑定已有 + 站内创建」；**不**做自动 create，除非某平台补调研证明稳定可建。

### 3.3 草稿 vs 直发行为差异（未用真实账号验完）

| 问题 | 状态 |
|------|------|
| 掘金：仅草稿时填 `category_id`，不 publish——分类是否保留在草稿箱 UI | **未实测**（直发已确认：无有效分类则 publish 拒；见 juejin-besteffort-parity §5.1） |
| 掘金：publish 不传 `column_ids` 与传空数组是否等价 | **未实测** |
| CSDN：草稿保存带 categories，直发是否必须非空 | **未实测** |
| 博客园：只填 `collectionIds` 不填 `categoryIds` 是否接受 | **未实测** |
| 知乎：无话题时 BestEffort 直发成功率 / 错误码 | PRODUCT 已提兜底；**接口未摸清** |

### 3.4 产品 / 边界未拍板

| 决策点 | 选项（待定） |
|--------|----------------|
| 缺映射时默认 | A 仍发草稿不归栏并提示 · B 跳过该平台 · C 弹窗必选 |
| 同名匹配 | 仅建议 vs 自动绑定唯一同名 |
| 项目改名 | 映射跟 id 不跟名（推荐）还是重算同名 |
| 一对多 | 一项目多专栏（掘金 `column_ids`）是否支持 |
| 标签 / 话题 | 是否纳入「项目映射」还是独立「发布偏好」 |
| 简书无直发 | 映射只服务草稿；直发里程碑另计 |
| 小红书 / 头条等 | 投递未接线前 **不做** 落点映射 |

### 3.5 仓外 / 权限环境

| 项 | 说明 |
|----|------|
| Wechatsync `references/` | 本机调研时部分路径可能未 clone；结论以已读适配器 + Linggo 扩展为准，**补 clone 后应再对一次掘金/博客园字段** |
| 登录态抓包 | 专栏列表等需真实 cookie；CI 无法代替 |
| 各平台 ToS | 逆向列表 API 的稳定性与合规——实现时记入 REFERENCES copy log |

---

## 4. 推荐方案（调研意见 → 待实现）

### 4.1 数据模型（建议）

显式映射，**不要**隐式「项目名 === 专栏名」作为唯一真相：

```
project_platform_targets
  project_id
  platform          -- cnblogs | csdn | juejin | jianshu | ...
  container_kind    -- category | column | collection | notebook | tag | topic | ...
  remote_id         -- 平台侧 id（字符串存）
  remote_name       -- 展示用缓存（可刷新）
  unique(project_id, platform, container_kind)  -- 若允许多专栏再放宽
```

同名「Python」只作 **列表匹配建议**，用户确认后写入 `remote_id`。

### 4.2 管道

```
项目映射表
  → publish / outbox / job 解析 taxonomy
  → claim ExtensionClaimedJob 增加可选 taxonomy（按平台 shape 或通用 KV）
  → DeliverJob 透传
  → 各平台 deliver：有则填字段，无则保持空 + 产品向提示
```

### 4.3 能力分层

| 层 | 平台能力 | 行为 |
|----|----------|------|
| **A 可列可选** | 简书文集（已有）；掘金分类（社区列表，待接入）；掘金专栏（列表待补全） | UI 选绑；claim 填 id |
| **B 字符串分类** | CSDN `categories`/`tags`（格式确认后） | 映射名或 id→按平台格式写入 |
| **C 字段预留、列表未知** | 博客园分类/合集 | 先支持「手动填 id/名」或补列表后再升级 A |
| **D 弱/未接线** | 知乎话题；小红书 | 不承诺项目级专栏；话题作独立偏好或发布后提示 |
| **E 不适用** | 微信 OA 草稿箱 | 不映射项目专栏 |

### 4.4 建议落地阶段

| 阶段 | 内容 | 退出标准 | 依赖 §3 |
|------|------|----------|---------|
| **T0** | 固化本 Plan；PRODUCT/ROADMAP 挂链；映射表 DDL + 空 UI 骨架（可选） | 文档与未知项无歧义 | — |
| **T1** | 扩展 claim/`DeliverJob` taxonomy 契约；简书按映射选 `notebook_id`（无映射则保持首个或失败策略按拍板） | 简书可测：项目 A→文集 A | 产品缺映射默认；**桥接前置**见 runtime Plan [§9.4 S5a](./platform-adapter-runtime.md)（adapter 先消费 `job.taxonomy`，默认首个 + 诚实提示） |
| **T2** | 掘金：扩展 `listJuejinCategories`（J4）+ 项目设置粘贴 category/column → claim 填 taxonomy；deliver 已消费 | claim 测例锁字段；专栏**列表 API（U5）仍未摸清**，不做假下拉；人工目视归栏 | §3.1 U5 仍 open；§3.3 实测待人工 |
| **T3** | CSDN / 博客园：补列表调研后写入 categories / categoryIds·collectionIds | 至少一侧可测归栏 | §3.1–3.2 |
| **T4** | 知乎话题（若接口摸清）；标签/多容器；自动同名建议 | PRODUCT「话题兜底」可关闭假失败 | §3.1 知乎 |

---

## 5. 非目标（本 Plan 不做）

- 全平台 API **自动创建** 专栏/分类（除非单平台补调研推翻 §3.2 假设）
- 云端代持 BestEffort Cookie 做映射刷新
- 小红书/未接线平台的落点 UI
- 用项目名隐式覆盖用户未确认的远端绑定

---

## 6. 验收原则（防假绿）

- 有映射：平台草稿箱/已发布页能看到对应容器（人工或 fixture 锁字段）。
- 无映射：任务成功但 UI/complete 文案不声称「已入专栏」。
- 测例：claim 载荷含 taxonomy；扩展 mock 断言 body 字段；禁止只绿「发出去」。
- 每接一平台列表 API：在 [REFERENCES.md](../REFERENCES.md) 记 endpoint + 是否 clean-room。

---

## 7. 文档索引

| 产物 | 路径 |
|------|------|
| 本 Plan | `docs/plans/project-platform-taxonomy.md` |
| 调研 Canvas（过程） | Cursor canvases：`project-column-mapping-research` · `taxonomy-api-fields-research` |
| 扩展落点现状 | `apps/extension/platforms/{juejin,cnblogs,csdn,jianshu,zhihu}/index.js` |
| Claim 契约 | `packages/application/src/extension.ts` · `apps/extension/platforms/types.js` |

---

## 8. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-06 | 首版：社区调研 + 仓内字段核对 + 未清项清单 + 分阶段建议 |
| 2026-08-08 | T1 交叉链接 runtime §9.4：简书 S5a（消费 taxonomy）→ S5b/T1（映射 UI） |
| 2026-08-08 | **T1/S5b 竖切：** `project_platform_targets` + claim 填 `extra.notebookId` + `/api/projects/:id/platform-targets` + Content「项目设置」粘贴文集 ID |
| 2026-08-08 | **T2 竖切：** claim 填掘金 `categoryId`/`columnIds`；项目设置粘贴分类/专栏 ID；J4 `query_category_briefs`；U5 专栏列表下拉未做 |
