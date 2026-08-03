import {
  BookOpen,
  ChevronRight,
  LayoutDashboard,
  Send,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "./AppProvider";
import type { View } from "../../modules/types";

type NavItem = {
  view: View;
  label: string;
  icon: typeof BookOpen;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const NAV_SECTIONS: NavSection[] = [
  {
    title: "工作空间",
    items: [
      { view: "workspace", label: "工作台", icon: LayoutDashboard },
      { view: "content", label: "内容库", icon: BookOpen },
    ],
  },
  {
    title: "创作发布",
    items: [{ view: "publish", label: "发布中心", icon: Send }],
  },
  {
    title: "系统",
    items: [{ view: "settings", label: "设置", icon: Settings }],
  },
];

function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" stroke="url(#linggo-mark)" strokeWidth="1.5" opacity="0.55" />
      <path
        d="M16 5.5c4.2 0 7.8 2.4 8.8 5.8-1.8-1.6-4.2-2.5-6.8-2.5-5.2 0-9.4 3.7-9.4 8.4 0 1.6.5 3.1 1.3 4.3C7.4 19.3 6 16.8 6 14 6 9.3 10.5 5.5 16 5.5Z"
        fill="url(#linggo-mark)"
        opacity="0.95"
      />
      <path
        d="M16 26.5c-4.2 0-7.8-2.4-8.8-5.8 1.8 1.6 4.2 2.5 6.8 2.5 5.2 0 9.4-3.7 9.4-8.4 0-1.6-.5-3.1-1.3-4.3 2.5 2.2 3.9 4.7 3.9 7.5 0 4.7-4.5 8.5-10 8.5Z"
        fill="url(#linggo-mark)"
        opacity="0.75"
      />
      <circle cx="16" cy="16" r="3.2" fill="url(#linggo-mark)" />
      <defs>
        <linearGradient id="linggo-mark" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c4b5fd" />
          <stop offset="0.5" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Sidebar() {
  const { state, setView } = useApp();

  return (
    <aside className="app-shell-sidebar flex w-[7.75rem] shrink-0 flex-col border-r border-white/[0.06] bg-sidebar text-sidebar-ink">
      <div className="flex items-center gap-1.5 px-2 pb-2.5 pt-2.5">
        <BrandMark className="h-6 w-6 shrink-0" />
        <div className="min-w-0 leading-tight">
          <div className="text-[0.8125rem] font-semibold tracking-tight text-white">灵</div>
          <div className="truncate text-[0.55rem] leading-none text-sidebar-muted">AI Workspace</div>
        </div>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1.5 pb-2">
        {NAV_SECTIONS.map((section, index) => (
          <div key={section.title}>
            {index > 0 && <div className="mx-0.5 mb-2 h-px bg-white/[0.08]" />}
            <div className="mb-0.5 truncate px-1 text-[0.55rem] font-medium text-sidebar-muted">
              {section.title}
            </div>
            <div className="flex flex-col gap-px">
              {section.items.map(({ view, label, icon: Icon }) => {
                const active = state.view === view;
                return (
                  <button
                    key={view}
                    type="button"
                    title={label}
                    onClick={() => setView(view)}
                    className={cn(
                      "flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-left transition-colors",
                      active
                        ? "bg-[linear-gradient(135deg,rgba(139,92,246,0.22),rgba(109,40,217,0.12))] text-white shadow-[inset_0_0_0_1px_rgba(167,139,250,0.45)]"
                        : "text-sidebar-ink/85 hover:bg-white/[0.05] hover:text-white",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-[15px] shrink-0",
                        active ? "text-violet-400" : "text-sidebar-ink/80",
                      )}
                      strokeWidth={2}
                    />
                    <span
                      className={cn(
                        "truncate text-[11px] font-normal leading-none tracking-tight",
                        active && "text-white",
                      )}
                    >
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="px-1.5 pb-2">
        <div
          className="flex h-7 items-center gap-1.5 rounded-md bg-white/[0.05] px-1.5"
          title={state.apiOnline ? "API 在线" : "API 离线"}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              state.apiOnline
                ? "bg-lime-400 shadow-[0_0_5px_rgba(163,230,53,0.65)]"
                : "bg-zinc-500",
            )}
          />
          <span className="min-w-0 flex-1 truncate text-[11px] font-normal leading-none text-white/85">
            {state.apiOnline ? "在线" : "离线"}
          </span>
          <ChevronRight className="size-3 shrink-0 text-sidebar-muted" strokeWidth={2} />
        </div>
      </div>
    </aside>
  );
}
