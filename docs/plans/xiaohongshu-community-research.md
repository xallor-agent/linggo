# 小红书：登录错位与社区实现调研

核对日期：2026-12-07。本轮是源码级调研及主站探测错误分类修正；不是 Creator 投递已接通的声明。

## 截图能证明什么

用户截图显示 creator.xiaohongshu.com/new/home 有账号信息，而 Linggo 显示需登录。1.4.1 及之前的代码请求 edith.xiaohongshu.com/api/sns/web/v2/user/me，属于主站会话检测。两者不等价。未捕获该次探测响应，不能断定具体是 401、guest、业务错误还是空响应。

代码中可独立复现的问题：200 空 JSON、业务失败、缺少用户信息、未知 HTTP 状态都会掉到 need_login；昵称还能作为稳定身份 fallback。新回归测试先复现，再将未知响应改成 probe_blocked，去掉昵称身份 fallback，并加入请求超时。只有明确 401/guest 才判定主站未登录。登录入口对应被检测的主站，错误提示可通过已有状态的 tooltip 查看；这不代表 Creator 登录检测已经实现。

## 固定版本与实际阅读位置

| 项目 | 固定 SHA / 许可 | 阅读位置与发现 |
|---|---|---|
| [xiaohongshu-mcp](https://github.com/xpzouying/xiaohongshu-mcp/tree/60118a9d783bea6eb8dabed80c81893f57929fd8) | 60118a9d783bea6eb8dabed80c81893f57929fd8 / Apache-2.0 | xiaohongshu/login.go：主站 DOM + INITIAL_STATE 账号；creator_session.go 及 test：单独进入 Creator 发布页、等待 SSO、区分验证码/登录/上传控件；publish.go：上传文件→等待数量→标题/正文→发布；creator_stats.go：观察页面自身发出的 API 响应 |
| [xhs-cli](https://github.com/jackwener/xhs-cli/tree/34ae0dd3b723e0b85b55ecb8f026ecb290b1a6a4) | 34ae0dd3b723e0b85b55ecb8f026ecb290b1a6a4 / Apache-2.0 | xhs_cli/client.py、auth.py、tests/test_client.py、pyproject.toml：Camoufox 浏览器访问和 INITIAL_STATE，Creator 发布另走页面；本地 cookie 提取/独立浏览器初始化与 Linggo 现有会话边界不同 |
| [XHS_ALL_IN_ONE](https://github.com/cv-cat/XHS_ALL_IN_ONE/tree/e86f82bbf07e36b30c74a00f2b6745d63cb6cadc) | e86f82bbf07e36b30c74a00f2b6745d63cb6cadc / GitHub 未声明标准许可证 | apis/xhs_creator_apis.py、xhs_utils/xhs_creator/auth.py：Creator /api/galaxy/user/info；独立 authorization、host-scoped cookies、X-s/X-t/X-S-Common、DS/设备状态与 curl_cffi 传输。不是换一个 URL 就能接入。只作协议调研，不复制或依赖其代码 |
| [Wechatsync](https://github.com/wechatsync/Wechatsync/tree/9bbf9572e31e16b7a79342f361974031116d41fb) | 9bbf9572e31e16b7a79342f361974031116d41fb / GPL-3.0 | .gitmodules 与源码树：packages/core/src/adapters/platforms/private 指向私有仓库；公开文档的支持声明不等于适配器源码可取得 |

## 选择与复用边界

优先验证扩展复用用户现有 Creator 页面，参考 xiaohongshu-mcp 的控制流：识别 Creator 会话→等待页面与上传控件就绪→填入冻结内容→一次确认后执行→收集明确回执。平台自身处理会话、签名和上传，比 Linggo 从零重建动态签名更符合当前产品边界。

不整体接入独立 Go MCP/Camoufox 服务：这会增加组件、浏览器 profile 和登录维护。复用的是已验证的页面操作顺序、选择器与测试场景；不能声称 Rod/CDP 方法已自动等价于扩展 content script。调研时的 1.4.1 manifest 没有 scripting/debugger 权限，页面交互、文件注入、隔离世界与真实身份读取必须通过最小验证后才能选型。

直接 Creator API 作为备选而非当前默认。若以后采用，必须复用可信、可审计且许可明确的实现，并验证会话/签名更新成本；不要自己拼签名，不能因某项目标注可用就假定我们的浏览器环境也可用。

## 社区实现也有不能照抄的部分

- xiaohongshu-mcp 的 waitPublishSuccess 将离开发布表单 URL 视为成功，没有强制返回笔记 ID。Linggo 不能据此报告 published，登录跳转、错误页也可能离开表单。
- xhs-cli 用成功文字/URL/笔记 ID 的组合判断，比单看跳转更细，但仍不能代替明确平台回执。
- Cookie 存在、主站登录、Creator 登录、能上传、发布成功是不同事实，不合并成一个可用灯。
- 自动移除遮挡节点、独立浏览器 cookie 导入等流程不能未经验证迁移进用户正在使用的页面。

## 接入前闸门

1. 在用户的 Creator 会话中取得脱敏身份响应或可靠页面状态；主站 guest + Creator 已登录必须检测正确。
2. 覆盖 SSO 短暂登录跳转、持续登录页、验证码、网络失败、空响应、账号切换；状态复用现有绿色/警告样式，不新增一套界面。
3. 先核实图片笔记的上传和草稿能力；Markdown/长文转图片是另一种内容流程，不冒充已支持。
4. 发布必须有明确结果和笔记标识；无法核实就 outcome_unknown，不自动重发。
5. 扩展升级、会话绑定、取消与已有任务执行许可继续走现有合同。

## 当前验证边界

本轮 238 项扩展测试通过，其中新增 6 项覆盖已确认的错误分类问题；输入是合成回归数据，不是本次用户网络响应。浏览器控制工具初始化报错，无法读取本次真实响应，未通过其他方式导出 Cookie 或绕过连接限制。当时仍为主站接口 detect-only，未完成真实端到端修复。

## 1.4.2：替换检测机制（2026-12-07）

1.4.1 仅纠正错误分类，没有修复独立请求不可靠的问题，用户主站已打开时仍显示探测受阻。本轮删除 edith user/me 请求、相关解析函数及旧测试；注册表统一使用 checkIdentity，不再在 accounts.js 特判小红书。

依据固定版 xiaohongshu-mcp/login.go，扩展用 scripting.executeScript 的 MAIN world 只读观察主站首页：先检查登录入口，再读取 INITIAL_STATE.user.userInfo（普通对象或 value 包装），只返回 userId/user_id、nickname 和状态。选择当前/最近的主站标签页，不打开新浏览器、不导出 Cookie、不刷新或切换用户页面。非首页不拿个人主页信息冒充自身身份；验证码与游客分别处理；页面加载最多等待约 2 秒。

manifest 新增 scripting，站点访问范围不扩大。该能力仅证明主站登录，仍不代表 Creator 可发布。任何异常不伪造绿色。

验证：231 项扩展测试通过；隔离 Chromium 实际加载扩展，使用可控页面 fixture 验证 MAIN-world 读取、绿色状态、账号切换、游客、验证码，edith 请求计数为零。首次浏览器测试发现 fixture 缺少 UTF-8 声明导致昵称乱码，修正测试页面编码后通过。用户当前 Edge 的真实页面未能连接，不能宣称用户账号已现场验收。

## 1.4.3：修正页面范围与 Vue 包装（2026-12-07）

1.4.2 为避免混淆主页主人，额外限制了仅 /explore 和 / 可检测。这不是社区要求，并导致用户切到自己的个人主页也被主动拒绝。本轮移除路径白名单，沿用主站 origin 与验证码检查；只读取 user.userInfo，绝不从 user.userPageData 或页面昵称推断登录身份。按固定版本 xhs-cli/client.py 的 UNWRAP_JS 补充 dep/_value 包装解包，深度有界，只输出最小身份信息。

新增回归先复现个人主页失败，再验证自己的主页、他人主页、搜索与笔记路径；测试中 userInfo=self、userPageData=other 必须返回 self，只有 userPageData 时拒绝判绿。实际加载扩展的隔离 Chromium 页面切换测试通过。用户当前 Edge 会话仍未由工具读取，不将 fixture 通过描述为用户现场已验证。
