import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { JOB_STATUS_LABEL } from "../../modules/labels";
import type { JobStatus, PublishTab } from "../../modules/types";
import { formatDateTime } from "../../modules/util";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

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

const TABS: Array<{ key: PublishTab; label: string }> = [
  { key: "tasks", label: "发布任务" },
  { key: "platforms", label: "平台账号" },
  { key: "history", label: "历史记录" },
];

export function PublishPage() {
  const { state, setPublishTab } = useApp();

  const historyLines = useMemo(
    () =>
      state.publishTasks.flatMap((t) =>
        t.lines.map((l) => ({ ...l, title: t.title, taskId: t.id })),
      ),
    [state.publishTasks],
  );

  function retryLine(taskId: string, lineId: string) {
    toast("已重新排队（演示）");
    void taskId;
    void lineId;
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="border-b border-line px-6 py-4">
        <h1 className="font-display text-xl font-semibold">发布中心</h1>
        <p className="mt-1 text-sm text-muted">管理多平台发布任务与账号授权。</p>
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
            {!state.publishTasks.length ? (
              <p className="py-12 text-center text-sm text-muted">
                暂无发布任务。在内容库选中文档后「发送到平台草稿」创建。
              </p>
            ) : (
              <div className="space-y-4">
                {state.publishTasks.map((t) => {
                  const overall = taskOverall(t.lines.map((l) => l.status));
                  return (
                    <article
                      key={t.id}
                      className="border-b border-line py-4 last:border-0"
                    >
                      <header className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display font-semibold">{t.title}</h3>
                          <p className="mt-0.5 text-xs text-muted">
                            任务 {t.id} · {formatDateTime(t.createdAt)}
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
                            <span className="text-xs text-muted">{formatDateTime(l.updatedAt)}</span>
                            {l.status === "failed" && (
                              <Button
                                variant="default"
                                size="sm"
                                className="ml-auto h-7"
                                onClick={() => retryLine(t.id, l.id)}
                              >
                                重试
                              </Button>
                            )}
                            {l.status === "success" && (
                              <Button
                                variant="default"
                                size="sm"
                                className="ml-auto h-7"
                                onClick={() => toast("演示：此处将打开平台草稿链接")}
                              >
                                打开草稿
                              </Button>
                            )}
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
                    {p.connected ? "已授权（演示）" : "未授权"}
                  </p>
                </div>
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => toast("演示：授权流程")}
                >
                  {p.connected ? "管理授权" : "去授权"}
                </Button>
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
                              onClick={() => retryLine(l.taskId, l.id)}
                            >
                              重试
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
      className={cn(
        "text-xs",
        status === "failed" ? "text-danger" : "text-muted",
      )}
    >
      {JOB_STATUS_LABEL[status]}
    </span>
  );
}
