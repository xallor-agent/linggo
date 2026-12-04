> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：掘金 BestEffort 对齐 CSDN / 博客园 / 知乎结构

状态：**代码侧已落地（J1–J5；登录探测修复 ≥0.7.31）** · 人工浏览器清单仍待本地勾选  
日期：2026-08-07 · 更新：2026-08-08（`aid=2608` 登录假阴性）  
对照实现：`apps/extension/platforms/{csdn,cnblogs,zhihu}/`  
社区参考：`references/wechatsync/.../platforms/juejin.ts`（行为 clean-room，不 vendor GPL）  
相关：[PRODUCT.md](../PRODUCT.md) · [REFERENCES.md](../REFERENCES.md) · [project-platform-taxonomy.md](./project-platform-taxonomy.md) · **运行时合同**：[platform-adapter-runtime.md](./platform-adapter-runtime.md) · `apps/extension/AGENTS.md`

---

## 1. 目标

以当前 **CSDN / 博客园 / 知乎** 的扩展分层与质量条，把掘金从「能跑的骨架」提升到 **可验收的 BestEffort 适配**。

**非目标（本 Plan 不做完）：**

- 专栏/标签列表下拉、多专栏、`theme_ids`（见 taxonomy U5/U8）
- 自动 API 创建专栏/标签
- 云端 Cookie 代发

---

## 2. 现状快照（2026-08-08）

| 层 | 状态 |
|----|------|
| 适配器 | `juejin/{index,write,errors,constants,categories}` 瘦 adapter + barrel |
| Transport | `transportSpecId=juejin`（api + imagex DNR） |
| Media | `mediaProviderId=juejin-imagex`（软失败） |
| Taxonomy | deliver 读 `categoryId`/`tagIds`/`columnIds`；claim T2 填 category/column（粘贴） |
| J4 | `listJuejinCategories` → `query_category_briefs` + 测例 |
| J5 e2e | `packages/application/src/juejin-extension-e2e.test.ts` |
| 版本 | **0.7.24** |

无映射时：`category_id:"0"` / `tag_ids:[]` / `column_ids:[]`；有 claim taxonomy 则填入。禁止假绿「已归栏」。

---

## 3–4. 阶段（已关闭）

| 阶段 | 状态 |
|------|------|
| **J1** 结构与测例 | ✅ |
| **J2** Transport / DNR | ✅ |
| **J3** ImageX | ✅ |
| **J4** 分类列表钩子 | ✅ `categories.js` |
| **J5** e2e + 文档 | ✅ 代码/文档；人工见 §8 |

---

## 5. 尚未调研清楚（仍 open）

| ID | 缺口 | 备注 |
|----|------|------|
| U5 | 用户「我的专栏」列表 API | T2 用粘贴分类/专栏 ID；下拉另开 |
| U8 | 标签列表/搜索 | 非本轮 |
| U4/U6 | brief / theme 产品规则 | 人工实测补 |

### 5.1 已确认（2026-08 联调）

| 项 | 结论 |
|----|------|
| **U1 分类** | **草稿**可 `category_id:"0"`；**直发** `article/publish` 要求有效分类（如「至少添加一个分类」）。标签也常被编辑器/API 强制。 |
| **账户受限** | `抱歉，您的账户目前受到限制，暂时无法发布文章` 为掘金 publish 业务回包；与**反复推送/自动重试**高度相关。产品文案保留草稿链，**勿**再包成「补全分类」。 |
| **自动重试** | **已禁止**：BestEffort 失败 outbox permanent；勿恢复 auto-retry 开关。 |

---

## 7. 测试与防假绿

| 保护点 | 测例 |
|--------|------|
| CSRF / brief / create / publish | `juejin/index.test.js` · `deliver.test.js` |
| ImageX | `media/juejin-imagex/*` |
| 分类列表 | `categories.test.js` |
| e2e | claim markdown；complete error SoT；publish 保持；**complete fail → outbox permanent** |

---

## 8. 验收清单

### 代码（已勾）

- [x] 扩展版本 bump（0.7.24）
- [x] `pnpm --filter @linggo/extension test` 含掘金文件
- [x] REFERENCES / PRODUCT / 本 Plan 状态更新
- [x] application `juejin-extension-e2e.test.ts`

### 人工浏览器（待你本地勾选；CI 不代登）

- [ ] 重载扩展后桥版本 = **0.7.24**
- [ ] 侧栏掘金登录昵称正确
- [ ] 草稿：库发布 → 认领 → `editor/drafts/{id}` 可见正文
- [ ] 直发：`bestEffortDelivery=publish` → 线上 post 或失败时草稿可打开补分类
- [ ] 带 Mermaid/外链图：图为掘金 CDN 或诚实降级（warnings）
- [ ] 项目设置粘贴分类/专栏后：草稿带分类、直发带专栏（目视）

---

## 10. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-07 | 首版：对照社区 + CSDN/博客园/知乎结构差距；J1–J5 与未清项 U1–U8 |
| 2026-08-08 | **J1+J2 落地：** 纯函数/测例、`transportSpecId=juejin`；扩展 **0.7.21** |
| 2026-08-08 | **J3 ImageX：** `juejin-imagex/*`；扩展 **0.7.22** |
| 2026-08-08 | **J4+J5：** `listJuejinCategories`、juejin e2e、文档；扩展 **0.7.24**（taxonomy T2 同步） |
| 2026-08-08 | **登录假阴性：** `user/get` 缺 `aid=2608` → `err_no=2 参数错误` 被当成需登录；统一 `juejinApiUrl`；扩展 **0.7.31** |
| 2026-08-08 | **U1 / 限流 / 禁自动重试：** 直发须分类；账户受限文案不套分类提示；BestEffort complete 失败 permanent（见 PRODUCT / AGENTS） |
