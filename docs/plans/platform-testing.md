> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# BestEffort 平台测试契约

状态：生效（随 [`platform-adapter-runtime.md`](./platform-adapter-runtime.md) C0）  
适用范围：`apps/extension/platforms/*` 可投递适配器 + application claim/complete e2e

## 必须覆盖（最低）

每个可投递平台至少具备：

| 场景 | 要求 |
|------|------|
| Auth 失败 | mock 未登录 → 明确错误；禁止空 catch 变成功 |
| 业务错误 | 平台 `errors` / `err_msg` 优先于 HTTP 堆栈主文案 |
| Happy path draft | mock 成功 → `externalId` + `draftUrl`；`published:false` |
| Publish（若 capabilities 含 publish） | 成功或 partial（草稿已建、publish 失败带 draftUrl） |
| Publish 不可用 | claim/SW 降级为 draft，或产品句失败；禁止静默当已直发 |
| 防假绿 | 禁止 `hits >= 0`、禁止只 assert「函数存在」冒充投递成功 |
| complete 失败 | application e2e：`ok:false` → outbox **`permanent`**（有 `processed_at`），禁止自动再认领 |

## 强烈建议

| 场景 | 要求 |
|------|------|
| Partial success | create ok + publish fail → 文案含草稿链接 |
| Transport | 声明了 `transportSpecId` 则 mock DNR 安装/缺失 |
| Media soft-fail | 图床失败保留原 URL（若合同为 soft）且不假报 published |
| 重复 submit | **Adapter 裸调**同 key 可建两篇（测例锁定）；**SW** 经 `withDeliveryGuard(clientDeliveryKey)` 同进程去重（成功缓存、失败可重试；SW 重启失效） |
| Live fixture | 业务错误文案用真实响应片段，不自造门禁 |

## 禁止

- 把 ImageX/AWS/OBS/DNR 技术细节写进用户主文案
- 只绿 happy path
- 在测例里 mock 掉社区真实错误形状后声称「开通检测已覆盖」

## 标杆

- 结构/文案/deliver mock：`platforms/cnblogs/*`
- claim/complete SoT：`packages/application/src/cnblogs-extension-e2e.test.ts`

## 当前页导入

构建后运行 `node scripts/verify-manual-import.cjs`，使用隔离 Chromium、模拟网络和知乎编辑器模型。覆盖知乎改址、图片授权复用、Mermaid PNG 和语法错误，以及 CSDN Markdown 源码、CKEditor 回读、正文冲突和 SVG。富文本回读覆盖段间空白、换行表示变化和丢图；真实账号需单独验收。
