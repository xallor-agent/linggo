import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchExtensionStatus } from "../../modules/api";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

export function SettingsPage() {
  const [extStatus, setExtStatus] = useState("检测中…");

  useEffect(() => {
    void fetchExtensionStatus().then(setExtStatus);
    const id = window.setInterval(() => {
      void fetchExtensionStatus().then(setExtStatus);
    }, 8000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="border-b border-line px-6 py-4">
        <h1 className="font-display text-xl font-semibold">设置</h1>
        <p className="mt-1 text-sm text-muted">笔记连接器与扩展桥状态。</p>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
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
