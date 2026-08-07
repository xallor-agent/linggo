# Plan：掘金 BestEffort 对齐 CSDN / 博客园 / 知乎结构

状态：**进行中**（J1–J3 → 扩展 **0.7.22**；待 J5 人工验收 / J4 列表钩子深化）  
日期：2026-08-07 · 更新：2026-08-08（ImageX）  
对照实现：`apps/extension/platforms/{csdn,cnblogs,zhihu}/`  
社区参考：`references/wechatsync/.../platforms/juejin.ts`（行为 clean-room，不 vendor GPL）  
相关：[PRODUCT.md](../PRODUCT.md) · [REFERENCES.md](../REFERENCES.md) · [project-platform-taxonomy.md](./project-platform-taxonomy.md) · **运行时合同（优先）**：[platform-adapter-runtime.md](./platform-adapter-runtime.md) · `apps/extension/AGENTS.md`

> **依赖：** 开工 J1 前应完成运行时 Plan 的 **C0（合同补丁）**；J2/J3/J4 分别挂靠 C1 TransportSpec、C3 MediaProvider、job.taxonomy 消费（勿在本 Plan 内长出胖 adapter）。

---

## 1. 目标

以当前 **CSDN / 博客园 / 知乎** 的扩展分层与质量条，把掘金从「能跑的骨架」提升到 **可验收的 BestEffort 适配**：

| 维度 | 目标 |
|------|------|
| 控制流 | 对齐社区：登录探测 → CSRF → 草稿 create →（可选）publish；Origin/Referer 可靠 |
| 结构 | 与 cnblogs/csdn 同构：纯函数可测 + deliver mock 测例 + 产品向错误文案 + registry/`ensureTransport` |
| 能力 | 草稿 + 直发（设置项 `bestEffortDelivery`）；Markdown `mark_content`；图床 ImageX（PRODUCT 已列） |
| 诚实 | 分类/标签/专栏未接映射前保持空/`0`，失败文案引导补全；禁止假绿「已发布/已归栏」 |
| 测试 | 扩展单测 +（可选）application claim/complete e2e，对齐 cnblogs 模式 |

**非目标（本 Plan 不做完）：**

- 完整「Linggo 项目 → 掘金专栏」映射 UI（见 [project-platform-taxonomy.md](./project-platform-taxonomy.md) T2；本 Plan 只预留字段与列表 API）
- 自动 API 创建专栏/标签
- 云端 Cookie 代发

---

## 2. 现状快照（已调研）

### 2.1 Linggo 已有（骨架）

| 层 | 路径 | 状态 |
|----|------|------|
| 扩展适配器 | `apps/extension/platforms/juejin/index.js` | `checkAuth` + CSRF HEAD + draft/create + publish；`category_id:"0"` / `tag_ids:[]` / `column_ids:[]` |
| Registry | `platforms/registry.js` | 已注册；`capabilities: detect/draft/publish` |
| Manifest | `host_permissions` | `juejin.cn` / `api.juejin.cn` / `*.juejin.cn`；**无** `imagex.bytedanceapi.com` |
| Formatter | `packages/formatter/.../juejin` | Markdown + Mermaid→data URI；claim 带 `contentMarkdown` |
| Publisher | `packages/publisher/src/juejin.ts` | extension-only stub |
| Domain / API | `PlatformId` 含 `juejin` | 库发布可选 |
| 测例 | — | **无** `juejin/*.test.js`；无 e2e |
| DNR | `header-rules.js` | **仅博客园**；掘金靠 fetch headers 写 Origin/Referer |

### 2.2 社区 Wechatsync 掘金（行为清单）

| 步骤 | 社区行为 | Linggo 现状 |
|------|----------|-------------|
| Header 规则 | DNR：`api.juejin.cn` + `imagex.bytedanceapi.com` 强制 Origin/Referer | 仅 fetch 选项；ImageX 未接 |
| Auth | `GET user_api/v1/user/get` → `user_id` / `user_name` | 已对齐 |
| CSRF | `HEAD user_api/v1/sys/token` → `x-ware-csrf-token` 第 2 段；可缓存 | 已对齐（无缓存） |
| 图床 | ImageX：`gen_token` → ApplyImageUpload（AWS4）→ TOS PUT（CRC32）→ Commit → `get_img_url`；跳过 juejin/byteimg CDN | **未实现**（Mermaid data URI 会进草稿裸链） |
| 草稿 | `POST content_api/v1/article_draft/create`，`mark_content`，`edit_type:10`，`category_id:'0'`，`tag_ids:[]`，`brief_content:''` | 已对齐；Linggo 额外 pad brief 50–100（利于直发，保留） |
| 发布 | **上游 draft-only**；Linggo/社区工具另有 `article/publish` + `column_ids`/`theme_ids` | Linggo 已有 publish 分支 |
| 分类列表 | `GET tag_api/v1/query_category_briefs` → `{category_id, category_name}` | **未调用** |

### 2.3 相对「成熟三平台」的结构差距

| 成熟做法（CSDN/博客园/知乎） | 掘金缺口 |
|------------------------------|----------|
| 纯函数导出 + `index.test.js`（解析/文案/源码锁） | 无；`makeBrief`/CSRF 解析未单测 |
| `deliver.test.js` mock fetch/cookie/DNR | 无 |
| 产品向 `format*WriteError`（优先 `err_msg`，禁堆栈当主文案） | 错误多为英文/技术拼接 |
| `ensureTransport` / 平台 DNR（博客园） | 无；ImageX 必需要 DNR |
| 图床（CSDN 有 OBS；知乎有 uploaded_images） | PRODUCT 标明 ImageX 未做 |
| 防假绿：live fixture / 空断言禁止 | 无掘金测例 |
| application e2e（cnblogs claim/complete SoT） | 无 juejin e2e |

---

## 3. 目标架构（对齐现有分层）

```
apps/extension/platforms/juejin/
  index.js          # 瘦 PlatformAdapter：checkAuth / deliver（消费 job + runtime）
  index.test.js / deliver.test.js
platforms/media/juejin-imagex/   # ImageX provider（见运行时 Plan C3；勿堆进 index.js）
shared/transport                 # 挂 TransportSpec（见运行时 Plan C1）
packages/formatter/.../juejin/
packages/application/            # 可选 e2e
```

消息与契约不变：

- claim 继续提供 `contentMarkdown` + `deliveryMode`
- 侧栏：`checkAuth` → SW `authResultToUiState`（登录即可「可用」；掘金**暂不**做博客园式写门禁 POST，除非实测「无分类不可存草稿」——见 §5）
- complete：扩展错误字符串为 SoT

---

## 4. 分阶段实施

### J1 — 结构与测例 parity（先于功能膨胀）

**做：**

1. 抽出并导出纯函数：`parseJuejinCsrfWareToken`、`makeJuejinBrief`、`formatJuejinWriteError`、`parseJuejinApiError(json/text)`。
2. `index.test.js`：CSRF 格式、brief 长度边界、`err_no`/`err_msg` 产品文案（无 HTTP 堆栈主文案）。
3. `deliver.test.js`：mock `user/get`、CSRF HEAD、`article_draft/create`、`article/publish`；锁 draft-only 不调 publish；publish 成功取 `article_id`；业务 `err_no≠0` 文案含草稿链接。
4. 源码锁：deliver 不发明社区没有的预检门禁字符串。
5. `package.json` test 脚本纳入 `platforms/juejin/*.test.js`。

**退出：** `pnpm --filter @linggo/extension test` 含掘金测例全绿。

### J2 — 运输层与控制流加固

**做：**

1. `ensureTransport()`：DNR 规则（扩展 initiator）  
   - `*://api.juejin.cn/*` Origin/Referer=`https://juejin.cn`  
   - 为 J3 预留 `*://imagex.bytedanceapi.com/*`（可同批或随图床加）  
   实现放 `shared/header-rules.js` 或 `juejin/header-rules.js`，由 `registry.ensureAllTransports` 调用（同博客园模式）。
2. `manifest.json`：若加 ImageX，补 `https://imagex.bytedanceapi.com/*`（及社区用到的 upload host 模式——**见 §5 未清项**）。
3. deliver：先 `ensureTransport`；失败策略二选一（实现时拍板）：fail-fast 产品句「请重载扩展」**或** console.warn + 继续（掘金目前靠 fetch headers，历史上可工作——优先与博客园一致 fail-fast，若实测过严再降级）。
4. CSRF：可选短缓存（单次 deliver 内复用 create+publish）。

**退出：** mock 测例断言 DNR 规则安装；手动：侧栏掘金「可用 · {昵称}」；草稿投递进编辑器。

### J3 — ImageX 图床（PRODUCT 缺口）

**做：**

1. Clean-room 复刻社区控制流（不复制 GPL 源码）：  
   `imagex/v2/gen_token` → ApplyImageUpload → PUT TOS（Content-CRC32）→ CommitImageUpload → `get_img_url`。  
2. AWS4 签名与 CRC32：新建 MIT 许可实现或抽到 `platforms/juejin/aws4.js` / `crc32.js`，**单测向量**锁死。  
3. `deliver` 前处理 `contentMarkdown` 中 `![](url)` / data URI：跳过已是 `juejin.cn` / `byteimg.com` / `p*-juejin`；失败策略 = 保留原 URL + `console.warn`（同社区），不阻断整篇（或：严格模式可配置——默认宽松）。  
4. Formatter 的 Mermaid data URI 依赖本阶段才「真可用」。

**退出：** 含一张外链或 data URI 图的稿，草稿内图片为掘金 CDN；单元测覆盖签名/跳过规则；REFERENCES 记 ImageX 条目。

### J4 — 分类 / 标签钩子（轻量；完整映射另 Plan）

**做：**

1. 实现 `listJuejinCategories()` → `query_category_briefs`（纯 fetch + 解析测例）。  
2. deliver 仍默认 `category_id:"0"`；若 claim/job 将来带 `taxonomy.categoryId` 则填入（字段名在实现时写入 `DeliverJob` JSDoc，**可先读 optional 扩展字段避免阻塞**）。  
3. 直发失败且文案含分类/标签时：保持现有「打开草稿补全」产品句；补 fixture。  
4. **不**在本阶段做项目映射 UI（交给 taxonomy Plan T2）。

**退出：** 分类列表函数有测；文档写明「映射未接时行为」；与 taxonomy Plan 交叉链接。

### J5 — 联调验收与文档

**做：**

1. 可选 `packages/application/src/juejin-extension-e2e.test.ts`：claim 含 markdown、complete 失败文案 SoT（用**当前**产品句，勿锁退役技术文案）。  
2. 更新 `apps/extension/AGENTS.md` 掘金检查清单；`docs/REFERENCES.md` copy log；`PRODUCT.md` 掘金行状态。  
3. bump `manifest` + `background` `VERSION`。  
4. 人工清单：登录检测 → 草稿 → 直发 → 带图草稿。

**退出：** 文档与版本一致；人工三条路径通过。

---

## 5. 尚未调研清楚（必须标出）

| ID | 缺口 | 影响阶段 | 如何补 |
|----|------|----------|--------|
| U1 | 掘金 **创建草稿是否强制** 非 0 的 `category_id` / 非空 `tag_ids` | J4 / 产品文案 | 真实账号分别试 `0`+空标签 存草稿 vs 直发；记 err_no |
| U2 | ImageX **UploadHosts** 是否固定域名；manifest 要写死哪些 host | J2/J3 | 抓一次 ApplyImageUpload 响应；或通配策略评估 |
| U3 | AWS4 / CRC32 是否已有可复用 MIT 实现于 monorepo | J3 | 搜仓内；否则最小自研 + 向量测例 |
| U4 | `brief_content` 空串 vs 50–100 字：直发哪个被拒 | J1 保持 pad；U 验证 | 实测 publish |
| U5 | 用户专栏列表 API（`column_ids` 来源） | J4 深化 / taxonomy T2 | 抓包编辑器发布请求；本 Plan 可不阻塞 |
| U6 | `theme_ids` 语义与是否必填 | J4 | 社区工具常传 `[]`；实测 |
| U7 | api.juejin.cn 是否 **必须** DNR（仅 headers 是否仍 403） | J2 | 对比装/不装 DNR 的 create |
| U8 | 标签列表/搜索 API | taxonomy / 完善标签 | 非 J1–J3 阻塞 |

默认假设（可被 U1–U8 推翻）：

- 草稿允许 `category_id:"0"` + 空标签（与社区一致）。  
- 直发可能要求补分类标签——失败则保留草稿链接提示（已有）。  
- ImageX 需要 DNR + 额外 host_permissions。

---

## 6. 控制流（目标顺序）

```
checkAuth:  GET user/get
deliver:
  1) ensureTransport (DNR)
  2) checkAuth
  3) require contentMarkdown
  4) rewrite images via ImageX (J3+)
  5) getCsrfToken (HEAD sys/token)
  6) POST article_draft/create
  7) if deliveryMode===draft → return draftUrl
  8) POST article/publish { draft_id, column_ids:[], theme_ids:[], sync_to_org:false }
  9) return post URL / published:true
```

与社区差异（有意保留）：

- **支持 publish**（社区上游 draft-only）。  
- **brief pad 50–100**（社区 create 传空；利于直发）。  
- 图床失败默认不整篇失败（与社区「保留原 URL」一致）。

---

## 7. 测试与防假绿

| 保护点 | 最低测例 |
|--------|----------|
| CSRF 解析 | ware-token 含逗号；缺 header → 明确错误 |
| brief | &lt;50 补齐；&gt;100 截断 |
| create 成功 | mock 返回 `data.id`；draft 模式无 publish 调用 |
| publish 成功 | `article_id` → `juejin.cn/post/{id}` |
| 业务错误 | `err_no≠0` → 产品句；草稿已创建时带 editor URL |
| ImageX（J3） | 跳过 CDN；签名向量；失败保留原链 |
| e2e（J5） | claim markdown；complete error 原文 SoT |

禁止：`hits >= 0` 空断言；只绿 happy path；把 ImageX/AWS 细节写进用户主文案。

---

## 8. 验收清单（宣称「掘金适配完成」前）

- [ ] 扩展版本已 bump；用户重载后桥版本一致  
- [ ] 侧栏掘金登录昵称正确  
- [ ] 草稿：库发布 → 认领 → `editor/drafts/{id}` 可见正文  
- [ ] 直发：`bestEffortDelivery=publish` → 线上 post 或失败时草稿可打开补分类  
- [ ] 带 Mermaid/外链图：图为掘金 CDN（J3 后）或诚实降级  
- [ ] `pnpm --filter @linggo/extension test` 含掘金文件  
- [ ] REFERENCES / PRODUCT / 本 Plan 状态更新  

---

## 9. 建议落地序与依赖

```
J1 测例与结构 ──┬──► J2 DNR/运输 ──► J3 ImageX ──► J5 验收
                └──► J4 分类列表钩子（可与 J3 并行；映射 UI 不阻塞）
```

- **不阻塞** taxonomy 大 Plan；J4 只打钩子。  
- J3 是相对 CSDN/知乎图床的主缺口，工作量最大（AWS4/CRC/多步上传）。  
- 若资源紧：先 J1+J2+人工草稿/直发验收，ImageX 标为 J3 明确未完成（与 PRODUCT 现状一致），避免未测图床却宣称「适配完成」。

---

## 10. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-07 | 首版：对照社区 + CSDN/博客园/知乎结构差距；J1–J5 与未清项 U1–U8 |
| 2026-08-08 | **J1+J2 落地：** 纯函数/测例、`transportSpecId=juejin`（api+imagex DNR）、产品向错误文案、可选 taxonomy 消费；扩展 **0.7.21** |
| 2026-08-08 | **J3 ImageX：** `platforms/media/juejin-imagex/{aws4,crc32,upload,hosted,index}`；软失败保留原链；扩展 **0.7.22** |
