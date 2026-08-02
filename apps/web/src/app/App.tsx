import { Sidebar } from "./Sidebar";
import { ContentPage } from "@/pages/ContentPage";
import { PublishPage } from "@/pages/PublishPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { WorkspacePage } from "@/pages/WorkspacePage";
import { useApp } from "./AppProvider";

export function App() {
  const { state } = useApp();

  return (
    <div className="flex h-full overflow-hidden bg-surface">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-surface">
        {state.view === "content" && <ContentPage />}
        {state.view === "workspace" && <WorkspacePage />}
        {state.view === "publish" && <PublishPage />}
        {state.view === "settings" && <SettingsPage />}
      </main>
    </div>
  );
}
