> 2026-12-07 退役说明：简书已从 1.5.0 全面移除。下文提及的简书代码路径、文集映射、计划与历史能力均已失效，不得据此恢复支持。

> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：抽公共壳 · 修合同漂移 · 砍重复接线

状态：**已落地（扩展 0.7.23）**  
日期：2026-08-08  
相关：[platform-adapter-runtime.md](./platform-adapter-runtime.md) · [platform-testing.md](./platform-testing.md) · [project-platform-taxonomy.md](./project-platform-taxonomy.md) · 扩展 `apps/extension/AGENTS.md`

> **定位：** 运维面 / 合同面小刀，**不**加新平台能力、**不**改上传协议、**不**做 Adapter 大基类。  
> 承接图床 `rewrite`/`apply` 与博客园拆分之后的下一刀：接线重复、软提示双计、能力旗标不诚实、降级文案双份。

---

## 1. 目标

| 维度 | 目标 |
|------|------|
| 公共壳 | deliver 前奏（auth 已过 → media → warnings 打包）一处实现 |
| 合同 | `features.taxonomy` / claim 填 taxonomy 与 adapter 消费一致；禁止「读了却声明不会读」 |
| 接线 | complete 软提示只拼一次；降级文案双端可对账 |
| 诚实 | 测例锁行为；禁止假绿「已归栏 / 已提示一次」 |

**非目标：**

- 全平台中英文错误文案统一（按触达平台渐进，另开）
- 掘金 ImageX / 博客园图床 / taxonomy T2 映射 UI
- 再拆 `cnblogs/auth.js` 大文件（下次动博客园时顺手）
- `MediaProviderBase` 继承树

---

## 2. 问题清单（已核对代码）

| ID | 问题 | 证据 | 风险 |
|----|------|------|------|
| **H1** | complete 软提示双重拼接 | SW [`background.js`](../../apps/extension/background.js)：`note` 已含 `result.warnings`，又传 `warnings: result.warnings`；[`completeExtensionJob`](../../packages/application/src/extension.ts) 再 `note + warnings` → UI 可能重复图床提示 | 产品文案假重复 |
| **H2** | deliver 前奏样板重复 | 知乎/CSDN/掘金各自：`applyMediaProvider` → 回填 md/html → `warnings: length ? … : undefined` | 接线漂移、漏 warnings |
| **H3** | taxonomy 合同不诚实 | [`capabilities.js`](../../apps/extension/platforms/shared/capabilities.js) 默认 `taxonomy: false`；仅简书 `features.taxonomy: true`；掘金 deliver **已读** `job.taxonomy` 但旗标仍 false；claim [`resolveClaimTaxonomy`](../../packages/application/src/extension.ts) **仅 jianshu** | 侧栏/能力表撒谎；T2 易踩坑 |
| **H4** | 降级文案双份 | application `best-effort-capabilities.ts` 与 extension `capabilities.js` 各有 `degradedPublishToDraftMessage`，无对账测例 | 文案静默分叉 |
| **H5** | 掘金 index 仍偏胖（可选） | CSRF/brief/err/create+publish 仍在 [`juejin/index.js`](../../apps/extension/platforms/juejin/index.js) | 可维护性；非阻塞 H1–H4 |

---

## 3. 目标接线（改完后）

```
claim:
  resolveClaimTaxonomy → 仅对 features.taxonomy===true 的平台填 taxonomy
  （今日：jianshu；掘金声明 taxonomy 后仍可不填，直到 T2）

deliver (zhihu/csdn/juejin):
  checkAuth / transport（平台自有）
  → prepareDeliverMedia(adapter, { markdown?, html? })  // 公共壳
  → 平台写接口
  → return { …, warnings }

complete (SW → API):
  note = claim.deliveryNote + SW.deliveryNote   // 不含 warnings
  warnings = result.warnings                    // 只走 warnings 通道
  completeExtensionJob: tip = note ∪ warnings（各段去重后拼一次）
```

---

## 4. 分阶段实施

### H1 — complete 软提示单通道（先修正确性） ✅

**做：**

1. [`background.js`](../../apps/extension/background.js)：`noteParts` **只**含 `job.deliveryNote` + `deliveryNote`（降级提示），**不要**展开 `result.warnings`。
2. `completeJob` 继续传 `warnings: result.warnings`（或等价）。
3. [`completeExtensionJob`](../../packages/application/src/extension.ts)：`buildCompleteSoftTip` 对 `note` / `warnings` **按段去重**，前缀仍用 `COMPLETE_TIP_PREFIX`。
4. 测例：[`complete-soft-tip.test.ts`](../../packages/application/src/complete-soft-tip.test.ts)。

**退出：** 带图软失败的 complete 文案不再重复同一句。

### H2 — deliver 媒体前奏公共壳 ✅

**做：**

1. [`platforms/shared/deliver-prepare.js`](../../apps/extension/platforms/shared/deliver-prepare.js)：`prepareDeliverMedia` + `packDeliverWarnings`。
2. 知乎 / CSDN / 掘金 `deliver` 改为调用该壳；源码锁禁止再手写 `applyMediaProvider(this.mediaProviderId`。
3. 测例：`deliver-prepare.test.js`。

**退出：** 三平台 deliver 媒体接线只剩一行壳调用；扩展测例全绿。

### H3 — taxonomy 旗标与 claim 对齐（诚实，不做映射 UI） ✅

**做：**

1. 掘金 adapter：`features: { taxonomy: true }`。
2. 文档：`types.js` / `AGENTS.md` — `features.taxonomy` =「deliver **会读** `job.taxonomy`」。
3. claim：`resolveClaimTaxonomy` 保持 **jianshu-only**；掘金无映射时 omit taxonomy。
4. 简书警告：项目设置可粘贴文集 ID（去掉「待接线」）。
5. registry 测例断言 jianshu/juejin taxonomy true。

**退出：** 能力旗标与代码一致。

### H4 — 降级文案对账 ✅

双端保留实现；application + extension 测例锁同一模板字符串。

### H5 — 掘金文件拆分 ✅

| 文件 | 内容 |
|------|------|
| `juejin/constants.js` | 产品句、API host |
| `juejin/errors.js` | `parseJuejinApiError` / `formatJuejinWriteError` |
| `juejin/write.js` | CSRF、brief、create/publish |
| `juejin/index.js` | 瘦 adapter + barrel |

---

## 5. 落地序（已执行）

```
H1 → H2 → H3 → H4 → H5
扩展版本 0.7.22 → 0.7.23
```

---

## 6. 验收清单

- [x] 带 media warnings 的 complete：同一提示只出现一次
- [x] 知乎/CSDN/掘金源码锁：deliver 使用 `prepareDeliverMedia`
- [x] `getPlatformFeatures(juejin).taxonomy === true`；claim 无映射时掘金无 taxonomy 字段
- [x] 降级文案双端对账测例
- [x] 扩展 + application 相关测例全绿
- [x] 本 Plan 状态更新；ROADMAP R2c 挂链

---

## 7. 修订记录

| 日期 | 变更 |
|------|------|
| 2026-08-08 | 首版：H1–H5 |
| 2026-08-08 | 落地：扩展 0.7.23；H1–H5 完成 |
