# 公众号官方凭证配置

核对日期：2026-12-07。扩展 1.2.2 增加凭证配置与验证，公众号投递仍未接通，不宣布草稿/发布可用。

## 用户流程

公众号行的“去配置”在侧栏连接状态与平台列表之间展开表单。填写 AppID、AppSecret，点击“验证并保存”。失败保留表单，显示错误原因；成功保存后收起，按钮改为“修改配置”，状态显示“凭证已验证 · 投递尚未接通”。修改时不回显 AppSecret，同 AppID 留空可沿用旧密钥，变更 AppID 必须重新填写。失败的新配置不覆盖原配置。

验证成功记录是上次验证结果，不代表凭证永久有效或具备发布权限。仅用户点击验证时调用微信，不因打开侧栏或轮询而反复换取令牌。

## 官方要求与来源

- [获取 AppID 和 AppSecret](https://developers.weixin.qq.com/doc/oplatform/developers/dev/appid)：微信开发者平台 → 我的业务 → 公众号/服务号 → 详情。重置密钥会使旧密钥失效。
- [稳定版 access_token](https://developers.weixin.qq.com/doc/subscription/api/base/api_getstableaccesstoken.html)：服务端 POST stable_token，参数 grant_type、appid、secret，force_refresh=false。40164 表示调用出口 IP 不在白名单；需在微信端添加运行 CLI 的公网出口 IP，不能填写 127.0.0.1 或局域网地址。网络/VPN变化可能改变出口。
- [新增草稿](https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_draft_add.html)：草稿与发布是不同接口，图文封面需要永久素材 ID，正文图片要使用微信上传接口。
- [发布草稿](https://developers.weixin.qq.com/doc/subscription/api/public/api_freepublish_submit.html)：权限受账号主体/认证限制；个人主体、未认证企业及不支持认证账号自 2025-07 起被回收发布调用权限。提交成功也不等于发布完成。

此配置仅调用 stable_token，无文章写入；不配置消息接收回调，因此表单不要求 callback URL、消息 Token、EncodingAESKey，也不要求用户手动填写 access_token。凭证成功不推断草稿/发布权限。

## 实现边界

扩展侧栏通过已认证本机连接调用 LocalService 的 wechat.config.get/save。微信请求由 Node 后台发出，不由扩展页面直接携密钥请求。仅对应扩展实例可操作，预览页和 CLI RPC 不开放配置接口。响应只含 configured、appId、verifiedAt，不包含密钥或 access_token。

配置保存在 CLI 数据目录的独立本地文件（POSIX mode 0600；Windows 使用用户目录继承 ACL），不进数据库任务记录、不进源码、不上传 Linggo 服务；当前不是系统钥匙串加密存储。访问令牌只用于本次验证，随后丢弃。失败响应采用错误码映射，不透传可能带敏感数据的原始响应。

验收覆盖成功、错误 AppID/Secret、白名单拒绝、管理员确认、频率限制、网络异常、修改失败保留旧配置、跨实例隔离、重启持久化与只读预览拒绝配置。测试使用官方响应结构 fixture；无用户真实密钥，不能宣称真实账号验证完成。
