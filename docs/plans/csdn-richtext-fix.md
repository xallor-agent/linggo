# CSDN 富文本导入修正（扩展 1.7.1）

日期：2026-12-08。

## 根因

1.7.0 的 import/runtime.js 在调用页面检查前，仅允许 editor.csdn.net；editor.js 内又只允许该域名的 /md 或 /editor。因此用户真实富文本页 mp.csdn.net/mp_blog/creation/editor 永远被判为不支持。

旧富文本分支猜测 ProseMirror/Quill/TinyMCE 根节点，没有基于 CSDN 实际部署代码接入 CKEditor。之前测试的模拟 contenteditable 不能验证这个真实入口。本轮删除这些未经证实的分支，保留 MD 管线，使用确切的 CKEditor API。

## 当前部署证据

2026-12-08 无登录抓取 CSDN 自身公开资源：

- https://mp.csdn.net/mp_blog/creation/editor
- https://csdnimg.cn/release/mpfev3/mp_v3/index-BAOX4WR0.js：newArticle 路由 editor、editArticle 路由 editor/:id，父路由 /mp_blog/creation/。
- https://csdnimg.cn/release/mpfev3/mp_v3/HtmlEditor-B9C7KakI.js：调用 CKEDITOR.replace("editor", …)，结果赋予 window.editorxx；自身模板/AI 内容写入通过 editor.setData，读取使用 getData。
- 富文本模块下载文件 SHA256：02b821daee17c0ad4fd4a27fb2a677f9ab2ad6464f50b1a2c37a8d0f002435f8。

接口依据：[CKEditor 4 editor API](https://ckeditor.com/docs/ckeditor4/latest/api/CKEDITOR_editor.html#method-setData)。setData 是异步操作，必须等待 callback；通过 getData 读回，不直接写 iframe DOM。

## 实现

- MD 仅匹配 HTTPS editor.csdn.net/md；富文本仅匹配 HTTPS mp.csdn.net/mp_blog/creation/editor、其数字文章 ID 路径。
- CKEDITOR.instances.editor 必须与 window.editorxx 相同，status=ready、非 readOnly、wysiwyg 模式、容器可见且 editable 可读。
- 写入前继续核对正文指纹/页面/账号；保存 undo snapshot，等待 setData callback，触发 change、更新底层元素，getData 读回验证文字、图片和结构。
- 侧栏定期重新检查编辑器就绪状态，避免异步初始化完成后按钮仍一直禁用。
- 不扩大到任意 CSDN 页面，不命中 AI 输入框，不调用平台保存/发布按钮。

## 验证与边界

226 项扩展测试通过。scripts/verify-manual-import.cjs 已将富文本 fixture 替换成真正 CKEditor 4.22.1 引擎，测试页面使用实际域名和路由、相同 editorxx/instances.editor 绑定；验证 102 个图片节点、表格、标题进入 getData 和 change 监听的数据模型，原 AI 输入不变，后续正文改变会阻止覆盖，内容管理页禁用。

仅 QA 使用 CKEditor 包，不将编辑器引擎或 CSDN 私有脚本打包进 Linggo。准备 QA 依赖：npm pack ckeditor4@4.22.1 --pack-destination data，再将包解压到 data/ckeditor-runtime（默认根 data/ckeditor-runtime/package）；可通过 LINGGO_CKEDITOR_ROOT 指定另一路径。Playwright 与 Chromium 路径沿用脚本环境变量。

用户 Edge 自动化工具仍初始化失败，尚未在用户当前页面完成写入与真实图片上传。已验证的是公开部署代码与真实编辑器引擎的隔离运行，不把它描述为线上用户文章已导入成功。
