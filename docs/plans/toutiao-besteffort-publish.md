> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# Plan：头条号 BestEffort 草稿 + 直发

状态：**落地于扩展 0.7.40**（以 `manifest` / 源码为准）。

## 合同（证据）

| 步骤 | 证据 | 请求 | 成功信号 |
|------|------|------|----------|
| 草稿 | Wechatsync `docs/toturial.md` + live autosave | `POST /mp/agw/article/publish?source=mp&type=article…` **`save=0`** | `pgc_id` + 「保存成功」 |
| 直发 | live mp 抓包 2026-08-08 | **同一 URL**，已有 `pgc_id`，**`save=1`** + `entrance=main` | 「提交成功」 |

禁止自造第二套「feed publish」endpoint。

## 实现要点

- 扩展：`postToutiaoArticleDraft` →（publish 模式）`postToutiaoArticlePublish`
- FEATURES / capabilities：`draft`+`publish`
- 封面：v1 跟随抓包 `draft_form_data.coverType=1` + 空 `pgc_feed_covers`（无 MediaProvider）
- `_signature`：页面偶发带上；扩展不生成 → 挑战页产品向失败，**禁止**假 `published:true`

## 验收

- [ ] 设置 BestEffort=草稿 → 内容库发送 → 头条编辑器可见
- [ ] BestEffort=直发 → 内容管理出现作品（审核中也可）
- [ ] 桥版本 = 当前 `manifest` VERSION
- [ ] `pnpm --filter @linggo/extension test` 绿
