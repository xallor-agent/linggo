# Linggo 扩展 — Agent 操作指南

Chrome/Edge MV3 本地发布扩展：本地 CLI 与各平台之间的 BestEffort 桥梁。工具栏打开原有平台侧栏，Preview 标签页仅阅读正文。CLI `publish`/`retry` 默认创建 ready 任务，扩展自动执行；仅 `--require-confirmation` 任务停在侧栏展示预览并提供确认/取消。AI 审核和 Linggo 自有账户体系延后。

## 模块职责

- `background.js`：注册表初始化、UI 消息路由、账号摘要、任务编排；不塞平台专属协议。
- `local/bridge.js`：已配对回环 WebSocket、双向挑战认证、会话与请求；只有服务端身份通过后才可处理任务。
- `local/executor.js`：一次执行许可、持久执行标记、账号核对、外部写阶段证据、回执上报和恢复。
- `local/context.js`：当前串行执行的严格身份/素材上下文。
- `popup.*`（侧栏）、`preview.*`（只读文章）：共享后台业务对象；不另建内容库或任务状态机。
- `platforms/registry.js`：唯一扩展平台注册表，平台列表由 registry 派生。
- `platforms/<platform>/`：平台身份、传输、草稿/发布实现；`media/`：可复用图床处理；`shared/`：通用会话、能力与错误处理。
- `local/release.js`：发行打包生成的安装地址及固定 SHA 安装命令，不手改未经验证的下载地址。

Agent 路径的 Markdown→HTML、图表等内容转换在 `@linggo/formatter` 完成。手动导入的浏览器解析在 `import/markdown.js`，使用本地打包的 marked，不引入 Node/Puppeteer。扩展展示冻结产物，不改稿；只执行平台必需的传输。独立网页编辑平台不恢复。

## 连接和授权

1. 扩展主动连接 `ws://127.0.0.1:<port>/`；不使用旧 HTTP claim/complete 队列。
2. 每 socket 生成新 clientNonce，验证挑战和 serverProof。首次自动登记限固定扩展身份，后续认证固定本机 secret；secret 不写日志、URL 或云同步。
3. stale socket 的消息不能改变当前会话。配对只允许已声明的工作区访问，不是发布授权。
4. CLI 的 `publish.create`/`job.retry` 默认生成带一次性 `executionKey` 的 ready 任务，扩展收到变更后自动执行。`requireConfirmation:true` 生成 awaiting_confirmation；扩展侧 `intent.confirm` 只允许同扩展侧栏 `popup.html` 来源，网页/content script 不得调用确认。后台仍需核验 job/instance/hash。
5. `job.start` 返回本次首次许可后，先持久化 consumed，再调用平台。重复许可/旧执行键绝不重新执行。
6. 回执 ACK 后可以清理大载荷，执行标记保留。重连只恢复查询/回执，不自动重发平台写请求。
7. 发生外部副作用后丢失结果，报告 outcome_unknown；不因客户端超时判成“没有发布”。

## 平台管理检查清单

1. 平台文件导出薄适配器：id/name/loginUrl/authMode/capabilities/hostPermissions。
2. 注册到 registry，host_permissions 必须覆盖真实平台请求；图标使用现有站点图标资源。
3. `checkAuth` 用于完整状态呈现，`checkSession` 是投递轻检查。严格账号绑定可提供 `checkIdentity`，复用已知只读身份接口；禁止把昵称、`cookie` 或平台名当稳定账号 ID。
4. 不发明社区不存在的写预检，不用空标题失败等响应假装已开通。业务门禁按真实响应和 fixture 判定。
5. 平台状态由扩展报告，后台不平行猜登录/CSRF；能力支持不等于当前凭证可用。
6. 新执行链路在确认前选择模式；执行时能力/凭证变化停止，不自动 publish→draft 降级。
7. 需要 DNR 时通过 shared/transport 的 TransportSpec 声明，不能只在 fetch headers 中填写 Origin/Referer。
8. 图床使用 media provider，不把图床与重写循环复制进适配器。严格执行上下文中上传 warnings 必须停止，不能默默保留原链接继续投递。
9. 每项外部写入记录阶段、HTTP 状态、可得外部 ID；不记录 Cookie、PAT、正文和完整响应。
10. 修改 capabilities、身份语义、失败策略或模式支持时，同轮同步 PRODUCT、平台计划和测试。

## 已有平台约束

- 知乎：使用已有身份 `/me`，保持 DOM preprocess 顺序；不臆造 Mermaid/Graphviz 图注。formatter 闸门测试仍适用。
- CSDN：checkIdentity 复用已签名 getBaseInfo 的 loginId；cookie 显示昵称不构成发布账号身份。
- 掘金：所有 api.juejin.cn 请求通过既有 aid URL；ImageX 属于 media provider；taxonomy 字段仅报告实际消费能力。
- 博客园：PAT 仅存在扩展；none/present/invalid 分开。严格身份使用已有 account userinfo 的 blogApp，不使用 api/user 作为投递预检。PAT 变化不能触发静默模式降级。
- 头条：平台受理结果是 submitted，不冒充已公开；凭据/页面挑战保留真实原因。
- 小红书及其他未接线平台明确标为不支持投递。
- 公众号 Official 不读取浏览器 Cookie；扩展按 authMode 分派已确认任务给本机 Official 执行器，复用任务合同，不将密钥传入浏览器。

## UI 与内容安全

- 预览 iframe 使用 sandbox，脚本/远程资源关闭；不把文章 HTML 注入高权限扩展页面。
- 当前文章来自明确 previewId，不自动抓取当前网站正文或切换用户正在确认的目标。
- CLI 默认创建可执行发布意图，扩展自动认领并执行；侧栏显示冻结文章、平台、账号、模式和运行状态，并提供取消。显式 `requireConfirmation` 任务在侧栏逐项显示预览与确认/取消，不同模式不能静默合并。预览页不得创建任务、确认、取消或重试。
- 未知结果重试由 CLI 明确处理；界面不提供重复的重试流程，基础操作不调用系统弹框。
- 状态和提示使用业务原因，不用 HTTP/DNR/XSRF 技术猜测覆盖平台明确错误。

## 测试与收尾

运行 `pnpm --filter @linggo/extension test`，包括平台注册表真实 import、平台 fixture、严格身份、素材、双向认证、重放防护及回执恢复测试。修复先复现具体失败，不写空断言或只 mock 理想路径。

扩展版本在 manifest/package 与 local/bridge VERSION 同步。静态扩展需用户在扩展管理页重新加载；同时修改 formatter/Application 时代理自行 rebuild 并重启有关本地服务。

旧版 HTTP 发现、自动日志 POST、publish-runtime 降级与内存 delivery-guard 已退役。历史协议研究保留在 [平台计划](../../docs/plans/platform-adapter-runtime.md)，不作为新运行时的实现指令。

公众号配置入口由 registry 的 credentialConfig 声明；侧栏通过 wechat.config.get/save 交给 LocalService 验证与本地保存，禁止在页面直接请求微信或回显密钥。凭证验证不代表草稿/发布权限。

侧栏正常登录状态复用绿色账号名，不加「可用」前缀。必要的能力限制/凭证错误仍保留；没有账号名的 Official 配置显示「已连接」。

## 手动导入（扩展 1.6.0）

`import/` 是公共文件/目录授权与导入调度模块，CSDN 在 registry 声明 manualImport，`platforms/csdn/editor.js` 限定目标编辑器。仅 popup 可调用 import.*，不依赖 CLI/Agent；不开放任意本机路径读取或任意页面脚本。

只在 editor.csdn.net/md 或 mp.csdn.net/mp_blog/creation/editor（可带数字文章 ID）启用。MD 使用社区 pre.editor__inner 输入管线；富文本使用真实 CSDN 部署中的 CKEDITOR.instances.editor/window.editorxx，等待 setData callback 后 getData 读回，不用任意 contenteditable。未就绪/只读/非正文实例禁用。手动与 Agent 写入互斥；正文指纹/目标页/账号变化停止。导入前原正文备份存入扩展本地，仅写入失败时显示下载入口；不点击保存或发布，网站自动保存按其自身行为。

编辑器适配只能用实际证据扩充，不凭截图猜全站已支持。隔离浏览器脚本 `scripts/verify-manual-import.cjs` 使用可控页面/上传响应、实际扩展消息与目录句柄；不是用户真实账号验收。

手动导入不提供授权管理界面；目录按钮、映射输入、权限列表和忘记授权控件均已删除。按文件需要触发系统授权，浏览器缺少有效手势时只提供一次「继续授权」入口。授权句柄自动复用，不向用户暴露内部目录映射。

导入授权必须先汇总整篇文档引用，按最近共同上级目录整体规划，禁止遇到第一张未授权图片就分别申请子目录。选择目录后检查是否覆盖全部路径。已授权范围内缺失文件报 ASSET_MISSING，不反复申请权限；权限失效优先恢复覆盖全篇的已有句柄。

## 平台选择（1.7.0）

`local/platform-selection.js` 为当前浏览器启用平台的唯一来源，缺省仅 csdn，允许空集合。UI 列表、后台连接时 collectAccounts、单平台 probe、账号快照、待确认动作和任务调度均受此选择约束。settings 的 platform-catalog 只读注册信息，不探测平台；platform-selection 保存后清除未选平台缓存并更新账号快照。不得只隐藏 UI 却继续后台检测。底部弹窗统一支持遮罩关闭；忙碌的保存/验证/导入禁止通过遮罩取消。
