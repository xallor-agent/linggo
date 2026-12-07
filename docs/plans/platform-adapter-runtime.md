> 2026-12-07 退役说明：简书已从 1.5.0 全面移除。下文提及的简书代码路径、文集映射、计划与历史能力均已失效，不得据此恢复支持。

> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：BestEffort 平台运行时与适配器合同优化

状态：**进行中**（§9 Act on 已落地；S5b/T1 竖切；掘金 J1–J3 Media Ready → **0.7.22**）  
日期：2026-08-07 · 更新：2026-08-08（0.7.22）  
范围：扩展多平台层 + claim 准备层（非单平台 API 对齐）  
相关：

- 掘金能力对齐（依赖本 Plan 合同）：[`juejin-besteffort-parity.md`](./juejin-besteffort-parity.md)
- 项目→专栏/分类映射：[`project-platform-taxonomy.md`](./project-platform-taxonomy.md)
- 契约现状：`apps/extension/platforms/types.js` · `registry.js` · `AGENTS.md`

---

## 0. 定位

本 Plan **不**替代掘金/博客园等「平台 API 行为对齐」。

| Plan | 回答的问题 |
|------|------------|
| **本 Plan（运行时合同）** | 平台适配器允许知道什么？Transport / Media / Taxonomy / Capability 谁拥有？ |
| `juejin-besteffort-parity` | 掘金 auth/CSRF/create/publish/ImageX **行为**如何做对？ |
| `project-platform-taxonomy` | 项目如何映射到各平台落点？ |

**原则：** 先收敛边界，再扩平台；避免每个新平台复制一套「胖 adapter」。

**非目标：**

- 重写全部已上线平台控制流
- 一次到位拆出完整 monorepo `packages/media-uploader`（可演进，首期扩展内 provider 即可）
- 实现完整 taxonomy UI（仍属 taxonomy Plan）

---

## 1. 内部实现问题清单（SoT）

按严重度与所属边界归类。条目均来自当前代码事实，不是掘金 Plan 独有臆测。

### A. 契约层（`types.js` / registry）

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **A1** | `PlatformCapability` 过窄：仅 `detect \| draft \| publish` | 无 `media` / `taxonomy` / `transport`；无法表达「能草稿不能直发」以外的能力 |
| **A2** | capabilities **不驱动**投递资格 | `deliverablePlatformIds()` 只看 `typeof deliver === "function"`，capabilities 可与实现漂移 |
| **A3** | `ensureTransport` 挂在 adapter 上、按平台手写 | 仅 cnblogs 实现；无 declarative `TransportSpec`；新平台易复制「每人一个 ensure」 |
| **A4** | `DeliverJob` 字段过扁 | 仅有 title/html/md/`deliveryMode`；无 taxonomy、media 策略、client 投递键 |
| **A5** | JSDoc 合同无强制校验 | 无运行时 assert（capabilities 含 publish 但 deliver 拒绝 publish 等） |

### B. Transport / DNR

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **B1** | DNR 实现是博客园特例函数 | `shared/header-rules.js` → `ensureCnblogsHeaderRules`；非通用 rule table |
| **B2** | 多数可投递平台无 transport 钩子 | 掘金/CSDN/知乎依赖 fetch `Origin`/`Referer`；与 AGENTS「仅 headers 不够」存在平台间不一致 |
| **B3** | `ensureAllTransports` 失败只 `console.warn` | 启动时吞掉错误；侧栏可能仍显示可用，投递才爆（博客园有 `need_reload`，未推广） |
| **B4** | manifest `host_permissions` 与 adapter 声明双维护 | 靠人工 checklist；无 CI 对账（`collectHostPermissions` 存在但未强制） |

### C. Media（图床）

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **C1** | 图床逻辑内嵌在平台 `index.js` | CSDN：OBS + `materialize*`；知乎：`uploaded_images` + `materializeZhihuImages`；掘金：无 |
| **C2** | 无 `MediaProvider` 接口 | 正则替换、失败策略、跳过 CDN 规则各写一套 |
| **C3** | claim 与 deliver 责任切割不清 | application：`asset → data URI`；扩展：再上传 CDN；formatter 掘金 Mermaid→data URI，无 CDN 则裸进草稿 |
| **C4** | 文档与代码漂移 | `PRODUCT.md` 仍写知乎「图上传未做」，扩展已实现 upload |
| **C5** | 图床失败策略不统一 | 知乎：warn 保留原 URL；CSDN：失败可抛；无合同约定 |

### D. DeliveryMode / Capability 使用

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **D1** | 全局设置压过平台能力 | `bestEffortDelivery` 写入每个 claim job；cnblogs/jianshu 在 deliver 内对 `publish` **抛错** |
| **D2** | draft/publish 分支 ad-hoc | 各 adapter 各自 `if (deliveryMode === "draft")`；无统一「能力不足」产品句 |
| **D3** | UI 对 capabilities 使用不完整 | popup 用 detect-only 等特殊判断；缺少「可草稿不可直发」的稳定展示合同 |

### E. Taxonomy / 业务渗入 adapter

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **E1** | adapter 硬编码落点默认值 | 掘金：`category_id:"0"` / 空 tags/columns；简书：取 notebooks[0] |
| **E2** | `DeliverJob` 无已解析 taxonomy | 一旦在 deliver 内 `listCategories()`，adapter 开始懂「项目业务」 |
| **E3** | 与 taxonomy Plan 未接线 | 映射 UI/解析器不存在时，默认值与失败文案无统一策略 |

### F. 幂等与重试

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **F1** | DB `idempotency_key` 只防重复**建单** | `tenant:noteVersion:platform`；不防扩展侧重复 POST |
| **F2** | ~~complete 失败后 outbox 退避自动再认领~~ | **已收口（2026-08）**：BestEffort `complete`/`claim` 失败 → `permanent: true`，**禁止**自动重入队；仅发布中心手动「重试」会 `retryPublishJob` 再入队。自动连发易触发平台限流（如掘金「账户受到限制」）。 |
| **F3** | SW / 双击重复 deliver | 已有 `clientDeliveryKey = jobId:attempts:outboxId` + `withDeliveryGuard`（同进程）；SW 重启后仍靠人工勿狂点重试 |
| **F4** | 「重复 submit」测例合同不均 | cnblogs / publish-runtime 有 guard 测；各平台业务错误测强于幂等测 |

### G. Application / Formatter 分发

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **G1** | `prepareBestEffortPayload` 平台 if 链 | `extension.ts` 内 zhihu/csdn/juejin/jianshu/cnblogs 分支；新平台必改 application |
| **G2** | formatter 选择未完全 registry 化 | 部分走专用 `formatXAsync`，部分 `getFormatter(platform)` |
| **G3** | publisher 包多为 stub | 扩展路径是 SoT；易误导「还有一条 Node 发布链」 |

### H. 测试与质量不均

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **H1** | 平台测例成熟度严重不均 | cnblogs：index+deliver；csdn：偏 sign/index；zhihu/juejin：**几乎无**平台测 |
| **H2** | 「防假绿」写在 AGENTS / 博客园教训，未升成全平台测试规范 | 新平台容易只绿 happy path |
| **H3** | 缺 partial-success 合同测例 | 例：草稿已创建、publish 失败 → 必须带 draftUrl；各平台自行发挥 |
| **H4** | e2e 仅 cnblogs 有 claim/complete SoT 范式 | 其它平台无对等保护 |

### I. 错误文案与体验

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **I1** | 产品向 `format*WriteError` 未标准化 | 博客园最完整；其它平台英文/技术拼接混用 |
| **I2** | Auth 三问模型未推广 | cnblogs：login / writeReady / deliver + `need_blog` 等 code；其它平台多为二元登录 |
| **I3** | 侧栏「可用」与真实可写能力语义平台间不一致 | 用户无法从 UI 区分「能登录」vs「能草稿」vs「能直发」vs「需补分类」 |

### J. 文档 / 产品一致性

| ID | 问题 | 证据 / 影响 |
|----|------|-------------|
| **J1** | ROADMAP R2「知乎图床未做」类表述过时 | 与 C4 同源 |
| **J2** | 新增平台 checklist 未要求 Media/Transport/测约 | `AGENTS.md` 偏注册+权限+版本 |
| **J3** | 多份 Plan 边界未在文档头强制互链执行序 | 易并行开工导致掘金胖 adapter |

---

## 2. 问题根因（压缩）

```
薄契约（A）
  → Transport/Media/Taxonomy 无正式所有者（B/C/E）
  → 能力落在各 index.js 内联（胖 adapter）
  → application if 链 + 全局 deliveryMode（D/G）
  → 测例与文案随平台作者水平漂移（H/I）
  → 新平台 Plan（如掘金）默认复制现状腐化路径
```

修复重点是 **运行时合同 + 共享 runtime**，不是先把掘金写得和 CSDN 一样胖。

---

## 3. 目标架构（合同）

```
                    ┌─────────────────────────┐
                    │  PlatformAdapter (瘦)   │
                    │  id, auth, capabilities │
                    │  transportSpecId?       │
                    │  mediaProviderId?       │
                    │  checkAuth / deliver    │
                    └───────────┬─────────────┘
                                │
         ┌──────────────────────┼──────────────────────┐
         ▼                      ▼                      ▼
  TransportRuntime        MediaRuntime           Taxonomy (app)
  (declarative DNR)     (provider plugins)     resolve → job 字段
         │                      │                      │
         └──────────────────────┴──────────────────────┘
                                ▼
                         DeliverJob ( enriched )
                                ▼
                         adapter.deliver()
```

### 3.1 建议合同形状（P0 文档 + types，实现可渐进）

```ts
// 概念合同 — 首期可用 JSDoc 落在 types.js

type PlatformFeatures = {
  detect: boolean;
  draft: boolean;
  publish: boolean;
  mediaUpload: boolean;   // 是否有浏览器侧图床 provider
  taxonomy: boolean;      // 是否消费 job.taxonomy（不是「会 list」）
};

type TransportSpec = {
  id: string;
  rules: Array<{
    dnrId: number;
    urlFilter: string;
    origin: string;
    referer: string;
  }>;
};

type MediaProvider = {
  id: string;
  /** 在 create/publish 前重写正文；失败策略由合同约定 */
  materialize(input: {
    markdown?: string;
    html?: string;
  }): Promise<{ markdown?: string; html?: string; warnings?: string[] }>;
};

type DeliveryTaxonomy = {
  categoryId?: string;
  tagIds?: string[];
  columnIds?: string[];
  // 平台特定扩展用 bag，避免 adapter 反查项目
  extra?: Record<string, unknown>;
};

type DeliverJob = {
  jobId: string;
  outboxId: string;
  platform: string;
  title: string;
  contentHtml: string;
  contentMarkdown?: string;
  deliveryMode: "draft" | "publish";
  /** 建议：outboxId 或 jobId+attempt；用于测例与未来平台去重 */
  clientDeliveryKey: string;
  taxonomy?: DeliveryTaxonomy;
};
```

### 3.2 所有权

| 关注点 | 所有者 | Adapter 允许做的事 |
|--------|--------|-------------------|
| Transport | `platforms/shared/transport` + registry | 只声明 `transportSpecId` |
| Media | `platforms/media/<providerId>`（扩展内） | deliver 前调用 runtime；不内联 AWS/OBS 细节到业务分支 |
| Taxonomy 解析 | application / taxonomy Plan | adapter **只读** `job.taxonomy`；可另暴露 `list*` 供设置 UI，不进 deliver 热路径 |
| draft vs publish | features + claim 层裁剪 | deliver 内校验为最后防线，产品句统一 |
| 平台 API | adapter `deliver` / 纯函数 | auth、CSRF、create、publish、错误解析 |

### 3.3 推荐 deliver 顺序（合同）

```
1. validate payload（title / 所需 content 形态）
2. resolve deliveryMode vs features（不足则产品句失败， ideally claim 已裁剪）
3. ensureTransport(spec)
4. checkAuth（或信任近期探测；失败语义与侧栏一致）
5. media.materialize（在 create 之前）
6. 平台 CSRF / 签名
7. create draft
8. optional publish
9. 返回 DeliverResult（含 partial：draftUrl + published:false）
```

---

## 4. 分阶段实施

### C0 — 合同文档与类型补丁（先于功能）

**做：**

1. 本 Plan 定稿；`types.js` 扩展：`PlatformFeatures`（或演进 capabilities）、`DeliverJob.clientDeliveryKey`、可选 `taxonomy`、`transportSpecId` / `mediaProviderId`。
2. 新增 `docs/plans/platform-testing.md`（或本文件附录升级为独立短文）：防假绿、auth 失败、业务错误、partial success、重复 submit 意图。
3. `AGENTS.md` 检查清单增加：TransportSpec / MediaProvider / 测约 / 禁止胖图床。
4. 修订 [`juejin-besteffort-parity.md`](./juejin-besteffort-parity.md) 依赖：J1 前完成 C0；J2 用 TransportSpec；J3 用 MediaProvider；J4 不在 deliver 内 resolve taxonomy。
5. 修正 PRODUCT/ROADMAP 知乎图床表述（J1 文档债可顺手）。

**退出：** 合同可被引用；掘金 Plan 已改依赖序；无强制要求已有平台立刻搬迁。

### C1 — TransportRuntime（声明式）

**做：**

1. `shared/transport.js`（名可议）：`TransportSpec` 注册表 + `ensureTransportSpec(id)`。
2. 把 cnblogs 规则迁为第一条 spec；`cnblogs.ensureTransport` 变薄或改为 registry 读 spec。
3. `ensureAllTransports`：按 adapters 声明的 spec 安装；失败策略与 `need_reload` 对齐（至少可观测）。
4. 可选：测试锁「新平台若声明 api host 需 Origin，必须挂 spec」。

**退出：** 博客园行为不变；新增平台加 DNR **不必**再写专用 `ensureXxxHeaderRules` 长函数（复用 table）。

### C2 — Capability 真正驱动 claim/UI

**做：**

1. `deliverablePlatformIds`：要求 `features.draft || features.publish`（或 capabilities 含对应项）**且**存在 `deliver`。
2. claim：若全局 `bestEffortDelivery=publish` 但平台 `publish:false` → **降级 draft** 或跳过并产品句（二选一，实现时拍板；推荐降级 draft + complete 备注，避免硬抛惊吓）。
3. 侧栏：展示「草稿 / 直发」能力差（最小文案，不重做 UI）。

**退出：** cnblogs 在 publish 设置下不再依赖 deliver 内抛错作为主路径；有测例。

### C3 — MediaRuntime（抽离，不一次性搬完）

**做：**

1. 定义 `MediaProvider` 接口与 `platforms/media/registry.js`。
2. **迁移路径（渐进）：**  
   - 先抽知乎或 CSDN 其中一个为 provider（证明形状）  
   - 掘金 ImageX **只**作为新 provider 接入（禁止再写进 `juejin/index.js` 大文件）
3. 合同：默认失败策略 = soft（warn + 保留 URL）；平台可声明 `strict`。
4. 纯签名/CRC 可放 provider 旁文件；单测向量必带。

**退出：** 至少一个旧平台 + 掘金（若并行）走 provider；adapter deliver 中无大段 upload 实现。

### C4 — DeliverJob 充实与幂等意图

**做：**

1. claim 填入 `clientDeliveryKey = jobId:attempts:outboxId`（必填；SW 无 jobId 回退）。
2. deliver 测例：同 key 双调用时的**期望文档化**（短期：至少不静默双成功无断言；中期：平台支持则去重，不支持则第二次失败产品句）。
3. `taxonomy?` 字段预留；**解析器仍属 taxonomy Plan**。

**退出：** 类型与 claim 已传 key；至少一平台 deliver 测例覆盖「双 submit」行为（哪怕是「会创建两篇」的诚实锁定 + TODO）。

### C5 — Application 分发收敛

**做：**

1. `prepareBestEffortPayload` 改为 formatter registry / 每平台 `prepareClaimPayload` 映射表，消灭加平台必改长 if。
2. 明确 publisher stub 文档：BestEffort SoT = 扩展。

**退出：** 新平台主路径只加：formatter + adapter + registry 一行映射。

### C6 — 测试契约与平台回填

**做：**

1. 落地 `platform-testing.md` 为强制 checklist。
2. 知乎补齐最低 deliver mock（auth / draft / publish / 图床 soft-fail）。
3. CSDN 补 deliver 向测例（不止 sign）。
4. 错误文案：共享「业务错误优先、禁堆栈主文案」助手（可选）。

**退出：** 可投递平台均达「最低测约」；cnblogs 仍为标杆而非唯一。

---

## 5. 与其它 Plan 的执行序

```
C0 合同
 ├─► C1 Transport ──► 掘金 J2（挂 spec，不自造 ensure 哲学）
 ├─► C2 Capability
 ├─► C3 Media ──────► 掘金 J3（只加 juejin-imagex provider）
 ├─► C4 Job/幂等
 ├─► C5 application 分发
 └─► C6 测约回填
         │
掘金 J1（纯函数+mock）可与 C0 后并行，但不得在 J1 引入胖 ImageX
taxonomy Plan 消费 C0 的 job.taxonomy 形状；resolver 不进 adapter.deliver
```

**里程碑话术建议：**

| 宣布 | 依赖 |
|------|------|
| Platform Contract Ready | C0 |
| Transport Runtime Ready | C1 |
| 掘金 Draft Ready | C0 + 掘金 J1/J2（**不**等 ImageX） |
| Media Runtime Ready | C3 至少一个 provider 迁移 + 接口稳定 |
| 掘金 Media Ready | C3 + 掘金 J3 |

---

## 6. 验收（本 Plan）

- [x] 问题清单 §1 中 **A/B/C/D** 类 P0 项有对应阶段关闭或明确推迟记录（见 §7 / §9）
- [x] 新平台 checklist（AGENTS）含 Transport / Media / 测约
- [x] 掘金 Plan 已改为依赖本合同，目标目录不再默认 `juejin/imagex.js`  internally 膨胀
- [x] cnblogs 行为无回归（现有测例全绿）
- [x] 至少 1 个图床从 adapter 迁出或新图床以 provider 形式落地（zhihu-images + csdn-obs）
- [x] claim 在「全局 publish × 仅草稿平台」下行为可测且**产品可解释**（§9 A2：deliveryNote + complete 提示：）

---

## 7. 风险与未清项

| ID | 项 | 说明 |
|----|----|------|
| U1 | publish 降级 vs 跳过 | **已选降级**；产品可解释见 §9 A2 |
| U2 | 幂等能否靠平台 API | 多数平台无 idempotency key；SW `delivery-guard` 仅进程内（§9 S3） |
| U3 | Media 放 `packages/` vs 扩展内 | 浏览器 Cookie/DNR 约束 → **首期扩展内**；packages 仅纯函数 |
| U4 | 旧平台搬迁优先级 | 知乎/CSDN 已迁 media；其余有触碰再搬 |
| U5 | Auth 三问是否全平台化 | 成本高；仅对「开通博客」类平台强制 |

---

## 9. 多模型评审 backlog（2026-08-07 · 相对 0.7.18 未提交 diff）

评审模型：composer-2.5 / grok-4.5 / glm-5.2 / kimi-k2.7 / inherit。  
总判：**方向合理，无 critical；不宜宣称 C0–C6 完全收口。**

### 9.1 Act on（共识 · 本迭代必做）

| ID | 状态 | 议题 | 动作 |
|----|------|------|------|
| **A1** | ✅ 0.7.19 | capabilities 双表无对账 | `best-effort-platform-features.json` + registry/application 对账测 |
| **A2** | ✅ 0.7.19 | 降级不可见 | claim `deliveryNote`；complete `提示：`；PublishPage 成功态 muted；SW `effectiveMode` |
| **A3** | ✅ 0.7.19 | `publishJob`+guard 无集成测 | `publish-runtime.js` + 单测 |
| **A4** | ✅ 0.7.19 | Media `warnings` 丢弃 | `DeliverResult.warnings` → complete note |
| **A5** | ✅ 0.7.19 | `mediaProviderId` 未驱动 deliver | deliver 读 `this.mediaProviderId`；缺失 warn |
| **A6** | ✅ 0.7.19 | claim `draft→publish` 静默升级 | 已删除；不支持草稿 → error |

### 9.2 单模型补充 — 重梳 disposition（0.7.19 对照后）

评审时标的 P1 偏乐观。按**当前实现**重排如下。

#### 关闭 / 降级

| ID | disposition | 说明 |
|----|-------------|------|
| **S4** | **✅ 已关闭（A5）** | provider 缺失已 `console.warn` + `warnings` → complete `提示：` |
| **S6** | **Noted / P3** | 外链图 fetch 为图床本职；`credentials:omit` + host_permissions；非本 diff 引入。真加固（超时/大小/禁内网）另开，不挡主线 |
| **S9** | ✅ 随 S7 | `transport.test.js` 已直测（含并发合流）；`header-rules` 已删 |

#### 值得做（运行时收尾）

| ID | disposition | 怎么调整 | 建议序 |
|----|-------------|---------|--------|
| **S3** | ✅ 0.7.20 / 修订 0.7.30 | `clientDeliveryKey = jobId:attempts:outboxId`；retry **不清零** attempts；不做 TTL | **R1** |
| **S2** | ✅ 0.7.20 | `ensureTransportSpec` in-flight 合并 + `transport.test.js` | **R2** |
| **S7** | ✅ 0.7.20 | 删 `header-rules`；删 `ensureTransport` 钩子；启动 ensure 单次 | **R2** |
| **S8** | ✅ 0.7.20 | popup「可用 · 仅草稿」 | **R3** |
| **S1** | ✅ 随 S7 | 死钩子已删；checkAuth 仍直接 `ensureTransportSpec`（写门禁需要） | 随 **S7** |

#### 历史债（迁出运行时 Plan）

| ID | disposition | 怎么弄 |
|----|-------------|--------|
| **S5** | **迁 taxonomy Plan · 简书桥接分两步** | 见下方 **§9.4**（勿在 runtime 里假装做完映射 UI） |

**建议落地序：** `S3(key) → S2+S7 → S8`；S5 走 taxonomy；S6/S9 不排期除非顺手。

### 9.3 已澄清（dismiss）

- `ensureAllTransports` 在有 `transportSpecId` 时**不会**再调 `ensureTransport`（无双装 DNR）。
- 未发现破坏博客园写门禁的 critical 缺陷。
- 「Transport 全进 publishJob」不可取（S1 收窄后）。

### 9.4 S5 简书 notebook 历史债 — 怎么弄

**事实（与 taxonomy Plan §2 一致）：**

- 简书是仓内**唯一**在 deliver 时「真选落点」的平台，但策略是 `GET /author/notebooks` → **`notebooks[0].id`**（社区同款）。
- 列表 API **已有且稳定**；缺的是「项目 → notebook_id」映射与 claim 填入。
- `DeliverJob.taxonomy` / `ExtensionClaimTaxonomy` 字段**已预留**，claim **从不赋值**；adapter 也未读。

**不要做的事：**

- 在运行时 Plan 里做完整映射 UI / DB 表（那是 taxonomy **T\***）。
- 在 adapter 内「按项目名猜文集」或发明创建文集 API。

**推荐两步桥接：**

| 步 | 归属 | 做什么 | 退出 |
|----|------|--------|------|
| **S5a · 消费契约（小）** | ✅ 0.7.20 | `resolveJianshuNotebookId` + deliver 消费 taxonomy；默认首个 + warnings；`jianshu/deliver.test.js` | adapter 可测消费契约 |
| **S5b · 解析 + 绑定（正道）** | ✅ T1 竖切（2026-08-08） | `project_platform_targets` + claim 填 taxonomy + HTTP CRUD + 项目设置粘贴 ID；**未做**扩展拉 `/author/notebooks` 下拉 | 项目 A → 文集 A（claim 测例） |

**与掘金关系：** 掘金 J4「只消费已解析 taxonomy」与 S5a 同构；S5a 是**第一个真实消费者**，可验证合同，再开掘金分类/专栏。

**产品诚实：** 在 S5b 完成前，简书投递文案/提示应承认「默认第一个文集」，禁止假绿「已按项目归栏」。

---

## 8. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-07 | 首版：内部问题清单 A–J + C0–C6 运行时合同优化；与掘金/taxonomy Plan 划界 |
| 2026-08-07 | **落地首批：** C0–C5；扩展 **0.7.17** |
| 2026-08-07 | **收尾：** `media/csdn-obs`；知乎/CSDN `deliver.test.js`；SW `delivery-guard`；扩展 **0.7.18** |
| 2026-08-07 | **§9** 多模型评审 backlog（Act on A1–A6 + 单模型 S1–S9） |
| 2026-08-07 | **§9 Act on 落地：** FEATURES JSON 对账；降级 note/complete 提示；`publish-runtime`+测；mediaProviderId+warnings；禁 draft→publish 升级；扩展 **0.7.19** |
| 2026-08-08 | **§9.2 重梳：** S4 关闭；S1 收窄；S3 只做 key；S5→§9.4 两步桥接 taxonomy；落地序 S3→S2+S7→S8 |
| 2026-08-08 | **§9.2/9.4 落地：** S3 key、S2/S7 transport、S8 仅草稿、S5a 简书 taxonomy；扩展 **0.7.20** |
| 2026-08-08 | **S5b/T1 竖切 + 掘金 J1/J2：** 映射表/claim/API/项目设置；掘金 TransportSpec；扩展 **0.7.21** |
