> 历史评审记录。当前产品职责以 [产品书](PRODUCT_BOOK.md) 为准：预览只读、Agent/CLI 明确发起，扩展自动桥接执行。

# Linggo 产品设计对抗性评审

日期：2026-12-05。范围：用户提供的架构评议、两份扩展交互建议、针对 0.2 的后续评议与实际源码。初轮基线为产品书 0.1（`80a8789`），后续基线为 0.2（`d29400a`）。累计结论见 [产品书 0.3](PRODUCT_BOOK.md)，未实现运行代码。

## 1. 总体判断

架构评议的方向合理，但将“图中没有画出”判断成“系统没有设计”，低估了原产品书已有的职责、配对、状态和版本合同。值得采纳的是明确责任与结果证据，不是重新搭建更多层次。

两份 UI 建议的核心价值是分开长期设置、当前任务、完整预览与发布确认。Popup + Preview 标签页 + Settings 可行；报告是预览区域，确认是流程步骤，不必发展成更多独立界面。沿用现有侧栏也是可行替代，但本轮选择用户倾向的 Popup 入口，并明确迁移旧侧栏，不同时维护两套入口。

## 2. 原产品书需要解决的问题

| 级别 | 问题与影响 | 依据 | 统一处理 |
|---|---|---|---|
| P1 | 架构全画成扩展执行，迁移却保留 Official，凭证归属不自洽 | 公众号扩展 adapter 为 server，无 deliver；Official Worker 独立执行 | 共用意图/账本/结果，区分浏览器与官方凭证执行器 |
| P1 | 把一次投递画为一次平台写，无法解释草稿已创建但公开失败 | 知乎包含素材上传、建草稿、更新正文、公开多个步骤 | 一个任务包含授权尝试与阶段证据，不整条自动重跑 |
| P1 | ready/offered 的取消、过期、身份变化没有完整语义 | 原状态图与取消命令、确认有效期不一致 | 业务状态与 blockedReason 分开，取消/开始由原子许可裁定 |
| P1 | 回执 ACK 后清理日志，未区分大载荷与执行去重依据 | 当前防重 Map 随 Service Worker 重启消失 | 后台执行键账本、持久标记，重复开始不重发许可 |
| P1 | 冻结只包含 formatter 版本，后续预处理和素材 soft-fail 可能改内容 | 现有平台预处理、媒体失败保留源链接和模式降级 | 转换在 ready 前完成；冻结覆盖转换版本；替代内容需新确认 |
| P1 | 切换新旧通道只写禁止双领，没有覆盖在途请求 | 现有 Official Worker 可能重试，旧 claim 有租约 | 冻结旧入口、停止派发、收集回执、未知迁移、确认旧执行器停止 |
| P2 | Skill 延后、模拟结果缺状态、后台存活条件模糊 | 原 P0/P1 与 P3 分离；任务“存在”可永久常驻 | Skill 入 P0，独立 simulated 终态，活跃运行需求控制后台生命周期 |

## 3. 架构建议的取舍

| 建议 | 结论与理由 |
|---|---|
| Skill 不写核心业务 | 采纳原则，原文已具备；保留指导/编排职责 |
| 明确 Daemon | 采纳运行时名称与边界；仍随 CLI 包交付，不增加独立产品 |
| 统一任务模型 | 采纳；保留 drafted/submitted/published/unknown 区别，不收缩成 Succeeded |
| 平台适配模块与能力声明 | 采纳；已有 registry/types 基础，按能力选择路径，不强制所有平台同样实现 |
| 一律先打开编辑器填充 | 不采纳；现有浏览器会话请求已能工作，DOM 只是平台相关手段，公众号仍走 Official |
| P0 必须做统一块 AST | 不采纳前置要求；Markdown 已表达图片/代码/表格，先稳定快照、素材和平台产物，AST 可作内部实现 |
| 先草稿闭环，之后再补恢复 | 不采纳顺序；第一次真实平台写之前就要有去重、阶段证据与 unknown |
| CSDN 必然是最优首平台 | 作为候选；以可用账号和真实链路证据选定，未作本轮真实投递验证 |
| 素材可以单独重试 | 附条件；明确已知产物与平台重用能力，经用户确认，不能默认安全重放 |
| AI 审核和基础发布独立 | 采纳；规则检查保持执行必要条件，审核建议不成为软件内容门禁 |

## 4. UI 与付费建议的取舍

| 建议 | 对抗性判断 | 产品决策 |
|---|---|---|
| Settings 管长期配置 | 合理；但“全局”不能隐含跨设备授权 | 按 destinationId 保存业务偏好，身份与预算另行绑定 |
| Popup 做快捷操作 | 合理；失焦即关闭，不适合长任务和正文 | 只显示任务摘要/入口，完整预览与确认在扩展标签页 |
| 同时拥有 Popup、侧栏、Preview、Review 页面 | 会复制上下文和状态 | 一个 Popup、一套 Preview（内嵌报告和确认）、一个 Settings |
| 自动识别当前平台文章 | 从 CLI 交付扩展成网页采集，无法可靠确定用户目标 | 当前文章来自明确 previewId 或用户选择，不自动抓网页正文 |
| 自动审核默认关、随预览触发 | 合理；每次打开都收费则成本失控 | 只有预览展示动作触发，先显示正文；同版本/策略/范围复用任务和报告 |
| 登录/额度充足即可开启自动审核 | 条件不等于授权 | 用户授予范围、期限、单次与总预算；CLI 布尔开关不能扩大委托 |
| `preview` 开关 | 若能跳过版本准备/确认将破坏主线 | 命名为自动展示，关闭仅改变展示行为 |
| 审核失败阻止发布 | 混合服务失败与内容意见，也与基础发布独立冲突 | 首期不提供此开关；当前任务可等待或人工继续 |
| 审核“已通过” | 容易误解为平台批准或保证内容正确 | 显示完成/有建议/无显著建议及覆盖范围 |
| 所有配置都放 Daemon | 业务配置一致性合理，连接自救和浏览器凭证例外 | 后台保存业务偏好/报告；扩展保存配对与视图偏好及平台会话；额度以服务端为准 |
| 审核 Skill 仅服务端 | 混淆本地接入 Skill 与服务内部策略 | 本地 Linggo Skill 仍交付；服务端维护审核模板、策略与模型编排 |
| `review article.md` 新命令 | 与已有 audit/preview 合同重复 | 保持 audit PREVIEW_ID，同一平台产物是审核对象 |

当前 `popup.html` 实际配置为 side panel，manifest 没有 default_popup，工具栏点击由 background 打开侧栏。因此新 UI 是目标迁移，不是既有行为。Popup 自动关闭、Options 页机制已核对 Chrome 官方资料。

## 5. 对 0.2 后续评议的取舍

这份评议抓住了可追溯性和实施范围，但把多项“完善合同”都标成 P0，并不符合单平台 MVP 的交付顺序。成熟度分数没有测试依据，不能当作可以全面开工的证明。

| 建议 | 判断与安排 |
|---|---|
| Read / Prepare / Execute | 在现有认证和许可合同中明确操作边界，补负向验收；不新建一套权限平台，配对不默认可读全部对象 |
| 来源与转换元数据 | 采纳最小字段和持久转换诊断；不强制采集 Git 修订或完整系统文件元信息，hash 不证明来源可信 |
| PublishBatch | P2 轻量分组，保存任务引用、派生状态；不加入 MVP，不复制子任务状态，不增加跨设备调度 |
| PlatformAccount | 明确 accountRef 与稳定身份、执行器、采样时间的关系；不建设独立账号管理产品或按昵称合并 |
| 审核图片覆盖和隐私删除 | P3 收费上线门槛；逐素材说明实际覆盖，本地删除与云端删除分开，保留最小账务/去重记录 |
| Preview 三段布局 | 正文主导、审核辅助、确认明确；hash 等实现字段进入诊断详情 |
| MVP 收敛 | P0 + P1 才是可交付闭环；Official 扩展、批次、收费和远程实现后置，原型仍必须验证可靠性 |

用户提出的安装顺序直接进入主流程：先安装扩展，Popup 生成官方引导命令，用户在终端一次执行以安装 用户级 CLI 和共享 Skill、启动后台，再完成配对。当前 `apps/cli/package.json` 为 private workspace 包，没有可发行的 bin/安装器；产品书只定义目标，不伪造可用下载命令。

安装状态必须分清：未连接不能推断未安装；CLI 安装成功不等于 Skill 已加载或扩展已配对。安装器将 Skill 放入 `~/.agents/skills/linggo/`，不要求选择 Agent，不覆盖用户修改，支持重复修复并分别报告文件与 CLI 状态。共享目录发现能力按实际客户端验证。扩展不能直接执行终端安装，也不为探测安装状态增加第二条 Native Messaging 通道。

## 6. 系统性调整与验证范围

产品书按“承诺 → 用户旅程 → 业务对象 → 责任架构 → 内容/平台合同 → 状态恢复 → 两组交互合同 → 付费 → UI/配置 → 迁移验收”整体组织；协议实验参数集中附录。路线图和 Vision 使用同一术语与阶段。

两个独立只读评审分别检查架构与协议。初审的问题已核对实际代码；复审没有提出推翻该架构的必要性。确认/attempt 创建顺序、simulated 状态和旧执行器切换边界已收敛。对平台无法提供的原子账号锁没有作虚假保证，也没有把所有实施细节提升为产品阻塞项。

这是设计和文档评审，不是生产验证：未实现新协议、UI 或收费能力，未测试真实平台投递、SSH/WSL 或后台打包。后续按产品书验收，而不是凭文档完备声称链路可用。

代码依据：[平台合同](../apps/extension/platforms/types.js)、[知乎适配器](../apps/extension/platforms/zhihu/index.js)、[公众号适配器](../apps/extension/platforms/wechat_oa/index.js)、[投递运行时](https://github.com/xallor-agent/linggo/blob/v1.0.0/apps/extension/platforms/shared/publish-runtime.js)、[当前防重](https://github.com/xallor-agent/linggo/blob/v1.0.0/apps/extension/platforms/shared/delivery-guard.js)、[Official publisher](../packages/publisher/src/index.ts)、[manifest](../apps/extension/manifest.json)、[background](../apps/extension/background.js)。浏览器依据：[Popup](https://developer.chrome.com/docs/extensions/develop/ui/add-popup)、[Options](https://developer.chrome.com/docs/extensions/develop/ui/options-page)、[生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)。
