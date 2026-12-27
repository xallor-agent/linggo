# Agent 操作面：用户级 CLI

当前主入口为 `linggo`，共享 Skill 安装在 `~/.agents/skills/linggo/`。开发环境使用 `pnpm cli`。旧独立 HTTP API/Worker 入口已经移除；无需 Agent 调 WS 或直接修改数据库。

## 命令

| 命令 | 含义 |
|---|---|
| `setup --json` | 部署共享 Skill、启动后台并返回连接状态；用户修改的 Skill 冲突时停止 |
| `connect --json` | 启动后台，创建自动连接状态 |
| `connect revoke INSTANCE --json` | 撤销实例，立即拒绝新请求及自动重新注册 |
| `connect reset INSTANCE --json` | 用户明确需要恢复时解除旧实例登记；扩展本地旧凭据需同步重置 |
| `doctor --json` | 连接诊断，离线不等于未安装 |
| `platforms --json` | 当前扩展的账号引用与操作能力 |
| `preview FILE --platform PLATFORM --json` | 冻结正文/素材并生成平台预览 |
| `preview status ID --json` / `preview show ID --json` / `preview list --json` | 查询、显示、列出产物 |
| `publish PREVIEW --account REF --mode draft\|publish [--require-confirmation] --json` | 默认创建并授权投递任务，扩展自动执行；加 `--require-confirmation` 时等待扩展侧栏人工预览确认 |
| `status JOB --json` / `jobs --json` | 查询单个/全部任务 |
| `request status REQUEST --json` | 找回原请求受理结果 |
| `wait JOB --timeout 30 --json` | 有界等待，超时不取消任务 |
| `retry JOB [--require-confirmation] [--acknowledge-unknown] --json` | 新建任务；默认直接交给扩展，`--require-confirmation` 时等待人工确认；未知结果需接受重复风险 |
| `cancel JOB --json` | 执行前取消，执行中请求停止后续步骤 |
| `config get --json` / `config set preview.autoShow false --json` | 查询/修改本机预览偏好 |
| `bridge status --json` / `bridge stop --json` | 后台状态与停止 |

修改请求使用 `--request-id`。复杂参数通过 `--input file.json` 或 `--input -`，不把正文拼入 shell。输出为单个 JSON，`ok` 表示命令受理/查询成功，具体状态在 data；日志写 stderr。

当前结果有 ready、executing、drafted、submitted、published、failed、outcome_unknown、cancelled、completed（管理操作完成）。`publish` 与 `retry` 默认直接生成一次有效的 `ready` 任务并由扩展自动执行；只有显式传 `--require-confirmation` 才生成 `awaiting_confirmation`，由扩展侧栏提供预览、确认和取消。平台状态以真实回执为准，账号身份无可靠依据时停止，不以昵称放行。AI 审核、Linggo 自有账号和付费命令未提供。

本机 IPC 仅当前用户客户端凭据可用；扩展 WS 限定 Linggo 扩展来源，首次本机注册后使用会话认证。首次连接授予此用户工作区预览读取权限；账号与任务按扩展实例绑定。CLI 的 `publish`/`retry` 请求负责授权，扩展在收到任务后核对目标、产物 hash 与账号身份并执行一次。

只有 CLI 可创建发布/重试任务；扩展自动认领默认的 `ready` 任务并执行。需要人参与时，`--require-confirmation` 任务在侧栏显示冻结预览、确认和取消；确认后任务转为 `ready` 再自动执行。预览页只允许读取预览。详细失败与执行证据通过 status 返回，页面不重复呈现后台工作流。

公众号配置：仅扩展身份可调用 wechat.config.get/save，按实例隔离；读取只返回 configured/appId/verifiedAt。save 使用服务端 stable_token 验证成功后保存，不创建任务、不推断发布权限。详见 [公众号官方凭证](plans/wechat-official-credentials.md)。

公众号：预览首张 PNG/JPEG 图片作封面（每张正文图小于 1 MiB）；支持 draft / publish。扩展后台 wechat.execute 消费 CLI `publish`/`retry` 生成的 ready jobId/executionKey。status/jobs 查询会刷新已受理公众号发布结果。

## 公众号文章管理（1.4.0）

所有命令带 `--account REF --json`。`wechat draft list|get|count` 与 `wechat article list|get` 是读取；list 支持 --offset/--count，get 用 --id。

`wechat draft create --previews ID1,ID2`、`draft update --id MEDIA --index 0 --preview ID`、`draft delete --id MEDIA`、`draft publish --id MEDIA`、`article delete --id ARTICLE --index 1`（整组须 --all）及 `wechat preview send --id MEDIA --openid ID`（或 --wxname）默认创建可执行任务并交由扩展桥接执行；加 `--require-confirmation` 时等待侧栏人工确认。修改/删除前读取并冻结目标，在执行前核对内容；目标改变须重新准备。所有写入使用稳定 request-id；完成状态为 drafted/submitted/completed，错误不自动重试。

preview 追加 --cover（文章目录内相对文件）、--author、--digest、--source-url、--comments true|false、--fans-only true|false、--article-type news|newspic。结构化输入等价于 wechat 对象；数据冻结进入 artifactHash。详见 [完整范围与社区依据](plans/wechat-community-parity.md)。
