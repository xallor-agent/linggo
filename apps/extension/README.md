# Linggo 发布助手（开发者模式）

BestEffort 平台由本扩展执行，**不再**使用 Node Runner / 手拷 Cookie。  
侧边栏 UI（Chrome/Edge Side Panel）：连接 Linggo、按 `platforms/registry.js` 探测登录并认领投递。

| 平台 | 登录检测 | 投递 |
|------|----------|------|
| 知乎 | ✅ | 草稿 / 直发（设置 `bestEffortDelivery`） |
| CSDN | ✅ | 同一 `saveArticle`：草稿 / 直发 |
| 掘金 | ✅ | draft/create；直发 article/publish |
| 简书 | ✅（403→探测受阻，非假需登录） | Writer 草稿（社区无直发 API；需设置「发送到编辑区」） |
| 小红书 | ✅ | 仅登录检测（投递未接线：私有长文协议） |
| 头条号 | ✅ | 图文草稿（`save:0`）+ 直发（`save:1`，live 抓包）；封面/图床仍简陋 |
| 公众号 | 服务端凭证（设置 AppID/Secret） | Official API；扩展不读浏览器登录 |
| 其余（如 B 站） | 占位 | — |

平台增删与 Agent 约定见 [`AGENTS.md`](./AGENTS.md)。  
侧栏品牌图标：`icons/platforms/` 下站点 favicon（与 Wechatsync adapter `icon` URL 同源下载），见 `platforms/shared/platform-icons.js`。

## 安装（Chrome / Edge）

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启右上角 **开发者模式**
3. **加载已解压的扩展程序** → 选择本目录：
   `Linggo/apps/extension`
4. 浏览器打开并登录目标平台
5. 确认本机 API 已启动：`pnpm dev`
6. 点扩展图标：右侧打开 **Linggo 发布助手** 侧边栏
7. 若已加载过旧版，在扩展页点 **重新加载** 后再点图标

## 主路径：本地 Agent → 扩展

1. `pnpm dev`
2. 本地 Agent 按 [日用流程](../../docs/DAILY_USE.md) 创建/编辑内容，明确草稿或公开模式后调用发布 API
3. 扩展连接 `http://127.0.0.1:3000`，点「立即认领」（或等自动 tick）；API 查询任务回执

## 测试

```bash
pnpm --filter @linggo/extension test
```

## 与 Wechatsync

仅参考其「扩展持有登录态 + 调平台 drafts API」的行为；本目录为 MIT clean-room，未拷贝 GPL 源码。
