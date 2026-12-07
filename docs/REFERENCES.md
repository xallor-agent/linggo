# Reference repositories

Read-only clones live under `references/` (gitignored). Product code must **never** import from that directory.

Pin SHAs after first successful `scripts/clone-references.ps1`. Update this table when you re-pin.

## Clone set

| Dir | URL | Default branch | Pin SHA | License (see LICENSE_AUDIT) | Study for | Do not |
|-----|-----|----------------|---------|------------------------------|-----------|--------|
| `ai-auto-publisher` | https://github.com/yupeng0512/ai-auto-publisher | main | `8bb85b4344bc40b68858f6a4fc61cb3dced73e09` | verify on clone | Job status, dedup, retry shapes | Copy as runtime dep without audit |
| `elog` | https://github.com/LetTTGACO/elog | master | `232e201d81892627e9ae56a9062305d615c6c636` | verify on clone | Doc export / front-matter | Treat as live sync engine |
| `wechatsync` | https://github.com/wechatsync/Wechatsync | v2 | `a98e42865387285afcc027c61836488748f3b30f` | GPL-3.0 | Draft API call order, platform quirks | Vendor source into MIT packages |
| `multi-publisher` | https://github.com/xwh5/multi-publisher | main | _(clone when needed)_ | verify | Playwright login/cookie flows | Bundle browser farm in Cloud |
| `openclaw` | https://github.com/openclaw/openclaw | main | _(clone when needed)_ | verify | Notify / channel patterns only | Use as SSOT / cron / state machine |
| `pipepost` | https://github.com/DenSul/pipepost | main | _(clone when needed)_ | verify | Pipeline step naming | Import whole pipeline |

## 公众号文章管理参考（2026-12-07）

- baoyu-skills（MIT），SHA `bf1ff076e25f8da4a339eb1c8cf03361fea5ea4c`：实际阅读 `skills/baoyu-post-to-wechat/scripts/wechat-api.ts`、`wechat-image-processor.ts`。
- WxJava（Apache-2.0），SHA `d9bd1bc136142641d1bdedb91f1e186c974375a9`：实际阅读 Draft/FreePublish/MassMessage ServiceImpl。
- 具体映射、差异和测试见 [公众号社区对照](plans/wechat-community-parity.md)。未引入参考目录运行时依赖，不宣称图片处理全面对齐。

## Copy log

Record each rewrite:

| Date | Source path | Target path | Rewrite? | Attribution |
|------|-------------|-------------|----------|-------------|
| 2026-07-12 | ai-auto-publisher (job/status concepts) | packages/application + packages/queue | rewrite | ideas only |
| 2026-07-12 | wechatsync (behavior) | packages/publisher ZhihuRunnerPublisher | clean-room stub | no GPL source copied |
| 2026-08-03 | wechatsync weixin (inline CSS, strip external links, latex→codecogs, section wrap) | packages/formatter/src/platforms/wechat | clean-room rewrite | no GPL source; no juice dep |
| 2026-08-03 | wechatsync csdn (markdown outputFormat for md editor) | packages/formatter/src/platforms/csdn | clean-room rewrite | preview HTML derived from prepared markdown |
| 2026-08-04 | wechatsync csdn (HMAC sign + saveArticle draft) + community publish fields (status/pubStatus) | apps/extension/platforms/csdn | clean-room rewrite | Draft=`status:2,pubStatus:draft`; publish=`status:0,pubStatus:publish` (same endpoint; upstream Wechatsync adapter hardcodes draft; publish toggle from common CSDN blog tooling / acedata). No GPL source vendored. |
| 2026-08-04 | wechatsync juejin (CSRF + article_draft/create) + community article/publish | apps/extension/platforms/juejin | clean-room rewrite | Upstream draft-only; publish via `content_api/v1/article/publish` from community tooling. No GPL vendored. |
| 2026-08-08 | wechatsync juejin ImageX control flow (gen_token→Apply→TOS CRC32→Commit→get_img_url) + AWS SigV4 / IEEE CRC32 public algos | apps/extension/platforms/media/juejin-imagex/* | clean-room rewrite | Behavior/constants from editor traffic; **no GPL source copied**. Adapter only sets `mediaProviderId`. |
| 2026-08-08 | wechatsync juejin `getCategories` → `tag_api/v1/query_category_briefs` | apps/extension/platforms/juejin/categories.js | clean-room rewrite | Parse `{category_id, category_name}`; Web mapping is paste-ID (T2), list not wired to dropdown yet. |
| 2026-08-04 | wechatsync cnblogs draft protocol (XSRF + POST /api/posts markdown) | apps/extension/platforms/cnblogs + packages formatter/publisher | clean-room rewrite | no GPL source |
| 2026-08-06 | wechatsync cnblogs DNR Origin/Referer for i.cnblogs.com write (403 antiforgery) | apps/extension/platforms/shared/transport.js (`cnblogs` TransportSpec) + cnblogs deliver | clean-room rewrite | behavior only; no GPL vendored. Lesson: checkAuth via account HTML ≠ write-ready; platform job error text must stay extension complete SoT. (header-rules.js retired → transport.js) |
| 2026-08-06 | wechatsync cnblogs publish order: DNR → raw XSRF cookie → POST (no api/user gate; no decodeURIComponent) | apps/extension/platforms/cnblogs | clean-room rewrite | Invented `i.cnblogs.com/api/user` deliver preflight removed; deliver must keep `apiUserHits===0`. |
| 2026-08-06 | cnblogs write-ready: shared postDraft + whitelist validation / inconclusive≠可用 | apps/extension/platforms/cnblogs | clean-room | **Superseded 2026-08-08**: interpret still rejects unknown 4xx as `opened`; sidebar maps gray/`unknown` → optimistic ready + PAT（retired「待确认」UI）. HTML hints never sole `opened`; DNR fail-fast. |
| 2026-08-08 | cnblogs: retire sidebar inconclusive/「待确认」; gray write-gate → ready + PAT | apps/extension/platforms/cnblogs + shared/auth-ui | product cleanup | Hard stops only need_blog / need_login / need_reload; deliver remains fail-closed. |
| 2026-08-08 | cnblogs official OpenAPI PAT publish (`i.cnblogs.com/openapi/v1/posts` + Authorization-Type:pat) | apps/extension/platforms/cnblogs/{openapi,pat,delivery}.js | official docs rewrite | Token only in extension storage; no save-time probe posts; Cookie draft path unchanged. |
| 2026-08-04 | xhs login probe (`/api/sns/web/v2/user/me` guest flag) | apps/extension/platforms/xiaohongshu | partial | Deliver not wired: Wechatsync xhs adapter private (ProseMirror + signing); public tools are Playwright/CDP, not thin API transport. |
| 2026-08-08 | xhs edith `user/me` | apps/extension/platforms/xiaohongshu | detect-only | **Private endpoint**; login detection only; no publish dependency; may break without notice. 403→probe_blocked. |
| 2026-08-08 | **live** creator 写长文→发布：`long_text/*`（summary/template/article/images）→ `media/v1/upload/creator/permit` + ros-upload PUT → `POST edith…/web_api/sns/v2/note`（`common.type=normal` + `image_info`） | docs/plans/xiaohongshu-besteffort-capture.md | research / partial | 长文落地为**图文笔记**（长文渲成图再 `v2/note`），不是 MD 草稿箱。本轮**未观察到**独立 draft API。反爬：`as…/sec/v1/scripting`；XHR 签名头未在钩子里稳定露出。**尚未**接线 deliver（勿假绿）。 |
| 2026-08-08 | toutiao `get_media_info` (community getMetaData shape) | apps/extension/platforms/toutiao | detect-only | Clean-room **detect**; HTML challenge→probe_blocked; never catch→need_login. |
| 2026-08-08 | wechatsync official **docs/toturial.md** ToutiaoAdapter (warm publish page → POST `mp/agw/article/publish` form save:0 → pgc_id draftLink) | apps/extension/platforms/toutiao/{write,index}.js | clean-room rewrite | Draft path. Image upload documented; v1 empty covers. |
| 2026-08-08 | **live** mp.toutiao.com graphic publish: same `article/publish` with `save:1` + `entrance=main` + `pgc_id` → `提交成功` (autosave remains `save:0`/`保存成功`) | apps/extension/platforms/toutiao/{write,index}.js | live capture rewrite | Wire publish after draft. Query may include `aid=1231` / `_signature` — signature not generated in extension; challenge → product error, never fake published. Covers: `draft_form_data.coverType=1` + `pgc_feed_covers=[]` as captured. |
| 2026-08-08 | wechatsync adapter `icon` favicon URLs (zhihu/csdn/juejin/cnblogs/weixin/bilibili + site favicons for xhs/toutiao) | apps/extension/icons/platforms/* + platforms/shared/platform-icons.js | asset download | **Not** inventing glyphs; binary favicons only (no GPL JS). Private-adapter icons unavailable → public site favicon. |
| 2026-08-03 | wechatsync zhihu (style strip / empty blocks / compactHtml **intent**) | packages/formatter zhihu-html | **partial / incorrect first pass** | First pass used string chunk-split “compact” and claimed alignment; **not** TreeWalker-equivalent. Corrected 2026-08-03 evening: linkedom DOM TreeWalker + empty-block rules in `shared/dom-preprocess.ts`. Mermaid `alt/data-caption="mermaid"` was a product bug (fence lang ≠ caption); fixed to empty. |
| 2026-08-03 | wechatsync content-processor compactHtml / removeEmptyLines / removeEmptyDivs | packages/formatter/src/shared/dom-preprocess.ts | clean-room rewrite (DOM via linkedom) | Same control flow as extension TreeWalker; GPL source not vendored |

| 2026-12-07 | baoyu wechat-api uploadImagesInHtml / publishToDraft / htmlToPlainText；WxJava Draft/FreePublish/MassMessage ServiceImpl | application/local/wechat-delivery.ts、wechat-management.ts | behavior reference / partial parity | 契约测试覆盖参数映射、HTTP 方法、明确 errcode=0、段落换行、图片分支；修正此前 plain textContent 合并段落与空响应误报成功的问题。保留本机冻结、一次确认、失败停止；未复制源码、未实现 baoyu 自动压缩/全部功能。 |

## Rules

1. Shallow clone + checkout pinned commit (`powershell -ExecutionPolicy Bypass -File ./scripts/clone-references.ps1`).
2. CI and Docker never `COPY references/`.
3. Deleting `references/` must not break `pnpm build` or M0 stub E2E.
4. **Honest copy log**: do not mark a rewrite as aligned until behavior matches the reference control flow (e.g. DOM TreeWalker ≠ string chunk-split). Prefer community approach over invented shortcuts; record partial/incorrect passes explicitly.
5. Clean-room means MIT-safe reimplementation of **rules**, not “ignore the reference and invent a different algorithm.”

## Upgrade Policy

- **Default**: pins stay frozen.
- **Bump when**: (1) we need a protocol/behavior the pin lacks; (2) security issue; (3) quarterly review says worth it.
- **On bump**: new SHA → re-check LICENSE → update this table → never auto-merge upstream into `packages/`.

## 小红书 Creator 调研（2026-12-07）

已核对 xiaohongshu-mcp、xhs-cli、XHS_ALL_IN_ONE 和 Wechatsync 的固定版本及具体源码，见 [调研记录](plans/xiaohongshu-community-research.md)。状态为 research / partial，未接线 Creator 检测或发布，不宣称已对齐。仅修正现有主站响应分类和身份 fallback。

2026-12-07 / 扩展 1.4.2：以 xiaohongshu-mcp `60118a9` 的 `xiaohongshu/login.go` 登录入口与自身 userInfo 控制流重写页面只读检测，替换此前 edith 独立请求。跨环境使用 chrome.scripting MAIN world；隔离浏览器行为测试通过，真实用户会话未验收；不宣称 Creator 投递对齐。

2026-12-07 / 扩展 1.4.3：纠正上一版自行增加的“仅首页”限制；参考 xhs-cli `34ae0dd` 的 `xhs_cli/client.py` / UNWRAP_JS，补充 dep/_value 解包。仅使用登录身份 userInfo，不使用主页 userPageData。隔离浏览器验证个人/他人主页、搜索页切换；真实用户会话未验收。

## CSDN 手动导入（2026-12-07）

参考 `wangsen2020/csdn-md-importer` MIT / `845b97e5d9c2723844c1517c73db5ba8c59b9bb8` 的 csdn.js clear/firePaste/setAll：Markdown 定位 pre.editor__inner，选择删除后通过编辑器 paste 输入，再读回。没有复制其 basename 图片映射和缺图降级；图片上传复用 Linggo csdn-obs。`CSDN-MD-Helper` GPL 项目只参考正文冲突检测/预检行为，不复制源码。富文本适配为独立受限实现，未宣称社区全面对齐或线上验证完成。marked 18.0.6 浏览器构建位于扩展 vendor，MIT 许可证随包保留。测试脚本和限制见 PRODUCT。

2026-12-08 / 1.7.1：纠正富文本路由与引擎误判。CSDN 公开部署 HtmlEditor-B9C7KakI.js 使用 CKEDITOR.replace("editor") 与 window.editorxx；按 CKEditor 官方 setData callback/getData API 接入。删除此前未经现场证实的 ProseMirror/Quill/TinyMCE 分支。真实 CKEditor 引擎隔离回归通过，用户 Edge 现场未验收；证据见 [修正记录](plans/csdn-richtext-fix.md)。
