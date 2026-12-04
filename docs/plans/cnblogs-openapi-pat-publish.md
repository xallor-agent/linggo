> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：博客园 OpenAPI PAT 直发（扩展持证）

状态：**已实现（落地 0.7.25；当前桥见 manifest VERSION，≥0.7.30）**  
日期：2026-08-08  
相关：调研（Wechatsync Cookie 仅草稿；官方直发 = PAT OpenAPI）· [`apps/extension/AGENTS.md`](../../apps/extension/AGENTS.md)

> **边界：** Token **只存扩展**（`chrome.storage.local`），Linggo Web/API/DB **不存、不传** PAT。平台只消费 claim/complete 与侧栏 UI 状态。

---

## 1. 目标

| 项 | 目标 |
|----|------|
| UX | 仅草稿 / 直发已配置 / **令牌失效** 三行态；配置·重新配置 CTA |
| 能力 | Application FEATURES = 平台能力；扩展 runtime = 凭证态；二者分离 |
| 投递 | `resolveCnblogsDelivery` 选 cookie vs openapi；**invalid 不静默降级** |
| 验证 | 禁保存探活稿；真实 publish 401/403 → `invalid` |

**非目标：** MetaWeblog 双轨、平台存令牌、Cookie `isDraft:false`、跨平台 delivery-resolver 大框架。

---

## 2. 合同分层（capability ≠ credential）

| 层 | 含义 | 博客园 |
|----|------|--------|
| Application FEATURES | **平台能力**（claim 能否发 `publish`） | `publish: true`（注释：Capability only；runtime credential in extension） |
| Adapter `capabilities` | 静态声明可投递模式 | 含 `"publish"` |
| `publishCredentialStatus` | **凭证可用性**（扩展本地） | `none \| present \| invalid` |
| `resolveCnblogsDelivery` | 本次投递路径 | 见 §2.3 |

**不要**用单一 `features.publish === false` 同时表示「平台不能发」和「令牌坏了」——否则 UI 只能猜。

---

## 2.1 PAT 三态

```
none ──保存非空 PAT──► present
                         │
               真实 publish OpenAPI
                ┌────────┴────────┐
                ▼                 ▼
            （保持 present）     invalid
                                  │
                           重新配置 → present
```

| 状态 | 含义 |
|------|------|
| `none` | 未配置 |
| `present` | 已保存且未证伪（含从未验证） |
| `invalid` | 真实 publish 得 401/403 |

成功 publish：**保持 `present`**（不单独存 `valid`）。  
**禁止**保存时探活稿。

存储：`cnblogs.openApiPat` + `cnblogs.openApiPatStatus`（`none|present|invalid`）。

---

## 2.2 侧栏 UX（Cookie `checkAuth` ok 时）

仓内现状：`popup.js` 用 `features.publish` **且** `!caps.includes("publish")` 判「仅草稿」。一旦 `capabilities` 加入 `publish`，旧逻辑会**永远不显示仅草稿**——实现时必须改成看 **credential status**（或等价 meta），不能只靠 caps。

| credential | 状态文案 | CTA |
|------------|----------|-----|
| `none` | `可用 · {昵称} · 仅草稿` + ? | **配置令牌** |
| `present` | `可用 · {昵称}`（无仅草稿；与知乎/CSDN 全能力行一致） | — |
| `invalid` | **`可用 · 令牌失效`**（warn） | **重新配置** |

说明：

- **present 不强制**改成「直发已配置」——去掉「仅草稿」已与现有「可用=登录且可写」语言一致；额外后缀可选，非必须。  
- **invalid 必须独立文案**，不能退回「仅草稿」（语义不同：没配 vs 配过已坏）。  
- Cookie 未登录 → 仍「需登录」；**令牌失效不盖过 need_login**。  
- 实现：`UiPlatformMeta` / `UiPlatformState` 带 `publishCredentialStatus`（或 `patKind`）；popup 按该字段渲染。SW 映射，popup 不读 PAT 明文。

问号：`博客园登录态目前只写入草稿箱。要直发请配置个人访问令牌（Open API）。`

---

## 2.3 `resolveCnblogsDelivery`（invalid 阻断，不静默降级）

**产品差异（评审采纳）：**

| patStatus | 用户要 publish | 行为 |
|-----------|----------------|------|
| `none` | 是 | **降级** cookie 草稿 + `deliveryNote`（用户从未配直发，预期接近仅草稿） |
| `present` | 是 | OpenAPI 直发；401/403 → `invalid` + **fail** job |
| `invalid` | 是 | **阻断 fail**（`credential_invalid`），**不**自动改草稿——避免「点了发布却变草稿」假发布 |

```js
resolveCnblogsDelivery({ requestedMode, patStatus })
// draft + any → { mode:'draft', transport:'cookie', degraded:false }
// publish + none → { mode:'draft', transport:'cookie', degraded:true, reason:'missing_pat' }
// publish + present → { mode:'publish', transport:'openapi' }
// publish + invalid → { error:'credential_invalid', reason:'pat_invalid' }  // 不 degrade
```

接线：在 `resolveDeliveryMode(features)` **之前或取代**对 cnblogs 的自动 publish→draft（否则 `features.publish=false` 会把 invalid 静默降级——正是要避免的）。  
`runPublishJob`：若 `error` → throw 产品句；若 degraded → `deliveryNote`；再按 `transport` 调 openapi / cookie。

`index.js` 保持瘦；**不做**跨平台大框架。

---

## 2.4 Cookie × PAT × mode 测例矩阵（必测）

两个认证域：**Cookie=身份/写门禁**；**PAT=直发凭证**。

| Cookie | PAT | requested | 期望 |
|--------|-----|-----------|------|
| 未登录 | none | * | need_login；不投递 |
| 未登录 | present | * | need_login（PAT 不替代登录） |
| ok | none | draft | cookie draft |
| ok | none | publish | degrade → cookie draft + note |
| ok | present | draft | cookie draft |
| ok | present | publish | OpenAPI；成功保持 present |
| ok | present | publish | OpenAPI 401/403 → invalid + job fail |
| ok | invalid | draft | cookie draft |
| ok | invalid | publish | **fail credential_invalid**（不降级） |

---

## 3. 分阶段

### C0 — 合同与存储 + status 可查

1. storage + 读写纯函数；禁 PAT 进 complete/console。  
2. Application FEATURES `cnblogs.publish: true` + **注释 Capability only** + 对账/claim 测例。  
3. `capabilities` 加 `"publish"`。  
4. Messaging：`get-cnblogs-pat-status` → `{ status }`（C0 即可 mock UI）。  
5. types：`publishCredentialStatus` 挂 meta/state。

### C1 — OpenAPI 客户端

`openapi.js`：官方 posts；401/403 产品句；无保存探活。

### C2 — resolver + deliver

`resolveCnblogsDelivery` + §2.4 矩阵；cookie/openapi；invalid 阻断；成功保持 present。

### C3 — 侧栏 UX

按 §2.2 渲染三态；配置/重新配置 → tokens 页 + 填入框；保存 → `present`。  
（C0 status 就绪后可并行 UI，减少返工。）

### C4 — 文档 / VERSION（建议 0.7.25）

PRODUCT / ROADMAP / REFERENCES / AGENTS。

---

## 4. 文案

- CTA：`配置令牌` / `重新配置`  
- 失效行：`可用 · 令牌失效`  
- complete 401：`令牌无效，请在扩展侧栏重新配置个人访问令牌`  
- complete 403：`令牌权限不足，请确认已勾选发表权限后重新配置`  
- invalid 阻断（publish）：同上，**不要**写成「已改为草稿」  
- missing_pat 降级：现有降级句 + 可选「侧栏可配置令牌以直发」

---

## 5. 验收

- [x] 保存不产生测试文（`saveCnblogsPat` 只写 storage）  
- [x] none / present / invalid 侧栏文案与 CTA（popup + auth-ui）  
- [x] invalid + publish → fail，**不是**静默草稿  
- [x] none + publish → 降级草稿 + 提示  
- [x] Cookie×PAT 矩阵测例（`delivery.test.js` + `deliver.test.js`）  
- [x] Linggo 无 PAT；桥版本落地 **0.7.25**（后续 hygiene 递增，以 manifest 为准）  

---

## 6. 评审结论（相对外部意见）

| 意见 | 采纳？ | 说明 |
|------|--------|------|
| 三态 present | ✅ | 已采用 |
| 拆 credential 字段 | ✅ | 必须；挂 meta/state，避免只靠 `publish` bool |
| invalid 不自动降级 | ✅ | **采纳**——与 none 降级语义不同，防假发布 |
| FEATURES 注释 | ✅ | 低成本防误解 |
| Cookie×PAT 矩阵 | ✅ | 必测 |
| present 文案改「直发已配置」 | ⚠️ 可选 | 去掉「仅草稿」已够；非架构必须 |
| C3 提前 | ⚠️ 软 | C0 先打通 status query 即可 |

---

## 7. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-08 | 首版 → 禁探活 / resolver / 三态 / 令牌失效 UX |
| 2026-08-08 | **评审收敛：** credential 与 capability 分离；**invalid publish 阻断**；Cookie×PAT 矩阵；FEATURES 注释；present 文案保持「可用」 |
| 2026-08-08 | **落地 C0–C4**：pat/delivery/openapi、claim FEATURES.publish、侧栏配置令牌、VERSION 0.7.25 |
| 2026-08-08 | Hygiene：`checkSession` / 幂等键含 outbox / 去掉 credentialAction* 与 claim `degradedFromPublish` 双轨（桥 ≥0.7.30） |
