# Linggo 扩展 — Agent 操作指南

Chrome/Edge MV3 侧边栏桥：连接本机 Linggo、探测平台登录、认领并投递 BestEffort 任务。

## 目录约定

```
apps/extension/
  background.js          # SW 编排：API / claim / messaging（勿塞平台细节）
  popup.html / popup.js  # 侧边栏 UI（只渲染 registry 结果）
  icons/platforms/<id>.{ico,png}  # 侧栏品牌图标（用社区/站点 favicon，禁止自编单字）
  platforms/
    types.js             # JSDoc 契约（DeliverJob / features / MediaProvider）
    registry.js          # ★ 唯一注册表（增删平台只改这里 + 适配器文件）
    shared/              # probe · capabilities · transport · deliver-prepare · auth-ui · linggo-api
    media/               # rewrite.js + apply.js + MediaProvider（含 juejin-imagex/）；勿把图床堆进各 index.js
    planned.js           # 未接线占位
    zhihu/ · csdn/ · juejin/{index,write,errors,constants,categories} · jianshu/ · cnblogs/{…} · …
  manifest.json          # host_permissions 必须覆盖适配器声明
```

## 新增 / 升级平台（检查清单）

1. **新建** `platforms/<id>/index.js`，导出**瘦** `PlatformAdapter`：
   - 必填：`id` `name` `color` `loginUrl` `authMode` `capabilities` `hostPermissions`
   - **图标**：同轮下载站点 favicon 到 `icons/platforms/`，并登记 `shared/platform-icons.js`（优先对照 Wechatsync adapter 的 `icon` URL；禁止自编几何占位）
   - `authMode: "browser"` → 实现 `checkAuth()`
   - 可投递 → 实现 `deliver(job)`，并把 `draft`/`publish` 写入 `capabilities`
   - 需要 DNR → 在 `shared/transport.js` 增加 `TransportSpec`，适配器只声明 `transportSpecId`（checkAuth/写门禁可直接 `ensureTransportSpec`；勿再挂 `ensureTransport` 钩子）
   - 需要图床 → 在 `platforms/media/` 实现 `MediaProvider`，用 `media/rewrite.js` 做 md/html 扫描替换（软失败），适配器经 `prepareDeliverMedia(this, …)` 调用并只声明 `mediaProviderId`（**禁止**把 OBS/ImageX/AWS 堆进 `index.js`，禁止再抄一套扫描循环）
   - `features.taxonomy: true` = deliver **会读** `job.taxonomy`；claim 填表按平台渐进（简书 notebook；掘金 category/column）
   - 同步 `packages/application/src/best-effort-capabilities.ts` 的 draft/publish 能力（claim 降级用）
2. **注册**：在 `platforms/registry.js` 的 `PLATFORMS` 数组插入（顺序=侧边栏顺序）；若从 `planned.js` 提升，先删占位。
3. **权限**：把该适配器的 `hostPermissions` **原样**写入 `manifest.json`；需要读 Cookie 时加 `"cookies"`。
4. **版本**：bump `manifest.json` + `background.js` 的 `VERSION`。
5. **验证**：扩展页重新加载 → 侧边栏刷新 → 该行显示「可用 / 需登录」，不再是「未检测」。
6. **诚实**：未实现 `deliver` 时不要把平台写进产品「已支持发布」文案；`capabilities` 只写已有能力。
7. **写接口 CSRF**：Origin/Referer 用 `shared/transport.js` 的 declarativeNetRequest（`initiatorDomains=扩展 id`）；仅在 `fetch` options 里写 Origin **不够**。
8. **侧栏状态 = 扩展 SoT**：`checkAuth` 决定「可用 / 需登录 / 未开通…」；「仅草稿」看 **capability 无 publish** 或 **runtime `publishCredentialStatus===none`**（勿只靠 `!caps.includes("publish")`——博客园有 publish 能力但未配 PAT）。Linggo 任务查询接口只消费 `complete` 回报，不得另造登录/开通判定。
9. **测约**：遵守 [`docs/plans/platform-testing.md`](../../docs/plans/platform-testing.md)；运行时合同见 [`docs/plans/platform-adapter-runtime.md`](../../docs/plans/platform-adapter-runtime.md)。
10. **投递幂等键**：claim 发 `clientDeliveryKey = jobId:attempts:outboxId`（含 outbox，避免同 attempts 重新推送撞 SW 内存 guard）；重新推送勿把 attempts 清零。
11. **deliver ≠ checkAuth**：投递用 `checkSession()` + `assertDeliverSession`（cookie / 单次轻探测）；侧栏 nick / 写门闸 / 双 DNR 只放 `checkAuth`。`fetch*WithCreds` 投递路径可带 `timeoutMs`。
12. **文档同轮更新**：`capabilities` / 侧栏语义 / 产品错误句 / 支持边界一变，立刻按根 [`AGENTS.md`](../../AGENTS.md)「平台特性变更：同轮更新文档」改 `PRODUCT` / 对应 Plan / `REFERENCES`（勿只 bump VERSION）。

## 掘金短清单（J1–J5）

- `transportSpecId: "juejin"`（`api.juejin.cn` + `imagex.bytedanceapi.com` DNR）；缺 DNR → `need_reload` / fail-fast 产品句
- **所有** `api.juejin.cn` 调用经 `juejinApiUrl`（必带 `aid=2608`）；裸 `/user/get` → `err_no=2 参数错误`，禁止当成「需登录」
- `mediaProviderId: "juejin-imagex"`；软失败保留原链 → `warnings`
- `capabilities`: draft + publish；`features.taxonomy: true`
- 分类列表：`listJuejinCategories` → `tag_api/v1/query_category_briefs`（扩展钩子；映射由 API 配置 ID）
- 产品句在 `juejin/constants.js`；claim/complete e2e：`packages/application/src/juejin-extension-e2e.test.ts`
- 无映射：`category_id:"0"` / 空专栏；禁止假绿「已归栏」
- 人工清单仍 open：侧栏昵称、草稿/直发、图床、分类粘贴（见 `docs/plans/juejin-besteffort-parity.md` §8）

## 消息面（popup ↔ SW）

| type | 用途 |
|------|------|
| `list-platforms` | UI meta（无函数） |
| `check-auth-all` | 并行探测 → `{ states: Record<id, UiPlatformState> }`（SW 内已映射） |
| `check-platform` | 单平台 → `{ ok, state: UiPlatformState }`（**popup 不得再 map AuthResult**） |
| `connect-now` / `tick-now` | Linggo 连接 / 认领 |
| `get-status` / `set-api` | API base 与心跳状态 |
| `get-cnblogs-pat-status` / `set-cnblogs-pat` | 博客园 OpenAPI PAT（只存扩展；不探活） |
| `get-delivery-log` | 投递阶段时间线（也 flush 到 `data/extension-delivery.log`） |

适配器声明 `transportSpecId`；由 `registry.ensureAllTransports` 在 SW 启动时调用，**禁止**在 `background.js` 硬编码平台 DNR。SW `runPublishJob` 会按 features 降级并套 `delivery-guard`。

## 禁止

- 在 `popup.js` 硬编码平台列表或伪造「可用」状态
- 从 `references/wechatsync` 拷贝 GPL 源码进本目录（可对照行为，clean-room 重写）
- 在扩展里做 MD→HTML / Mermaid（那是 `@linggo/formatter`）
- 在块注释里写字面量 `*/*`（会提前结束注释，SW 整模块解析失败 → 侧边栏永远「正在连接」）。Accept 用运行时拼接。
- **禁止自造社区没有的预检门禁**（例：deliver 前硬查 `api/user` 并报「写会话未就绪」），导致侧栏「可用」与投递失败互相打架。

## BestEffort 状态与探测（深刻教训 · 2026-08 博客园）

**事实链：**

1. 侧栏用读侧 HTML/昵称标「可用」，投递却在写接口失败 → 用户看见扩展绿灯、任务查询接口红字。
2. 代理一度**发明** `i.cnblogs.com/api/user` 预检（社区 Wechatsync 控制流没有），造成假失败；后又用 `posts/edit` SPA 壳或**空标题**探测，接口只回「标题不能为空」却被当成「已开通」→ 假「可用」。
3. 真实业务体是 `{"errors":["您没有开启博客！"],"type":2}`，却被包装成「HTTP 403 / DNR Origin/XSRF」技术话术。
4. 单测 mock 了理想路径 / 自造门禁，**没有锁住 live fixture 与侧栏 UI 映射**，绿测例掩护了线上回归。账号未开通本是业务事实，检测与文案应在扩展侧诚实呈现，而不是在平台层猜 CSRF。

### 必须遵守

#### A. 职责：扩展检测，平台只消费

- **浏览器侧能力状态**（登录、未开通博客、去登录/去开通）由扩展 `checkAuth` + 侧栏渲染负责。
- Linggo API **不得**平行实现一套「是否登录/是否开通」；失败文案以扩展 `complete({ ok:false, error })` 为准（透传或轻度产品包装），禁止再猜 DNR/XSRF/会话过期盖住 `errors[]`。
- 用户可见的短提示与行动按钮放在扩展平台行右侧（红框区），不要指望用户先读任务查询接口技术堆栈。

#### B. 「可用」的含义（draft 平台）— 三问勿压成一个 ok

| 问题 | 谁负责 | 失败形态 |
|------|--------|----------|
| 是否登录（identity） | `checkAuth` 读侧 / cookie | `need_login` |
| 写门闸（硬负向） | 与 deliver **同一写门闸**的探测 | `need_blog` / `need_reload` → UI `need_setup`；`need_login` |
| 投递是否成功 | `deliver` → `complete` | 产品向 `error` 字符串 |

- **侧栏「可用」硬条件** = identity 过 + 写门闸无硬负向（`need_blog` / `need_login` / `need_reload`）。不是「首页看得到昵称」。
- 读侧 HTML / SPA 壳**不足以**单独标 `opened`；`interpret*` 正信号仅白名单校验错误或 `ok && id`。
- 写探测灰区（无 XSRF / 超时 / `unknown` 4xx）→ **乐观 `ready`**，进入 PAT 态（仅草稿+配置令牌）；**禁止**再造「待确认 / 打开后台」UI。Deliver 仍 fail-closed。
- `need_blog` →「未开通」+「去开通」；`need_reload` →「需重载」+「打开扩展页」；写探测 **401 → need_login**。
- AuthResult→UI **只在 SW/registry**（`authResultToUiState`）；popup 只渲染 `UiPlatformState`（摘要用 `setupKind` 区分未开通/需重载/探测受阻/网络异常）。
- **`AuthResult.code` 前缀**：`need_*` 业务门禁；`probe_*` 探测层失败（`probe_blocked` / `probe_network`）；**禁止** `publish_*` / 投递错误进 AuthResult。`setupKind` **仅展示**，业务断言用 `code`。
- 侧栏写探测与 deliver **同一 POST 形状**；探测标题带 `[Linggo]` 前缀便于识别残留草稿。
- 博客园 `checkAuth` **必然慢于**知乎/CSDN（多一次写门禁 POST）；墙钟应 ≈ `max(身份, 写门闸)`（身份∥写门闸；cookie XSRF∥`posts/edit`），**禁止**为提速拿掉写门禁或改回「看昵称即可用」。

#### C. 探测载荷与社区控制流

- 先对照 `references/` 社区适配器的**真实顺序**（博客园：DNR Origin/Referer → 原始 XSRF cookie → `POST /api/posts`）；clean-room 复刻行为，不 vendor GPL。
- 写能力探测必须使用**能触发业务门闸**的载荷（非空 title/body 等）。  
  **禁止**：用空标题探测，再把「标题不能为空」解释成 `opened`。
- `interpret*`：**禁止**把「任意 / 未知 4xx」标成 `opened`（空标题 / 未知 4xx → `unknown`）。侧栏把 `unknown` **映射为乐观 `ready`**（PAT UI），勿与「已确认开通」混为一谈。
- 决策逻辑抽成纯函数（如 `interpretCnblogsBlogProbeResponse`），用 **live 响应 fixture** 单测锁死。
- deliver **不要**重跑副作用写探测；共用 `postCnblogsDraft` / 判定函数即可。
- deliver **禁止**调用 `i.cnblogs.com/api/user`（侧栏 nick enrichment 可以；测例须 `apiUserHits === 0`，禁止 `>= 0` 空断言）。
- DNR 未装好 → deliver **fail-fast** 产品句（重载扩展），不要 silent continue 再猜 403。

#### D. 错误文案

- 优先解析写接口 JSON `errors[]` / `message`，产品向短句 + 行动（例：未开通 → 前往申请开通）。
- **禁止**把已识别的业务错误包装成 HTTP/DNR/XSRF/堆栈；技术细节可打 `console`，不要进任务查询接口主文案。
- e2e / fixture 必须使用**当前**产品句（如 `CNBLOGS_MSG_BLOG_NOT_OPENED`），禁止锁已退役的 DNR/XSRF 技术文案。

#### E. 测试：每个特性 / 每次修 bug 都要有保护

改 `platforms/**` 后必须 `pnpm --filter @linggo/extension test`。另须满足：

| 要保护的行为 | 最低测例要求 |
|--------------|----------------|
| 侧栏状态文案 | `AuthResult → authResultToUiState`（未开通→去开通；需重载→打开扩展页；**无**待确认/打开后台；未开通 fixture 不得「可用」） |
| 写门闸探测 | **live** 失败体；空标题 ⇒ interpret=`unknown`（≠opened）；未知 4xx ⇒ 侧栏乐观 ready + PAT，非待确认 |
| deliver 契约 | mock 成功 + 业务 403 产品句；`apiUserHits === 0`；源码锁无「写会话未就绪」 |
| 连接发现 | `linggo-api`：`:3000` HTTP 500 不得当连接成功 |
| 注册表/SW | `registry.test.js` 真 import；`need_setup` 在允许 kind 内 |

- **禁止假绿**：只测 happy path、只测自造门禁、或断言「任意 4xx = 成功」、或 `hits >= 0`。
- 修 bug 时：**先写（或先补）会失败的测例复现旧逻辑，再改代码让其变绿。**
- 联调/e2e：claim + complete；失败 error 与扩展**当前**产品句一致。
- **禁止 BestEffort 失败自动重入队**（application `queue.fail(..., { permanent: true })`）；测例锁 outbox `processed_at`；任务查询接口仅手动「重试」。勿再加 auto-retry 设置开关。

#### F. 版本与验收

- bump `manifest.json` + `background.js` 的 `VERSION`；用户未重载 = 旧 SW。
- 宣称修好前自检：任务查询接口「桥已连接 vX」= 本轮 VERSION，且侧栏状态与已知业务事实一致（未开通不能仍「可用」）。

### 自检（动手前）

1. 社区参考有没有这一步？没有 → 不要发明预检。  
2. 我的探测是否与 deliver **同一门闸**？空标题/SPA 壳是否会被误判？  
3. 这个用户可见状态（可用/未开通/去开通）有没有测例 + live fixture？  
4. 失败文案用户能不能直接行动？是否还在说 DNR/XSRF？  
5. 根因若是账号/业务（未开通博客），是否只做了必要的检测与文案，而没有借机叠一堆无关重构？

## 测试命令

```bash
pnpm --filter @linggo/extension test
```

`platforms/registry.test.js` 会真正 `import` 注册表与 `sign.js`，防止「注释弄挂 SW」静默破坏。

## 改完收口（禁死代码叠轨）

与仓库根 [`AGENTS.md`](../../AGENTS.md)「改完收口」同原则；扩展常见坑：

| 落地了… | 立刻删 / 改 |
|---------|-------------|
| 新 `checkSession` / 轻探测 | deliver 内旧 `checkAuth` / `enrichApiUser:false` / 无调用方的探测选项 |
| 新 claim 键格式 | `publish-runtime` 的 `jobId`/`outboxId` 回退；注释与 Plan 里的旧 `jobId:attempts` |
| 新 UI 字段（PAT CTA 等） | 平行的 `credentialAction*`；popup 双读 caps+features 做同一判断 |
| 新常量文案 | barrel 导出但 popup 硬编码副本；或常量从未被读 |
| 删掉的钩子 / 文件 | `types.js` 幽灵属性；`REFERENCES` / Plan 旧路径 |
| 新 VERSION | Plan/PRODUCT 勿把落地桥号写成「当前唯一」而不标注已递增 |
| 能力 / 行为变更 | 过期 Plan 验收句、PRODUCT「已支持」表、REFERENCES 假「已对齐」 |

宣称完成前：`rg` 旧符号引用为 0；`pnpm --filter @linggo/extension test`；bump `VERSION`；**文档已同步当前能力面**。

## 改完收尾

扩展无打包热更新：提醒用户在 `chrome://extensions` **重新加载**，并确认任务查询接口桥版本已是本轮号。若同轮改了 API/formatter，仍按仓库根 `AGENTS.md` rebuild + 重启 API/Worker。
