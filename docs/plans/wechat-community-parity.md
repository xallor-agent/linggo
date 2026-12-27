# 公众号文章接口：社区对照与覆盖

核对日期：2026-12-07。当前本地实现版本 1.4.0。范围是文章的准备、草稿管理、发布管理与手机预览；不包含菜单、客服、用户管理、文章数据分析、评论运营和商品卡片。

## 参考与选择

| 项目/固定版本 | 已阅读实现 | 采用的行为 |
|---|---|---|
| [baoyu-skills](https://github.com/JimLiu/baoyu-skills/tree/bf1ff076e25f8da4a339eb1c8cf03361fea5ea4c)，MIT | `skills/baoyu-post-to-wechat/scripts/wechat-api.ts` 的 uploadImagesInHtml、publishToDraft、publishWith、htmlToPlainText；`wechat-image-processor.ts` | 正文上传与永久封面用途分离；先正文图片、再显式封面，无显式封面时取首图；按来源复用上传；news/newspic 分支及元数据；图片消息保留段落换行、解码实体 |
| [WxJava](https://github.com/binarywang/WxJava/tree/d9bd1bc136142641d1bdedb91f1e186c974375a9)，Apache-2.0 | `weixin-java-mp/src/main/java/me/chanjar/weixin/mp/api/impl/WxMpDraftServiceImpl.java`、`WxMpFreePublishServiceImpl.java`、`WxMpMassMessageServiceImpl.java` | 草稿 count 使用 GET，其余文章请求 POST；更新 media_id/index/articles；发布的 publish_id/article_id 区分；删除单篇/整组；手机预览 JSON；更新/删除成功必须明确 errcode=0 |

旧 node-webot/wechat-api 的源码树只有 legacy mass/material 路径，缺少本轮现代 draft/freepublish 模块，未采用。Wechatsync 的旧文档仍保留，但本轮没有将它的浏览器私有接口混入官方 API 路线。

这些参考是应用脚本和 Java SDK，不引入 Bun/Java 运行时，也不从 references 导入代码。实现保持现有 Node LocalService、冻结产物和一次确认任务。社区参考源码未复制到产品包。

## 明确差异（不是全面对齐）

- baoyu 图片失败有继续处理分支；Linggo 继续遵守素材失败停止，不发送残缺正文。
- baoyu 包含 Jimp/WebP 转换和自动压缩；本轮不宣称图像处理全面等价。Linggo 要求准备好的 PNG/JPEG 正文图小于 1 MiB；封面和图片消息素材支持 PNG/JPEG/GIF、小于 10 MiB。
- 图片消息只上传需要的永久素材，正文由 DOM 转为纯文本，保留换行和实体语义；不额外生成不会使用的正文图床 URL。
- Linggo 不静默截断摘要、标题；在预览准备/投递前提示硬性接口限制。
- 更新、删除、已有草稿发布、发送手机预览会冻结目标内容指纹，在实际执行前再读取核对。这是 Linggo 的确认合同，不宣称来源于社区 SDK，也不能取代平台侧并发版本锁（微信接口未提供该锁）。

## 能力与操作入口

| 能力 | 官方 endpoint | CLI |
|---|---|---|
| 草稿列表/数量/详情 | draft/batchget、draft/count、draft/get | wechat draft list/count/get |
| 新建单篇/多篇草稿 | draft/add | publish --mode draft / wechat draft create |
| 替换草稿中的一篇 | draft/update | wechat draft update（index 从 0 起） |
| 删除整组草稿 | draft/delete | wechat draft delete |
| 发布已有草稿 | freepublish/submit | wechat draft publish |
| 发布状态/最终链接 | freepublish/get | status/wait/jobs |
| 已发布列表/详情 | freepublish/batchget、freepublish/getarticle | wechat article list/get |
| 删除已发布单篇/整组 | freepublish/delete | wechat article delete，index 从 1 起；整组须 --all |
| 向指定用户发送图文预览 | message/mass/preview | wechat preview send，openid/wxname 二选一 |
| 封面/正文图/图片消息素材 | material/add_material、media/uploadimg | 由冻结预览准备，任务执行时上传 |

作者、摘要、原文链接、评论/仅粉丝评论、独立封面、news/newspic 参数进入 preview 的 wechat 对象与 artifactHash。预览展示这些值。多图文以 1–8 个 previewIds 顺序组成；图片消息单独创建。管理动作由 CLI 明确创建可执行任务，扩展后台桥接执行，不创建另一套管理界面。

## 验证边界

自动契约测试覆盖上述字段、HTTP 方法、明确成功回执、失败/未知结果、不重复执行、目标变更停止、封面路径边界、元数据冻结、段落保留、多图文顺序。接口请求遵照官方文档与社区源码；没有以真实账号执行修改、删除或手机消息发送。这些实际操作只能在用户明确选择目标并发起 CLI 操作后验证。

官方文档：[草稿更新](https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_draft_update.html)、[草稿详情](https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_getdraft.html)、[已发布详情](https://developers.weixin.qq.com/doc/subscription/api/public/api_freepublishgetarticle.html)、[删除已发布文章](https://developers.weixin.qq.com/doc/subscription/api/public/api_freepublishdelete.html)、[手机预览](https://developers.weixin.qq.com/doc/subscription/api/notify/message/api_preview.html)。

升级边界：扩展注册表增加 manage 能力。旧扩展未报告该能力时，拒绝新文章管理动作及带扩展参数的发布任务，防止旧界面把删除等动作误显示为保存草稿。
2026-12-07 本轮真实只读验收：通过正式 CLI 查询 draft.count、draft.list、article.list、article.get 均成功；未执行文章修改、删除或消息发送。
