import { BookOpen, LayoutDashboard, Radio, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "./AppProvider";
import type { View } from "../../modules/types";

const NAV: Array<{ view: View; label: string; icon: typeof BookOpen }> = [
  { view: "content", label: "内容库", icon: BookOpen },
  { view: "workspace", label: "工作台", icon: LayoutDashboard },
  { view: "publish", label: "发布中心", icon: Radio },
  { view: "settings", label: "设置", icon: Settings },
];

export function Sidebar() {
  const { state, setView } = useApp();

  return (
    <aside className="flex w-[4.5rem] shrink-0 flex-col items-center gap-1 border-r border-white/8 bg-sidebar py-4 text-sidebar-ink">
      <div className="mb-4 font-display text-lg font-semibold tracking-tight text-sidebar-ink">
        灵
      </div>
      <nav className="flex flex-1 flex-col items-center gap-1">
        {NAV.map(({ view, label, icon: Icon }) => (
          <button
            key={view}
            type="button"
            title={label}
            onClick={() => setView(view)}
            className={cn(
              "flex w-14 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[0.65rem] transition-colors",
              state.view === view
                ? "bg-white/10 text-sidebar-ink"
                : "text-sidebar-muted hover:bg-white/6 hover:text-sidebar-ink",
            )}
          >
            <Icon className="h-[1.15rem] w-[1.15rem]" strokeWidth={1.75} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div
        className={cn(
          "mt-auto text-[0.6rem]",
          state.apiOnline ? "text-sidebar-ink/70" : "text-sidebar-muted",
        )}
        title={state.apiOnline ? "API 在线" : "API 离线"}
      >
        {state.apiOnline ? "在线" : "离线"}
      </div>
    </aside>
  );
}
