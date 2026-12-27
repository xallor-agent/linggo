# 本地产品开发约定

用户入口为 CLI + 共享 Skill + 浏览器扩展，具体当前合同见 [AGENT_SURFACE](AGENT_SURFACE.md)。

- CLI 前台通过用户级 IPC 请求内置后台；发布账本由 `LocalService` 写入 SQLite。
- 扩展通过配对 WebSocket 双向认证；不能恢复旧 HTTP claim/complete 消费路径。
- CLI 的 `publish.create` 与 `job.retry` 默认创建带一次性 `executionKey` 的 `ready` 任务，扩展自动认领执行；显式传 `requireConfirmation` 时创建 `awaiting_confirmation`，由扩展侧栏提供预览、确认或取消，确认后才进入 ready。`intent.confirm` 只允许扩展侧栏调用，预览页仅允许读取预览。单次许可在外部写之前持久化；断开后不重放平台写。
- 原始 Markdown、冻结产物、预览与投递分清；后续修改文件不覆盖原产物。
- 账号判断由扩展适配器拥有；缺乏稳定身份时停止。使用真实平台既有只读接口，不能新增写探测。
- 程序只校验执行必要条件。Linggo 自有账户、AI 审核、付费留待后续开发。
- 修改共享包执行 `pnpm build`；后台在跑时先确认无执行任务再 `linggo bridge stop`、重启。扩展修改后跑测试并重新加载。
- 本机测试 `pnpm test`；CLI 实际 IPC/WS 集成与扩展浏览器验证不可由简单字符串断言替代。

旧 v1.0 API/Worker 文档只作为历史参考。当前不交付 Docker/远程运行；后台不对公网开放。

Application 仅导出当前 LocalService 和内容收集能力。旧内容库/审核队列/HTTP claim 业务及无消费者包已移除；保留已有数据，不自动 DROP 旧表。
