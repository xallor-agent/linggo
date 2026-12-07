> 历史设计记录：v1.0.0 已移除网页编辑平台。本文中的 Web/UI 操作步骤已被本地 Agent HTTP/CLI 工作流取代；当前产品入口见 [AGENT_SURFACE](../AGENT_SURFACE.md)。平台协议研究记录保留。

# 小红书 BestEffort — live 抓包备忘（写长文）

状态：**research / partial**（2026-08-08）。扩展仍 **detect-only**；未宣称对齐 Wechatsync 私有适配器。

## 本次抓到的发布链（写长文 → 正式发布）

不是「HTML 进草稿箱」，而是 **长文编辑 → 渲成图 → 按普通图文笔记发布**：

1. `POST edith…/web_api/sns/v6/creator/long_text/edit/summary/generate` — 摘要（入参含 ProseMirror `doc` JSON）
2. `POST …/long_text/template/rec` + `…/template/preview` — 模板
3. `POST …/long_text/article/images` — 生成长文页图 URL
4. `GET creator…/api/media/v1/upload/creator/permit?biz_name=spectrum&scene=image…` — 上传许可 + `fileIds`
5. `PUT ros-upload-*.xhscdn.com/spectrum/<fileId>` — 实际上传
6. **`POST edith…/web_api/sns/v2/note`** — 最终发布  
   - `common.type`: `"normal"`  
   - `common.note_id`: `""`（新建）  
   - `common.title` / `common.desc`（纯文本描述，非 HTML）  
   - `image_info.images[]`: `{ file_id, width, height, … }`  
   - `video_info`: `null`  
   - 成功：`data.id` + `share_link`（discovery/item/…）

## 草稿

本轮操作路径**未出现**可复现的独立「存草稿」写接口（仅有 `long_text/edit/config` 等读/辅助）。草稿能力需另抓「存草稿」按钮或改走「上传图文」路径再取证。

## 阻塞（相对 Linggo thin transport）

| 项 | 说明 |
|----|------|
| 正文形态 | 长文编辑器是 ProseMirror JSON，不是 Linggo claim 的 HTML/MD |
| 发布形态 | 长文最终是 **spectrum 图片笔记**，需图床许可 + PUT |
| 反爬 | `as.xiaohongshu.com/api/sec/v1/scripting`；签名头未在抓包钩子中稳定暴露 |
| 草稿 | 未取证 |

## 下一步（需产品拍板）

- **A**：再抓「上传图文」短笔记（可能更接近 `v2/note` + 用户图，少 long_text 渲图）
- **B**：再抓一次显式「存草稿」
- **C**：评估 MAIN-world / 安全脚本复刻成本；未解决签名前 **禁止** 接线假绿 deliver

2026-12-07 更新：当前主站检测与 Creator 会话不等价。新的源码对照、选择依据与未完成验收见 [社区调研](xiaohongshu-community-research.md)。历史发布抓包不能代替当前扩展的真实投递验证。
