# ROADMAP

Plan（架构蓝图）描述 **Target**。本文件记录 **Status**。  
产品定位：可商用内容平台（在线编辑 · AI · 审核 · 节流发 · 统计）— 见 [VISION.md](./VISION.md)、[PRODUCT.md](./PRODUCT.md)。

> **语义约定（重要）**  
> - `stub` / `simulated` / dry-run = **脚手架**，不是平台草稿。  
> - `drafted` = **已进入平台草稿箱** 的真结果。  
> - `published` = 已公开（默认需二次确认，非当前默认终点）。

## Skeleton（脚手架 — 已交付，≠ 真发）

| ID | Status | 实际含义 |
|----|--------|----------|
| M0 stub E2E | done | 假平台写 `outbox/` |
| M1 LocalMd + wechat **dry-run** + review UI | done | **未**进公众号草稿箱 |
| M2 formatter + zhihu **本地 scaffold** | done | **未**创建知乎草稿 |
| M2.5 self-hosted docs / compose | done | 部署文档 |
| M3 tenancy skeleton | **deferred** | 源码在 `deferred/tenancy`，未进 workspace、未接线 |

## P0 架构纠偏（已交付）

| ID | Status | Exit |
|----|--------|------|
| H1–H14 | **done** | 双状态机、Queue、薄 Worker、素材 P1、加固等 |
| H8 Runner API path | later | Cloud 下 Runner 零 DB |

## 创作与控制面里程碑

| ID | Status | Exit Criteria |
|----|--------|----------------|
| **E1** 站内 AI 改稿接真模型 | **pending** | 工作台 AI 经可配置模型写回正文（Application 路径）；可关；密钥不进前端 |
| **S1** 节流调度 | **pending** | Job 支持 `ready_at`；至少一种日配额策略；规则落 DB |
| **A1** 统计仪表 | **pending** | 只读聚合 API + 发布中心展示 |
| **C1** Linggo MCP | **pending** | Agent 经 MCP 调库/阶段/入队/统计（与站内 AI 并行） |

## 落点映射（项目 → 平台专栏/分类/文集）

| ID | Status | 说明 |
|----|--------|------|
| **T\*** 项目↔平台 taxonomy | **in progress** | T1 简书 + T2 掘金粘贴竖切已落地；T3+ / 专栏列表下拉见 [`plans/project-platform-taxonomy.md`](./plans/project-platform-taxonomy.md) |

## 真发里程碑（投递执行层）

| ID | Status | Exit Criteria |
|----|--------|----------------|
| **R1** 微信公众号 **真实**草稿 | **pending** | 真 `draft/add` + 素材；`PublishJob=drafted` |
| **R2** BestEffort **真实**草稿 | **in progress** | 知乎扩展路径 `drafted`；图床未做 |
| **R2a** 平台运行时合同 | **done (0.7.20)** | Act on + S3/S2/S7/S8/S5a；S5b→taxonomy；见 [`plans/platform-adapter-runtime.md`](./plans/platform-adapter-runtime.md) §9 |
| **R2b** 掘金 BestEffort 对齐 | **done (0.7.24)** | J1–J5：结构/Transport/ImageX/分类列表钩子/e2e+文档；人工浏览器清单见掘金 Plan（待本地勾选） |
| **R2d** 博客园 OpenAPI PAT 直发 | **done (0.7.25+)** | Capability≠凭证；三态 PAT；resolver；invalid 不静默降级；见 [`plans/cnblogs-openapi-pat-publish.md`](./plans/cnblogs-openapi-pat-publish.md) |
| **T2** 掘金 taxonomy | **done (竖切)** | claim 填 category/column；项目设置粘贴 ID；专栏列表 API（U5）仍 open |
| **R2c** 公共壳 / 合同卫生 | **done (0.7.23)** | H1–H5：complete 软提示单通道、`prepareDeliverMedia`、taxonomy 诚实旗标、降级文案对账、掘金拆分；见 [`plans/platform-shell-contract-hygiene.md`](./plans/platform-shell-contract-hygiene.md) |
| R3 更多平台 | pending | 每平台真实草稿 Exit + 责任声明 |
| M3a/b 多租户/计费 | later | 排在 R1 / E1 主路径可用之后 |

**建议落地序：** E1（商用创作闭环）与 R1 / S1 可并行；C1 不阻塞站内 AI。

## Verify

```bash
pnpm e2e:stub
pnpm e2e:official
pnpm --filter @linggo/domain test
pnpm --filter @linggo/formatter test
```
