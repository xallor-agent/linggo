# 本机使用

## 安装与连接

发行包包含 Node 运行时和依赖，用户不需要自行安装 Node/pnpm。按扩展设置页的发行命令安装 CLI 与共享 Skill，服务启动后扩展自动连接。安装流程不要求选择 Agent。

源码开发使用 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm cli setup --json`。若已有 CLI，运行 `linggo connect --json` 恢复后台并自动连接扩展。扩展自动连接，不需要填写地址或连接码。

`linggo doctor --json` 查看连接；`linggo bridge stop --json` 停止空闲后台。默认本地数据在 `~/.linggo`，`LINGGO_HOME` 可指定独立数据目录；WS 默认 `127.0.0.1:17373`，`LINGGO_WS_PORT` 可改端口，扩展设置也要对应修改。

## 准备内容

```bash
linggo preview article.md --platform csdn --request-id article-preview-1 --json
linggo preview list --json
linggo preview show PREVIEW_ID --json
```

正文和图片会冻结成不可变产物。图片默认只能来自文章目录；需要其他目录时显式提供 `--asset-root`。源文件修改后重新预览，不会悄悄覆盖旧版本。远程图片也会取回并冻结，不允许本机/内网 URL。

## 确认与投递

```bash
linggo platforms --json
linggo publish PREVIEW_ID --account ACCOUNT_REF --mode draft --request-id article-draft-1 --json
linggo status JOB_ID --json
```

在扩展完整预览页核对并点击确认。CLI 不能代替用户确认。分类/文集等发布参数可在预览页填写，也可通过 `--input params.json` 提供 `taxonomy` 对象。

`submitted` 是平台受理，不能当已公开；`outcome_unknown` 表示需要到平台核实最后操作。任务保存阶段证据和已知外部 ID。

## 失败恢复

响应丢失先 `linggo request status ORIGINAL_ID --json`，重放必须使用原 request ID 和原输入。

```bash
linggo cancel JOB_ID --json
linggo retry JOB_ID --json
```

取消已执行任务不能撤回平台请求。重试创建新的待确认任务，不会自动再次发布；未知结果只有用户已核实并明确接受重复风险时才使用 `--acknowledge-unknown`。回执上报可重传，平台写不自动重传。

备份时先停止空闲后台，再备份完整 LINGGO_HOME。旧 v1.0 数据目录不自动迁移或删除，旧任务不会自动执行；需要的文章从源文件重新提交。
