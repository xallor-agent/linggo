import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, ChevronDown, Eye, ListTree, PanelRightClose, PanelRightOpen } from "lucide-react";
import { OutlinePanel } from "@/components/OutlinePanel";
import { VditorEditor } from "@/components/VditorEditor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDocumentSession } from "@/hooks/useDocumentSession";
import { usePlatformPreview } from "@/hooks/usePlatformPreview";
import { useScrollSync } from "@/hooks/useScrollSync";
import { isScrollSyncActive } from "@/lib/scroll-sync-pref";
import {
  bindSideResizeHandle,
  loadSideWidth,
  persistSideWidth,
} from "@/lib/side-resize";
import { apiUpdateContent } from "../../modules/api";
import { projectName } from "../../modules/content";
import { PLATFORM_LABEL } from "../../modules/labels";
import { activeContent } from "../../modules/state";
import type { EditorSurface } from "@/editor/EditorAdapter";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

const PREVIEW_PLATFORMS = [
  "zhihu",
  "wechat_oa",
  "csdn",
  "juejin",
  "jianshu",
  "cnblogs",
  "stub",
] as const;

function loadInitialSideWidth(): number {
  return loadSideWidth();
}

export function WorkspacePage() {
  const {
    state,
    savedClock,
    setRight,
    setEditorSurface,
    setPreviewPlatform,
    setEditorReady,
    openContent,
    updateContentLocal,
    markDirty,
    markSaved,
    flushActiveFromEditor,
    saveContent,
    pushAgentMessage,
    withApi,
  } = useApp();

  const item = activeContent(state);
  const previewPlatform = state.previewPlatform || "zhihu";
  const sideOpen =
    state.right === "platform" || state.right === "agent" || state.right === "outline";

  const session = useDocumentSession({
    item,
    activeContentId: state.activeContentId,
    dirty: state.dirty,
    savedClock,
    markDirty,
    markSaved,
    flushActiveFromEditor,
    saveContent,
  });

  useEffect(() => {
    setEditorReady(session.editorReady);
  }, [session.editorReady, setEditorReady]);

  const preview = usePlatformPreview({
    platform: previewPlatform,
    title: session.title,
    bodyMarkdown: session.body,
    enabled: state.right === "platform",
  });

  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollSync({
    enabled: isScrollSyncActive({
      scrollSync: state.scrollSync,
      platformPanelOpen: state.right === "platform",
      awaitingLibrary: session.awaitingLibrary,
    }),
    previewRef: previewScrollRef,
    revision: `${state.editorSurface}:${session.editorReadyTick}`,
  });

  const [agentInput, setAgentInput] = useState("");
  const [sideWidth, setSideWidth] = useState(loadInitialSideWidth);
  const sideWidthRef = useRef(sideWidth);
  sideWidthRef.current = sideWidth;
  const splitRowRef = useRef<HTMLDivElement | null>(null);

  const resize = useMemo(
    () =>
      bindSideResizeHandle({
        getWidth: () => sideWidthRef.current,
        getAvailableForPanes: () => {
          const row = splitRowRef.current;
          if (!row) return undefined;
          // row = editor + separator(12) + side + rail(44)
          return Math.max(0, row.clientWidth - 12 - 44);
        },
        onWidth: (w) => {
          sideWidthRef.current = w;
          setSideWidth(w);
          document.body.style.cursor = "col-resize";
          document.body.style.userSelect = "none";
        },
        persist: (w) => {
          document.body.style.cursor = "";
          document.body.style.userSelect = "";
          persistSideWidth(w);
        },
      }),
    [],
  );

  const aliveDocs = useMemo(
    () => state.contents.filter((c) => !c.trash && c.projectId),
    [state.contents],
  );

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    resize.onPointerDown(e);
  }

  async function handleProjectChange(projectId: string) {
    if (!item) return;
    await withApi(async () => {
      await apiUpdateContent(item.id, { projectId });
      updateContentLocal(item.id, { projectId });
    }, `已归属到「${projectName(state, projectId)}」`);
  }

  function demoAgentReply(userText: string) {
    const lower = userText.toLowerCase();
    if (
      lower.includes("notion") ||
      lower.includes("语雀") ||
      lower.includes("obsidian") ||
      lower.includes("拉取")
    ) {
      pushAgentMessage({
        role: "agent",
        text: "已识别导入意图。请打开内容库的导入入口选择来源与页面。",
      });
      return;
    }

    let next = session.body;
    const displayTitle = session.title.trim() || "未命名内容";
    if (lower.includes("第二节") || lower.includes("要点")) {
      next = session.body.replace(
        /## 第二节[\s\S]*?(?=\n## |\n# |$)/,
        `## 第二节\n\n- 更短的要点 A\n- 更短的要点 B\n- 更短的要点 C\n\n`,
      );
      pushAgentMessage({ role: "agent", text: "已把第二节改成更短的要点，并直接写入正文。" });
    } else if (lower.includes("标题") || lower.includes("润色")) {
      const t = displayTitle.includes("·") ? displayTitle : `${displayTitle} · 精修版`;
      session.handleTitleChange(t === "未命名内容" ? "" : t, { fromComposition: true });
      next = session.body.replace(/^# .+$/m, `# ${t}`);
      pushAgentMessage({ role: "agent", text: "已优化标题，并同步正文一级标题。" });
    } else {
      next = `${session.body.trim()}\n\n> （OpenClaw 建议）补充一句收束：欢迎在评论区继续讨论。\n`;
      pushAgentMessage({ role: "agent", text: "已在文末补充一句收束，并直接写入正文。" });
    }
    session.writeBody(next);
    setRight("agent");
    toast("已写入正文");
  }

  function submitAgent(e: React.FormEvent) {
    e.preventDefault();
    const text = agentInput.trim();
    if (!text) return;
    pushAgentMessage({ role: "user", text });
    setAgentInput("");
    demoAgentReply(text);
  }

  function toggleSidePanel() {
    if (sideOpen) setRight("off");
    else setRight("agent");
  }

  function setSurface(next: EditorSurface) {
    void setEditorSurface(next);
  }

  const hasMessages = state.agentMessages.length > 0;
  const syncHint = state.scrollSync ? "滚动与编辑区联动" : "滚动未联动";
  const previewHint = preview.busy
    ? "适配中…"
    : previewPlatform === "zhihu"
      ? `知乎适配：预览 SVG / 投递 PNG；${syncHint}`
      : previewPlatform === "wechat_oa"
        ? `微信公众号适配：内联样式 / 外链剥离；${syncHint}`
        : previewPlatform === "csdn"
          ? `CSDN 适配：Markdown 编辑器同源；${syncHint}`
          : previewPlatform === "stub"
            ? `原生 Markdown：GFM + 图表；${syncHint}`
            : `尚未接入正式适配器，暂用 GFM 预览；${syncHint}`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 bg-chrome px-4 py-2">
        <input
          className="min-w-0 max-w-[14rem] flex-1 border-0 bg-transparent font-display text-base font-semibold text-ink outline-none placeholder:text-muted"
          placeholder="未命名内容"
          value={session.title}
          onChange={(e) => session.handleTitleChange(e.target.value)}
          onCompositionStart={() => {
            session.titleComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            session.titleComposingRef.current = false;
            session.handleTitleChange(e.currentTarget.value, { fromComposition: true });
          }}
          autoComplete="off"
          aria-label="文档标题"
        />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="max-w-[9rem] text-xs text-muted">
              <span className="truncate">{item?.title ?? "切换文档"}</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
            {!aliveDocs.length ? (
              <div className="px-2.5 py-3 text-xs text-muted">内容库暂无文档</div>
            ) : (
              aliveDocs.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  className={cn(c.id === state.activeContentId && "bg-primary-soft font-medium")}
                  onClick={() => openContent(c.id)}
                >
                  <div className="min-w-0">
                    <div className="truncate">{c.title}</div>
                    <div className="truncate text-xs text-muted">
                      {projectName(state, c.projectId)}
                    </div>
                  </div>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {item && state.projects.length > 0 && (
          <Select value={item.projectId ?? undefined} onValueChange={handleProjectChange}>
            <SelectTrigger className="h-7 w-auto max-w-[10rem] gap-1 border-0 bg-transparent px-1.5 text-xs text-muted shadow-none hover:text-ink">
              <SelectValue placeholder="项目" />
            </SelectTrigger>
            <SelectContent>
              {state.projects.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs">
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="ml-auto flex items-center gap-0.5 rounded-md border border-line p-0.5">
          <button
            type="button"
            className={cn(
              "rounded px-2 py-1 text-xs transition-colors",
              state.editorSurface === "source"
                ? "bg-primary-soft font-medium text-ink"
                : "text-muted hover:text-ink",
            )}
            onClick={() => setSurface("source")}
          >
            源码
          </button>
          <button
            type="button"
            className={cn(
              "rounded px-2 py-1 text-xs transition-colors",
              state.editorSurface === "preview"
                ? "bg-primary-soft font-medium text-ink"
                : "text-muted hover:text-ink",
            )}
            title="所见即所得，不显示 # 等标记"
            onClick={() => setSurface("preview")}
          >
            排版
          </button>
        </div>
      </div>

      <div ref={splitRowRef} className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-h-0 min-w-0 flex-1">
          <VditorEditor
            value={session.body}
            surface={state.editorSurface}
            deferInit={session.awaitingLibrary}
            onChange={session.handleBodyChange}
            onReady={session.onEditorReady}
          />

          {state.activeContentId && session.saveLabel && (
            <div className="pointer-events-none absolute bottom-4 right-4 z-20">
              <span className="text-xs text-muted">{session.saveLabel}</span>
            </div>
          )}
        </div>

        {sideOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="调整侧栏宽度"
              title="拖动调整宽度"
              className="group relative z-30 flex w-3 shrink-0 cursor-col-resize touch-none items-center justify-center bg-transparent"
              data-testid="workspace-side-resize"
              onPointerDown={startResize}
            >
              <span className="pointer-events-none h-full w-px bg-transparent transition-colors group-hover:bg-line-strong group-active:bg-ink/40" />
            </div>
            <aside
              className="relative flex h-full min-w-0 shrink-0 flex-col bg-surface"
              style={{ width: sideWidth }}
              data-testid="workspace-side-pane"
            >
            {state.right === "platform" && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="space-y-1.5 border-b border-line px-3 py-2">
                  <Select value={previewPlatform} onValueChange={setPreviewPlatform}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PREVIEW_PLATFORMS.map((id) => (
                        <SelectItem key={id} value={id}>
                          {PLATFORM_LABEL[id] ?? id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] leading-snug text-muted">{previewHint}</p>
                </div>
                <div
                  ref={previewScrollRef}
                  className="platform-preview min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4"
                  data-skin={previewPlatform}
                >
                  <article className="platform-preview-article min-w-0 max-w-full">
                    <h1 className="platform-preview-title">
                      {session.title.trim() || "无标题文档"}
                    </h1>
                    <div
                      className="platform-preview-body min-w-0 max-w-full"
                      dangerouslySetInnerHTML={{ __html: preview.html }}
                    />
                  </article>
                </div>
              </div>
            )}

            {state.right === "agent" && (
              <div className="flex min-h-0 flex-1 flex-col">
                {hasMessages ? (
                  <>
                    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                      {state.agentMessages.map((m, i) => (
                        <div
                          key={i}
                          className={cn(
                            "rounded-lg px-3 py-2 text-sm",
                            m.role === "agent" ? "bg-primary-soft text-ink" : "ml-6 text-ink",
                          )}
                        >
                          <div className="mb-1 text-xs font-medium text-muted">
                            {m.role === "agent" ? "OpenClaw Agent" : "你"}
                          </div>
                          {m.text}
                        </div>
                      ))}
                    </div>
                    <AgentForm
                      agentInput={agentInput}
                      setAgentInput={setAgentInput}
                      onSubmit={submitAgent}
                    />
                  </>
                ) : (
                  <AgentForm
                    agentInput={agentInput}
                    setAgentInput={setAgentInput}
                    onSubmit={submitAgent}
                  />
                )}
              </div>
            )}

            {state.right === "outline" && <OutlinePanel bodyMarkdown={session.body} />}
            </aside>
          </>
        )}

        <aside className="flex w-11 shrink-0 flex-col items-center gap-1 border-l border-line bg-surface py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            title={sideOpen ? "关闭右侧分栏" : "打开右侧分栏"}
            onClick={toggleSidePanel}
          >
            {sideOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </Button>
          <div className="my-1 h-px w-6 bg-line" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn("h-9 w-9", state.right === "agent" && "bg-primary-soft text-ink")}
            title="AI 助手"
            onClick={() => setRight(state.right === "agent" ? "off" : "agent")}
          >
            <Bot className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn("h-9 w-9", state.right === "outline" && "bg-primary-soft text-ink")}
            title="大纲"
            onClick={() => setRight(state.right === "outline" ? "off" : "outline")}
          >
            <ListTree className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn("h-9 w-9", state.right === "platform" && "bg-primary-soft text-ink")}
            title="平台预览"
            onClick={() => setRight(state.right === "platform" ? "off" : "platform")}
          >
            <Eye className="h-4 w-4" />
          </Button>
        </aside>
      </div>
    </div>
  );
}

function AgentForm({
  agentInput,
  setAgentInput,
  onSubmit,
}: {
  agentInput: string;
  setAgentInput: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="p-3">
      <Textarea
        placeholder="输入指令，例如：润色标题、缩短第二节…"
        value={agentInput}
        onChange={(e) => setAgentInput(e.target.value)}
        rows={3}
        className="mb-2 resize-none"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSubmit(e);
          }
        }}
      />
      <Button type="submit" variant="primary" size="sm" className="w-full">
        发送
      </Button>
    </form>
  );
}
