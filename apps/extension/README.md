# Linggo browser bridge（开发者模式）

BestEffort 平台（当前：知乎）由本扩展执行，**不再**使用 Node Runner / 手拷 Cookie。

## 安装（Chrome / Edge）

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启右上角 **开发者模式**
3. **加载已解压的扩展程序** → 选择本目录：
   `Linggo/apps/extension`
4. 浏览器打开并登录 [知乎](https://www.zhihu.com)
5. 确认本机 API 已启动：`pnpm dev`（或至少 `pnpm dev:api`）
6. 点扩展图标：应显示「知乎已登录」；API 默认 `http://127.0.0.1:3000`

## 联调

1. `pnpm cli ingest-file fixtures/sample-note.md`
2. 审核台勾选 **zhihu** → 批准
3. 扩展约每 3s 认领；或点弹窗「立即认领」
4. 作业状态应变为 `drafted`，链接进专栏编辑页

## 与 Wechatsync

仅参考其「扩展持有登录态 + 调专栏 drafts API」的行为；本目录为 MIT clean-room，未拷贝 GPL 源码。
