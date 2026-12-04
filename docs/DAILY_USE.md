# 本机日用：插件 + 本地 Agent

先在仓库根执行 `pnpm install --frozen-lockfile`、`pnpm build`，再运行 `pnpm dev`。
API 默认 `http://127.0.0.1:3000`，Worker 只处理 Official；浏览器加载 [扩展](../apps/extension/README.md) 处理 BestEffort。

## Agent 编辑与发布

以下为 PowerShell 示例；Agent 也可用任何 HTTP 客户端。发布操作须获得用户指令。

```powershell
$api = 'http://127.0.0.1:3000'
$project = Invoke-RestMethod "$api/api/projects" -Method Post -ContentType 'application/json' -Body '{"name":"My notes"}'
$content = Invoke-RestMethod "$api/api/contents" -Method Post -ContentType 'application/json' -Body (@{projectId=$project.id;title='First note';bodyMarkdown='# Hello'} | ConvertTo-Json)
Invoke-RestMethod "$api/api/contents/$($content.id)" -Method Patch -ContentType 'application/json' -Body '{"bodyMarkdown":"# Updated by local Agent"}'
Invoke-RestMethod "$api/api/contents/$($content.id)"

# 明确选择草稿模式；现有默认值是 publish，升级保留原设置
Invoke-RestMethod "$api/api/settings" -Method Put -ContentType 'application/json' -Body '{"bestEffortDelivery":"draft"}'
# 收到用户发布指令后执行；扩展将认领此任务
Invoke-RestMethod "$api/api/contents/$($content.id)/publish" -Method Post -ContentType 'application/json' -Body '{"platforms":["zhihu"]}'
Invoke-RestMethod "$api/api/jobs"
```

`/publish` 会保存/审核并入队，不是只预览。若要审核指定版本，用 `GET /api/docs/:id` 获取版本，再调用 `POST /api/docs/:id/review`。设置、预览、taxonomy、任务重试见 [AGENT_SURFACE](AGENT_SURFACE.md)。

## 本地 Markdown

```bash
pnpm cli project create Notes
pnpm cli content import --project Notes --file fixtures/sample-note.md
pnpm cli content list
pnpm cli list-jobs
```

重复 content import 会跳过同项目已有路径，不会覆盖正文；后续编辑应 PATCH 保存。
CLI 尚无通用 save 命令，编辑使用 HTTP。API/CLI/Worker 须共用同一数据库；`pnpm dev` 已将路径指向仓库 data/linggo.db。

## 配置

`.env.example` 是环境变量参考，不会自动加载。使用 PowerShell `$env:NAME='value'` 或 shell 导出变量后启动；改配置需重启。
保持公众号 dry-run，直到准备好真实账号验收。用 `pnpm e2e:stub` 验证本地模拟，不代表真实平台投递。
