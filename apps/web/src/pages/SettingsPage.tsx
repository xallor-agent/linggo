import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  apiGetSettings,
  apiUpdateSettings,
  fetchExtensionStatus,
  type BestEffortDelivery,
} from "../../modules/api";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

export function SettingsPage() {
  const { state, setScrollSync } = useApp();
  const [extStatus, setExtStatus] = useState("检测中…");
  const [delivery, setDelivery] = useState<BestEffortDelivery>("publish");
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetchExtensionStatus().then(setExtStatus);
    const id = window.setInterval(() => {
      void fetchExtensionStatus().then(setExtStatus);
    }, 8000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    void apiGetSettings()
      .then((s) => setDelivery(s.bestEffortDelivery))
      .catch(() => toast("无法读取设置"))
      .finally(() => setLoadingSettings(false));
  }, []);

  async function saveDelivery(next: BestEffortDelivery) {
    if (next === delivery || saving) return;
    setSaving(true);
    try {
      const s = await apiUpdateSettings({ bestEffortDelivery: next });
      setDelivery(s.bestEffortDelivery);
      toast(
        next === "draft"
          ? "已切换：发送到平台编辑区 / 草稿"
          : "已切换：扩展直接发布上线",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="border-b border-line px-6 py-4">
        <h1 className="font-display text-xl font-semibold">设置</h1>
        <p className="mt-1 text-sm text-muted">工作台、投递方式、笔记连接器与扩展桥。</p>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold text-ink">工作台</h2>
          <p className="mb-3 text-sm text-muted">
            编辑区与平台预览区的交互偏好（保存在本机）。
          </p>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line px-3 py-2.5">
            <Checkbox
              className="mt-0.5"
              checked={state.scrollSync}
              onCheckedChange={(v) => setScrollSync(v === true)}
              aria-label="两边同步滑屏"
            />
            <span className="min-w-0">
              <strong className="block text-sm font-medium text-ink">两边同步滑屏</strong>
              <span className="mt-0.5 block text-xs text-muted">
                开启后，编辑区与平台预览区滚动联动；关闭则各自独立滚动。
              </span>
            </span>
          </label>
        </section>

        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold text-ink">BestEffort 投递方式</h2>
          <p className="mb-3 text-sm text-muted">
            知乎 / CSDN / 掘金等：设置决定扩展认领后的行为。简书社区驱动仅支持「发送到编辑区」。
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
            <button
              type="button"
              disabled={loadingSettings || saving}
              onClick={() => void saveDelivery("draft")}
              className={cn(
                "rounded-md border px-3 py-2.5 text-left text-sm transition-colors",
                delivery === "draft"
                  ? "border-ink bg-primary-soft text-ink"
                  : "border-line bg-surface text-muted hover:border-ink/40 hover:text-ink",
              )}
            >
              <strong className="block font-medium text-ink">发送到编辑区</strong>
              <span className="mt-0.5 block text-xs">只写入草稿 / 编辑页，不自动上线</span>
            </button>
            <button
              type="button"
              disabled={loadingSettings || saving}
              onClick={() => void saveDelivery("publish")}
              className={cn(
                "rounded-md border px-3 py-2.5 text-left text-sm transition-colors",
                delivery === "publish"
                  ? "border-ink bg-primary-soft text-ink"
                  : "border-line bg-surface text-muted hover:border-ink/40 hover:text-ink",
              )}
            >
              <strong className="block font-medium text-ink">直接发布</strong>
              <span className="mt-0.5 block text-xs">扩展创建草稿后立刻发布上线</span>
            </button>
          </div>
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-ink">笔记连接器</h2>
          <div className="space-y-2">
            <ConnectorsList />
          </div>
          <Button
            variant="default"
            size="sm"
            className="mt-4"
            onClick={() => toast("演示：后续在此添加 Notion / 语雀 / Obsidian 连接")}
          >
            添加连接器
          </Button>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink">浏览器扩展</h2>
          <p className="text-sm text-muted">{extStatus}</p>
          <p className="mt-1 text-xs text-muted">
            修改投递方式后，扩展下次认领任务即按新模式执行；请确保已加载最新扩展。
          </p>
        </section>
      </div>
    </div>
  );
}

function ConnectorsList() {
  const { state } = useApp();

  return (
    <>
      {state.connectors.map((c) => (
        <div
          key={c.id}
          className="flex items-center gap-3 border-b border-line px-0 py-3"
        >
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-line text-xs font-medium text-muted"
          >
            {c.kind === "notion" ? "N" : c.kind === "yuque" ? "语" : "Ob"}
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-sm">{c.name}</strong>
            <em className={cn("text-xs not-italic", c.connected ? "text-ink" : "text-muted")}>
              {c.connected ? "已连接" : "未连接"}
            </em>
          </div>
        </div>
      ))}
    </>
  );
}
