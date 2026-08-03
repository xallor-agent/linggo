# Linggo 发布助手（开发者模式）

BestEffort 平台（当前：知乎）由本扩展执行，**不再**使用 Node Runner / 手拷 Cookie。  
弹窗 UI 参考「平台状态 + 去登录」交互：连接 Linggo、查看各平台可用/需登录/未检测，并认领草稿任务。

## 安装（Chrome / Edge）

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启右上角 **开发者模式**
3. **加载已解压的扩展程序** → 选择本目录：
   `Linggo/apps/extension`
4. 浏览器打开并登录 [知乎](https://www.zhihu.com)
5. 确认本机 API 已启动：`pnpm dev`（或至少 `pnpm dev:api`）
6. 点扩展图标：应看到「已连接 Linggo」与知乎「可用」；API 默认 `http://127.0.0.1:3000`
7. 若已加载过旧版，在扩展页点 **重新加载** 后再打开弹窗

## 联调（推荐：内容库 → 扩展）

1. `pnpm dev`（确保 API `:3000` 与 Web `:5173` 都在跑）
2. 扩展 API 地址保持 `http://127.0.0.1:3000`，知乎显示「可用」
3. Web **内容库**勾选文档 →「发送到平台草稿」→ 勾选 **知乎**
4. 自动跳转**发布中心**，任务为 `pending` / `sending`
5. 扩展点「立即认领」（或等自动 tick）→ 任务变为 `published` →「打开文章」（已公开，无需再进知乎编辑器点发布）

### CLI 备用路径

1. `pnpm cli ingest-file fixtures/sample-note.md`
2. `pnpm cli review <sourceDocId> <noteVersionId> approve --platforms zhihu`
3. 扩展认领 → `published`

## 与 Wechatsync

仅参考其「扩展持有登录态 + 调专栏 drafts API」的行为；本目录为 MIT clean-room，未拷贝 GPL 源码。
