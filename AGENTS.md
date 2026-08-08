# AGENTS.md — Linggo 代理工作约定

面向在本仓库改代码的 AI / 协作者。违反下列约定视为重复踩坑，须主动避免。

## 前端栈：React + shadcn（禁止退回原生 DOM 台）

**教训（2026-07）：** 旧 Web 台用原生 HTML/CSS/`querySelector` + 自拼字符串渲染，菜单/下拉观感原始、交互易混用，用户明确要求迁到成熟框架。

### 必须遵守

- **`apps/web` UI 只用 React**（`src/`），组件库以 **Radix + shadcn 风格**（`src/components/ui/*`）+ Tailwind 为准。
- **禁止**再新增：大段 `innerHTML` 拼页面、原生 `<select>` 做产品级菜单、平行的 `styles.css` 手写整站（局部 Vditor 覆盖除外）。
- 业务 API / 领域逻辑继续放 `modules/`（或后续抽包），**不要**把 fetch/状态机塞回组件杂糅成第二个「原生 app.ts」。
- 站内 Dialog / Dropdown / Select 优先用已有 `src/components/ui`；缺组件时按同一模式补，勿临时引入 Ant Design / Element 第二套视觉。

## 站内交互：禁止系统弹框

**教训（2026-07）：** 跨项目移动等内容库操作曾误用 `window.confirm` / `alert`，弹出浏览器「localhost 显示」原生框。用户明确指出：这是**平台内部数据流转**，不是打开外部站点或卸载系统软件，不得用系统级对话框打断。

### 必须遵守

- **禁止**在 Web 台（`apps/web`）对站内 CRUD / 移动 / 导入结果 / 批量操作使用：
  - `window.confirm`
  - `window.alert`
  - `window.prompt`
- 站内确认（若确需防误触）用**产品内 UI**：toast、站内 modal、底部确认条、行内二次点击等，视觉与 Linggo 一致。
- 用户已通过明确 UI 表达意图时（例如已点「移动到…」并选了目标项目、已拖到侧栏项目名），**不要再二次确认**；直接执行 + toast 反馈即可。
- 不可逆操作（如批量删除）若要确认，也必须用**站内**确认组件，不得退回系统弹框。

### 自检

改 Web 交互前问自己：若去掉浏览器外壳，这个确认是否仍像「本产品的一部分」？若答案是否，就不要用系统 API。

## 去冗余：只做减法，禁止叠壳

**教训（2026-07）：** 清理工作台「多余条框」时，曾用新增覆盖样式 / 包装 DOM / 额外状态机去「盖住」旧实现，结果 diff 净增（如 +59/-28），用户明确指出：去冗余就不该越改越胖。

### 必须遵守

- **去冗余 = 净删除或原地改薄。** 目标是更少规则、更少节点、更少间接层；提交前自检：相关文件行数应下降或持平，不得因「清理」明显净增。
- **禁止**为去掉视觉/逻辑冗余而叠加：
  - 再套一层 wrapper / 新 class 去盖旧 border
  - 大段新 CSS override 而不改/删原规则
  - 仅为展示多写一套时钟解析、`data-state` 双轨、重复 helper
- 改样式：优先改**已有选择器**的属性（删 `border`、改 `background`）；原规则已无用则**删掉**，不要留 `border: none` 空转声明。
- 改结构：能少一层 DOM 就少一层；能复用已有 class（如 `.meta`）就不要再造 `.xxx-hint`。
- 改逻辑：能复用现有状态（如 `state.dirty`）就不要平行再造一套；辅助函数只在去掉后会明显变丑时才保留。

### 自检

动手前问：这件事用「删属性 / 删节点 / 改一行原规则」能否完成？若能，就禁止先写新块再覆盖。

## 模块职责：工作台 ≠ 发布入口

- **内容库**：文档的 SSOT 列表、组织、阶段、**发送到平台草稿**（对接发布中心）。
- **工作台**：内容库的**编辑附属**——打开某篇、改写、保存；可选平台预览 / AI。不要把「发送到平台」挂成工作台主 CTA。
- **发布中心**：任务队列（BestEffort 登录态以扩展侧边栏为准，不在站内平行做账号台）。入口文案须指向内容库，勿再写「在工作台发送（演示）」。
- 禁止长期保留「界面演示 / 不会真实投递 /（演示）」等过期壳文案；能力未接通时写清**当前真实行为**（例如「加入本机发布队列」），不要假装或留假演示尾巴。

## 工作台标题

- `#doc-title` 须 `autocomplete="off"`，禁止依赖浏览器自动填充冒充「文档列表」。
- 切换文档必须来自内容库 `state.contents`（或等价 API 列表），不得用无关历史字符串。

## 相关原则（简）

- 嵌入式 API（Vite）加载 `@linggo/application` / 其依赖的 workspace 包 **一次**；改 application、formatter、domain、db 等后须 **rebuild 对应包并重启 Vite**，仅刷新页面不够。
- 导入结果文案须区分成功 / 部分完成 / 失败；全失败不得写「导入完成」。
- 本地 `remote_id`（`local:{projectId}:{path}`）随跨项目移动必须更新；勿只改 `project_id`。

## Clean-room / 社区借鉴：用思路，禁止另起炉灶

**教训（2026-08）：** 知乎块间距问题中，把 Wechatsync `compactHtml`（扩展内 **DOM TreeWalker**）「借鉴」成 Node 字符串按 `<pre>` 切开再压 `>\s+<`。测例只锁字符串相邻、文档却写成已对齐。用户指出：clean-room ≠ 不能碰社区思路；**能用社区控制流就用**，不要自己编不等价算法。

### 必须遵守

- **Clean-room** = MIT 下按参考的**行为/控制流**重写，不 vendor GPL 源码；**不是**「忽略参考、发明另一套」。
- 借鉴前先读 `references/` 里**真实实现位置**（知乎 compact 在 `content-processor.ts` TreeWalker，不在 `zhihu.ts` 里随便猜）。
- 社区用 DOM / 扩展侧预处理的，优先：**linkedom（或同等 DOM）复刻同一控制流**，或在有真实 DOM 的层做；禁止用「看起来差不多」的正则冒充等价。
- 处理顺序也要对齐参考（例：Wechatsync 是 **先 compact，再 removeEmptyLines**；反了会留下夹在空段之间的空白文本节点）。

### 自检

动手前问：参考实现的**执行环境**（浏览器 DOM vs Node 字符串）和**步骤顺序**我是否照做了？若否，禁止在 `REFERENCES.md` 写「已对齐」。

## 文档诚实：禁止把「未对齐」写成「已借鉴」

**教训（2026-08）：** `REFERENCES.md` copy log 曾把不等价的字符串 compact 登记为 wechatsync compactHtml 的 clean-room rewrite，造成后续代理默认「这块已对齐」继续在错误层打补丁——属于**严重误导**。

### 必须遵守

- copy log / ADR / 注释：**未通过行为契约或闸门测例前，不得写「已对齐 / clean-room rewrite 完成」**。
- 半成品必须标明 **`partial / incorrect`**，并写清差在哪（环境、算法、缺步骤）。
- 修正后追加新行说明纠正，不要默默改历史假装从未错。
- 详见 [`docs/REFERENCES.md`](docs/REFERENCES.md) Rules 4–5。

## 知乎投递 / formatter：禁止臆造产品行为

**教训（2026-08）：**

1. Mermaid 图渲染后把 fence 语言名写进 `alt` / `data-caption`（`"mermaid"`），知乎编辑区图下出现「mermaid」标题；旧测例甚至 **要求** `data-caption="mermaid"`，把错误测成正确。
2. 间距只靠字符串测例「绿了」就宣称修好，未验证 claim→扩展 PATCH→知乎编辑器观感；Vite 未重启时看起来又像没修好。

### 必须遵守

- **禁止**用 fence 语言名、占位符、技术枚举当用户可见图注/标题；无真实标题时 **caption/alt 留空**（不要猜一个通用名）。
- 知乎相关改动须保留/补充闸门测例（`packages/formatter`：`zhihu-publish-gates` 等）：至少覆盖 **无 mermaid/graphviz 图注**、**p/pre/h3 交界无多余空白文本节点**；禁止再写「必须带 mermaid caption」类断言。
- 验收以 **投递链路真实行为** 为准，不以「我猜 Draft 会怎样」或仅字符串相邻代替。
- 扩展是 thin transport（ADR-0003）：MD→HTML / Mermaid 在 `@linggo/formatter`；但 **DOM 级 preprocess 规则**须与社区同控制流（见 `shared/dom-preprocess.ts`），不要再发明第三套 compact。

## 改完代码必须自动收尾（rebuild + 重启以应用）

**教训（2026-08）：** 改了 `@linggo/formatter` / `@linggo/application` 后只改源码、不 rebuild、不重启 Vite，用户按「已修复」去验证，编辑器仍是旧行为，造成「老修不好」的假象。用户明确要求：**收尾工作由代理自动做**，不要只口头提醒用户。

### 必须遵守

改完并准备让用户验证（或宣称已修好）之前，代理须**自己执行**适用收尾，不得只说「请你 rebuild / 重启」：

| 改动范围 | 必须做的收尾 |
|----------|----------------|
| `packages/formatter` | `pnpm --filter @linggo/formatter build`（及必要 test） |
| `packages/application` / `domain` / `db` / `queue` 等被 Vite embedded-api 加载的包 | 对应 `pnpm --filter <pkg> build` |
| 上述任一 + 本地 `pnpm dev` / Vite `:5173` 在跑 | **重启 Vite**（停掉占用 5173 的进程，再 `pnpm --filter @linggo/web dev` 或仓库约定的 `pnpm dev`） |
| `apps/extension` | 跑 `pnpm --filter @linggo/extension test`；提醒用户在 `chrome://extensions` **重新加载**扩展（扩展无本机 rebuild 热更）；若本轮同时改了 API/formatter，仍须先完成上表 rebuild+Vite 重启 |

## 扩展平台管理（Agent）

平台适配器唯一注册表：`apps/extension/platforms/registry.js`。新增平台按 [`apps/extension/AGENTS.md`](apps/extension/AGENTS.md) 检查清单：适配器文件 → 注册 → `manifest` host_permissions → bump version → **跑 extension test** → 提醒用户重载扩展。勿在 `popup.js` 硬编码平台列表。块注释里禁止写字面量 `*/*`（会弄挂 SW）。

- 浏览器硬刷新 **不能**替代 Vite 重启（embedded-api 启动时 load 一次）。
- 收尾完成后在回复里用一句话写明已执行的命令（例如「已 rebuild formatter 并重启 5173」），便于核对。

### 自检

若用户接下来要在知乎/发布中心验证，问自己：当前 5173 进程是否已加载**本轮**的 dist？若不确定，先重启再回答「可以验」。

## BestEffort：扩展是状态 SoT；禁假绿测例（2026-08）

**教训（2026-08 博客园联调）：**

1. 侧栏读昵称标「可用」，写接口却返回「您没有开通博客」→ 扩展绿灯、发布中心红字；用户要求检测与短提示在扩展完成，平台只消费扩展回报。
2. 代理多次**自造**社区没有的预检（`api/user`「写会话未就绪」），又用 SPA 壳 / **空标题**探测，把「标题不能为空」误判成已开通 → 假「可用」。单测 mock 理想路径，**未锁 live fixture**，绿测掩护回归。
3. 已识别的业务 `errors[]` 被包装成「HTTP 403 / DNR Origin/XSRF」技术话术；账号未开通本是业务事实，却被当成传输层玄学反复改。
4. 根因确认是账号侧时仍大面积改适配器，范围失控。

### 必须遵守

- **职责切分**：浏览器登录 / 未开通博客 / 去登录·去开通 → **扩展** `checkAuth` + 侧栏；Linggo 发布中心只展示 `complete` 的 `error`（可产品向润色），**禁止**再实现第二套登录/开通判定或猜 CSRF。
- **三问分开**：登录 / 写门禁硬负向 / 投递结果 — 勿压成一个 `ok`。侧栏「可用」= 登录且无 `need_blog`/`need_reload`；灰区（未知 4xx / 无 XSRF / 超时）乐观 ready + PAT UI，**禁止**「待确认/打开后台」；写 401→需登录；DNR 失效→需重载；Deliver 仍 fail-closed。
- **失败不自动重试**：BestEffort `complete({ ok:false })` / claim 准备失败 → outbox **`permanent: true`**，禁止退避再入队或设置开关回潮。失败有业务原因，须定位后由用户点「重试」；自动连发易被平台当恶意行为限流/封禁。
- **控制流跟社区**：先读 `references/` 真实顺序再 clean-room；禁止发明预检（含 deliver 路径打 `api/user`）。写探测与 deliver 共用写客户端/判定函数。
- **每个用户可见状态 / 每次修 bug 都要有测例**：live fixture + UI 映射；禁止「任意 4xx=成功」或 `hits >= 0` 空断言；e2e 锁**当前**产品错误句。
- **文案**：先解析 `errors[]`，产品短句 + 行动；禁止业务错误套 DNR/XSRF 外壳。
- **范围**：根因是账号/业务配置时，只做检测呈现与必要文案；结构债按扩展 AGENTS 改，勿借机无关发散。
- **验收**：桥版本号 = 本轮扩展 `VERSION`（用户已重载）；侧栏状态与已知业务事实一致。

细则与检查清单：[`apps/extension/AGENTS.md`](apps/extension/AGENTS.md)「BestEffort 状态与探测」。

### 自检

发布中心失败而侧栏仍「可用」时：先问扩展探测是否与写接口同一门闸、对应 fixture 测例是否存在——不要先改 API 白名单或猜网络。

## 改完收口：禁死代码、禁旧兼容叠轨（2026-08）

**教训（2026-08 PAT / deliver-session / 幂等键）：** 新路径落地后常留下「旧格式注释 + 弱 fallback + 双字段 + 死选项 + Plan 冻结旧 VERSION」。绿测仍过，但后续代理会按旧注释把 bug 改回去（例：`clientDeliveryKey` 已是 `jobId:attempts:outboxId`，注释与 `|| jobId` 回退仍教碰撞面）。清理比一开始写对更贵。

### 必须遵守（新能力 / 替换路径时）

1. **同 PR 删旧路径**  
   新入口（函数 / 字段 / 探测 / 键格式）接上后，旧调用、旧参数（如已无调用方的 `enrichApiUser: false`）、未消费的常量 / barrel 导出、类型幽灵（如已删的 `ensureTransport` 钩子）**当场删**，勿「先兼容一轮」。

2. **一条产品信号只留一处**  
   - Wire / claim / complete：只发消费者真正读取的字段。内部 resolver 可用辅助布尔，**不要**再塞进 claim（例：claim 只留 `deliveryNote`，勿平行 `degradedFromPublish`）。  
   - UI CTA：共用 `actionLabel` / `actionUrl`（或等价一对），禁止 `credentialAction*` 与 `action*` 双写再 fallback。  
   - 文案常量：要么 popup/UI 读常量，要么删常量只留一处字符串——禁止 barrel 导出空转。

3. **禁止「软兼容」盖住合同**  
   - 必填契约（如 `clientDeliveryKey`、`checkSession`）→ **fail-closed**，禁止 `|| jobId` / 缺省 skip 假装成功。  
   - Fallback 仅当产品仍明确支持旧客户端；否则删掉并改测例锁「缺了就失败」。

4. **注释 / Plan / PRODUCT 与代码同次改**  
   - 键格式、文件路径、桥 VERSION：**代码改了就改文档**；Plan 可写「落地于 0.7.x」，当前行为以 `manifest` / 源码为准，禁止验收清单永久钉死旧版本号当「仍是现状」。  
   - `REFERENCES.md` / Plan 里已删文件路径（如 `header-rules.js`）必须改到新位置或标明 retired。  
   - **平台特性 / 能力面变动**另见下节「平台特性变更：同轮更新文档」——不得只改代码留过期 Plan。

5. **双 SoT 只保留有理由的**  
   允许：Node claim 的 FEATURES JSON ↔ 扩展 `capabilities`（有对账测例）。  
   禁止：无对账的平行派生（UI 同时读 `capabilities` 与已派生的 `features` 做同一判断；两套同义产品句无锁测）。

6. **替换探测 / 会话后扫调用图**  
   例：deliver 改走 `checkSession` 后，旧 `probeX(..., { light: true })` 选项若无调用方 → 删选项，勿留死分支。用 `rg` 确认符号引用数；测例锁「deliver 不调 sidebar 级探测」。

### 自检（宣称完成前）

- [ ] 本轮新增的符号，旧同义符号是否已无引用？  
- [ ] claim/complete/UI 是否只消费一个字段表达同一事实？  
- [ ] 是否存在「为了保险」的 `||` 回退会破坏新合同？  
- [ ] 注释 / e2e 断言 / Plan 是否仍写旧格式或旧 VERSION？  
- [ ] 扩展改动是否 bump VERSION，且文档不把旧桥号写成当前唯一真相？  
- [ ] 平台能力 / 行为是否已同步 PRODUCT / 相关 Plan（见下节）？

扩展侧补充清单见 [`apps/extension/AGENTS.md`](apps/extension/AGENTS.md)「改完收口」。

## 平台特性变更：同轮更新文档

**教训（2026-08）：** 适配器 `capabilities` / claim 合同 / 失败策略（如禁自动重试、掘金必填分类、侧栏灰区乐观 ready）已改，文档仍写旧现状 → 后续代理按过期 Plan/PRODUCT 实现或验收，绿测也挡不住产品叙事分叉。

### 触发（任一即须同步文档）

- 扩展 `capabilities` / `features`（draft、publish、taxonomy、media、transport…）
- Application `best-effort-capabilities` / FEATURES JSON 与扩展对账面
- 侧栏 Auth / UI 状态语义（可用、需登录、未开通、PAT、需重载等）
- claim / complete / 降级 / 幂等键 / BestEffort 失败是否 permanent
- 产品向错误句、支持平台列表、设置项（增删改）
- 某平台「已支持 / 仅草稿 / 未接线」的对外表述

### 必须遵守

- **同轮改文档**：与代码同一变更集内更新；禁止「代码先合、文档以后再说」。宣称完成前文档须反映**当前**行为。
- **按影响面选文件**（有则改，无则跳过；半成品标 `partial` / changelog 行，勿写「已对齐」假完成）：

| 变动性质 | 优先更新 |
|----------|----------|
| 用户可见能力、失败策略、生命周期 | [`docs/PRODUCT.md`](docs/PRODUCT.md)、必要时 [`README.md`](README.md) / [`docs/VISION.md`](docs/VISION.md) |
| 单平台行为、人工验收、已知坑 | `docs/plans/<platform>-*.md`（如 `juejin-besteffort-parity.md`、`cnblogs-openapi-pat-publish.md`） |
| 分类 / 专栏 / 跨平台 taxonomy | [`docs/plans/project-platform-taxonomy.md`](docs/plans/project-platform-taxonomy.md) |
| 运行时合同、降级、outbox | [`docs/plans/platform-adapter-runtime.md`](docs/plans/platform-adapter-runtime.md) |
| 测约最低覆盖 | [`docs/plans/platform-testing.md`](docs/plans/platform-testing.md) |
| 社区对照 / copy log | [`docs/REFERENCES.md`](docs/REFERENCES.md)（未对齐勿写已对齐） |
| Agent 操作约定 | 根 [`AGENTS.md`](AGENTS.md)、[`apps/extension/AGENTS.md`](apps/extension/AGENTS.md) |
| HTTP / Agent 表面 | [`docs/AGENT_SURFACE.md`](docs/AGENT_SURFACE.md)（若对外契约变） |

- **删能力 = 删/改文案**：从「已支持」撤下或改为真实边界；Plan 验收清单里钉死的旧 VERSION / 旧产品句一并改掉或标明 superseded。
- **新平台 / 升级接线**：检查清单最后一步包含文档同步（见扩展 `AGENTS.md`）。

### 自检

动手前：这次改的是能力面还是纯内部重构？若用户/下一代理会按文档理解「平台能做什么」，就必须改文档。  
宣称完成前：对旧行为关键词（如已退役的「待确认」「自动重试」）在 `docs/` 与 `AGENTS.md` 扫一眼，不得仍写成现状。

## 文档索引

- 产品与原理：[`README.md`](README.md)、[`docs/PRODUCT.md`](docs/PRODUCT.md)、[`docs/VISION.md`](docs/VISION.md)
- Agent / HTTP 表面：[`docs/AGENT_SURFACE.md`](docs/AGENT_SURFACE.md)
- 参考仓与 copy log：[`docs/REFERENCES.md`](docs/REFERENCES.md)
- 平台 Plans：[`docs/plans/`](docs/plans/)（runtime / testing / taxonomy / 各平台 parity）
