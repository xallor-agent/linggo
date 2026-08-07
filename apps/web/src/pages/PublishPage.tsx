import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiListJobs, apiRetryJob, fetchExtensionStatus, type ApiPublishJob } from "../../modules/api";
import { JOB_STATUS_LABEL, PLATFORM_LABEL } from "../../modules/labels";
import type { JobStatus, PublishPlatformId, PublishTab } from "../../modules/types";
import { formatDateTime } from "../../modules/util";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

function mapJobStatus(status: string): JobStatus {
  switch (status) {
    case "drafted":
    case "published":
    case "simulated":
      return "success";
    case "failed":
      return "failed";
    case "pending":
      return "pending";
    default:
      return "sending";
  }
}

function taskOverall(statusList: JobStatus[]): JobStatus {
  if (statusList.some((s) => s === "failed")) return "failed";
  if (statusList.some((s) => s === "sending" || s === "pending")) return "sending";
  return "success";
}

function tierLabel(tier: string): string {
  if (tier === "official") return "官方";
  if (tier === "best_effort") return "BestEffort";
  return "规划中";
}

type TaskGroup = {
  key: string;
  title: string;
  contentId: string | null;
  createdAt: string;
  lines: Array<{
    id: string;
    platformId: PublishPlatformId;
    platformName: string;
    status: JobStatus;
    updatedAt: string;
    error?: string | null;
    draftUrl?: string | null;
    rawStatus: string;
  }>;
};

function groupJobs(jobs: ApiPublishJob[]): TaskGroup[] {
  const map = new Map<string, TaskGroup>();
  for (const job of jobs) {
    const key = job.note_version_id || job.id;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        title: job.title || "(无标题)",
        contentId: job.sourceDocId,
        createdAt: job.created_at,
        lines: [],
      };
      map.set(key, group);
    }
    group.lines.push({
      id: job.id,
      platformId: job.platform as PublishPlatformId,
      platformName: PLATFORM_LABEL[job.platform] ?? job.platform,
      status: mapJobStatus(job.status),
      updatedAt: job.updated_at,
      error: job.error,
      draftUrl: job.draftUrl,
      rawStatus: job.status,
    });
    if (job.created_at > group.createdAt) group.createdAt = job.created_at;
  }
  return [...map.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

const TABS: Array<{ key: PublishTab; label: string }> = [
  { key: "tasks", label: "发布任务" },
  { key: "platforms", label: "平台账号" },
  { key: "history", label: "历史记录" },
];

export function PublishPage() {
  const { state, setPublishTab } = useApp();
  const [jobs, setJobs] = useState<ApiPublishJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [bridgeHint, setBridgeHint] = useState("");
  const [retrying, setRetrying] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [items, bridge] = await Promise.all([apiListJobs(), fetchExtensionStatus()]);
      setJobs(items);
      setBridgeHint(bridge);
    } catch (err) {
      toast(err instanceof Error ? err.message : "加载发布任务失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const tasks = useMemo(() => groupJobs(jobs), [jobs]);

  const historyLines = useMemo(
    () =>
      tasks.flatMap((t) =>
        t.lines.map((l) => ({ ...l, title: t.title, taskId: t.key })),
      ),
    [tasks],
  );

  async function retryJob(jobId: string) {
    setRetrying(jobId);
    try {
      await apiRetryJob(jobId);
      toast("已重新排队。状态应为 pending → 等待扩展认领写入知乎");
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "重试失败");
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="border-b border-line px-6 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold">发布中心</h1>
            <p className="mt-1 text-sm text-muted">
              内容库发送后入队；知乎由扩展认领并直接公开发布（编辑与把关在 Linggo 完成）。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">{bridgeHint}</span>
            <Button variant="default" size="sm" onClick={() => void refresh()}>
              刷新
            </Button>
          </div>
        </div>
      </header>

      <div className="flex gap-4 border-b border-line px-6 py-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setPublishTab(t.key)}
            className={cn(
              "pb-1.5 text-sm transition-colors",
              state.publishTab === t.key
                ? "border-b border-ink font-medium text-ink"
                : "border-b border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {state.publishTab === "tasks" && (
          <>
            {loading ? (
              <p className="py-12 text-center text-sm text-muted">加载中…</p>
            ) : !tasks.length ? (
              <p className="py-12 text-center text-sm text-muted">
                暂无发布任务。在内容库选中文档 →「发送到平台草稿」→ 勾选知乎。
              </p>
            ) : (
              <div className="space-y-4">
                {tasks.map((t) => {
                  const overall = taskOverall(t.lines.map((l) => l.status));
                  return (
                    <article key={t.key} className="border-b border-line py-4 last:border-0">
                      <header className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display font-semibold">{t.title}</h3>
                          <p className="mt-0.5 text-xs text-muted">
                            {formatDateTime(t.createdAt)}
                            {t.contentId ? ` · ${t.contentId.slice(0, 8)}…` : ""}
                          </p>
                        </div>
                        <StatusPill status={overall} />
                      </header>
                      <ul className="space-y-2">
                        {t.lines.map((l) => (
                          <li
                            key={l.id}
                            className="flex flex-wrap items-center gap-2 border-b border-line px-0 py-2 text-sm last:border-0"
                          >
                            <span className="font-medium">{l.platformName}</span>
                            <StatusPill status={l.status} />
                            <span className="text-xs text-muted">
                              {l.rawStatus} · {formatDateTime(l.updatedAt)}
                            </span>
                            {l.error && (
                              <span
                                className={cn(
                                  "basis-full text-xs",
                                  l.status === "success" && String(l.error).startsWith("提示：")
                                    ? "text-muted"
                                    : "text-danger",
                                )}
                              >
                                {l.error}
                              </span>
                            )}
                            <span className="ml-auto flex items-center gap-2">
                              {(l.status === "failed" ||
                                l.rawStatus === "drafted" ||
                                l.rawStatus === "published") && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  className="h-7"
                                  disabled={retrying === l.id}
                                  onClick={() => void retryJob(l.id)}
                                >
                                  {retrying === l.id
                                    ? "排队中…"
                                    : l.status === "failed"
                                      ? "重试"
                                      : "重新推送"}
                                </Button>
                              )}
                              {l.status === "success" && l.draftUrl && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  className="h-7"
                                  onClick={() => window.open(l.draftUrl!, "_blank", "noopener")}
                                >
                                  {l.rawStatus === "published" ? "打开文章" : "打开链接"}
                                </Button>
                              )}
                              {(l.status === "sending" || l.status === "pending") && (
                                <span className="text-xs text-muted">
                                  {["zhihu", "csdn", "juejin", "jianshu", "cnblogs"].includes(
                                    l.platformId,
                                  )
                                    ? "等待扩展认领…"
                                    : "等待 Worker…"}
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {state.publishTab === "platforms" && (
          <div className="divide-y divide-line">
            {state.platforms.map((p) => (
              <article key={p.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <strong>{p.name}</strong>
                    <span className="text-xs text-muted">{tierLabel(p.tier)}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {["zhihu", "csdn", "juejin", "jianshu", "cnblogs", "xiaohongshu"].includes(p.id)
                      ? p.id === "xiaohongshu"
                        ? "扩展可检测登录；投递待社区公开长文 API"
                        : "由 Linggo 发布助手扩展持有登录态（当前账号以侧边栏为准）"
                      : p.id === "wechat_oa"
                        ? "服务端 AppID/Secret（官方）"
                        : p.connected
                          ? "已标记（演示）"
                          : "未接入"}
                  </p>
                </div>
                {["zhihu", "csdn", "juejin", "jianshu", "cnblogs", "xiaohongshu"].includes(p.id) ? (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() =>
                      toast("请在浏览器扩展侧边栏中查看登录态，并点「立即认领」")
                    }
                  >
                    打开扩展说明
                  </Button>
                ) : (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => toast(p.id === "wechat_oa" ? "请配置 WECHAT 环境变量" : "平台尚未接入")}
                  >
                    {p.connected ? "管理" : "未接入"}
                  </Button>
                )}
              </article>
            ))}
          </div>
        )}

        {state.publishTab === "history" && (
          <>
            {!historyLines.length ? (
              <p className="py-12 text-center text-sm text-muted">暂无历史记录。</p>
            ) : (
              <div className="overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-muted">
                      <th className="px-3 py-2 font-medium">内容</th>
                      <th className="px-3 py-2 font-medium">平台</th>
                      <th className="px-3 py-2 font-medium">状态</th>
                      <th className="px-3 py-2 font-medium">时间</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {historyLines.map((l) => (
                      <tr key={l.id} className="border-b border-line/70 last:border-0">
                        <td className="px-3 py-2.5">{l.title}</td>
                        <td className="px-3 py-2.5">{l.platformName}</td>
                        <td className="px-3 py-2.5">
                          <StatusPill status={l.status} />
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted">
                          {formatDateTime(l.updatedAt)}
                        </td>
                        <td className="px-3 py-2.5">
                          {l.status === "failed" && (
                            <Button
                              variant="default"
                              size="sm"
                              className="h-7"
                              disabled={retrying === l.id}
                              onClick={() => void retryJob(l.id)}
                            >
                              重试
                            </Button>
                          )}
                          {l.draftUrl && (
                            <Button
                              variant="link"
                              size="sm"
                              className="h-7"
                              onClick={() => window.open(l.draftUrl!, "_blank", "noopener")}
                            >
                              草稿
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: JobStatus }) {
  return (
    <span
      className={cn("text-xs", status === "failed" ? "text-danger" : "text-muted")}
    >
      {JOB_STATUS_LABEL[status]}
    </span>
  );
}
