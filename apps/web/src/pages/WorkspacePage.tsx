import { marked } from "marked";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { VditorEditor, getMarkdown } from "@/components/VditorEditor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { apiUpdateContent } from "../../modules/api";
import { metaLine, projectName } from "../../modules/content";
import { PLATFORM_LABEL } from "../../modules/labels";
import { activeContent, DEMO_BODY } from "../../modules/state";
import { useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

const PREVIEW_PLATFORMS = ["zhihu", "csdn", "wechat_oa", "stub"] as const;

export function WorkspacePage() {
  const {
    state,
    savedClock,
    setRight,
    setEditorSurface,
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
  const [title, setTitle] = useState(item?.title ?? "");
  const [body, setBody] = useState(item?.bodyMarkdown ?? DEMO_BODY);
  const [previewPlatform, setPreviewPlatform] = useState<string>("zhihu");
  const [agentInput, setAgentInput] = useState("");
  const persistTimer = useRef<number | undefined>(undefined);
  const persistGen = useRef(0);
  const suppressDirty = useRef(false);
  const editorReadyRef = useRef(false);

  const aliveDocs = useMemo(
    () => state.contents.filter((c) => !c.trash && c.projectId),
    [state.contents],
  );

  useEffect(() => {
    suppressDirty.current = true;
    if (item) {
      setTitle(item.title);
      setBody(item.bodyMarkdown);
      markSaved();
    } else {
      setTitle("未命名内容");
      setBody(DEMO_BODY);
    }
    suppressDirty.current = false;
  }, [item?.id, markSaved]);

  const schedulePersist = useCallback(() => {
    window.clearTimeout(persistTimer.current);
    const gen = ++persistGen.current;
    persistTimer.current = window.setTimeout(() => {
      const id = state.activeContentId;
      if (!id) return;
      const nextTitle = title.trim() || "未命名内容";
      const nextBody = editorReadyRef.current ? getMarkdown() : body;
      flushActiveFromEditor(nextTitle, nextBody);
      const current = state.contents.find((c) => c.id === id);
      if (!current) return;
      const updated = { ...current, title: nextTitle, bodyMarkdown: nextBody };
      void saveContent(updated).then(() => {
        if (gen !== persistGen.current) return;
        markSaved();
      });
    }, 600);
  }, [
    body,
    flushActiveFromEditor,
    markSaved,
    saveContent,
    state.activeContentId,
    state.contents,
    title,
  ]);

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!suppressDirty.current) {
      markDirty();
      schedulePersist();
    }
  }

  function handleBodyChange(md: string) {
    setBody(md);
    if (!suppressDirty.current) {
      markDirty();
      schedulePersist();
    }
  }

  async function handleProjectChange(projectId: string) {
    if (!item) return;
    await withApi(async () => {
      await apiUpdateContent(item.id, { projectId });
      updateContentLocal(item.id, { projectId });
    }, `已归属到「${projectName(state, projectId)}」`);
  }

  const previewHtml = useMemo(() => {
    const md = body || "_开始在编辑区输入 Markdown…_";
    return marked.parse(md) as string;
  }, [body]);

  const sideOpen = state.right === "platform" || state.right === "agent";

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

    let next = body;
    if (lower.includes("第二节") || lower.includes("要点")) {
      next = body.replace(
        /## 第二节[\s\S]*?(?=\n## |\n# |$)/,
        `## 第二节\n\n- 更短的要点 A\n- 更短的要点 B\n- 更短的要点 C\n\n`,
      );
      pushAgentMessage({ role: "agent", text: "已把第二节改成更短的要点，并直接写入正文。" });
    } else if (lower.includes("标题") || lower.includes("润色")) {
      const t = title.includes("·") ? title : `${title} · 精修版`;
      setTitle(t);
      next = body.replace(/^# .+$/m, `# ${t}`);
      pushAgentMessage({ role: "agent", text: "已优化标题，并同步正文一级标题。" });
    } else {
      next = `${body.trim()}\n\n> （OpenClaw 建议）补充一句收束：欢迎在评论区继续讨论。\n`;
      pushAgentMessage({ role: "agent", text: "已在文末补充一句收束，并直接写入正文。" });
    }
    setBody(next);
    markDirty();
    schedulePersist();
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

  const saveLabel = !state.activeContentId
    ? ""
    : state.dirty
      ? "未保存"
      : savedClock
        ? `已保存 ${savedClock}`
        : "已保存";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5">
        <Input
          className="max-w-md flex-1 font-display text-base font-semibold"
          placeholder="文档标题"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
        />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="default" size="sm" className="max-w-[10rem]">
              <span className="truncate">{item?.title ?? "切换文档"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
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

        {state.projects.length > 0 && (
          <Select
            value={item?.projectId ?? state.projects[0]!.id}
            onValueChange={handleProjectChange}
            disabled={!item}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="选择项目" />
            </SelectTrigger>
            <SelectContent>
              {state.projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <span className="text-xs text-muted">{item ? metaLine(state, item) : "演示编辑区"}</span>
        <span className="ml-auto text-xs text-muted">{saveLabel}</span>

        {!sideOpen && (
          <div className="flex gap-3">
            <Button variant="link" size="sm" onClick={() => setRight("platform")}>
              平台预览
            </Button>
            <Button variant="link" size="sm" onClick={() => setRight("agent")}>
              AI 助手
            </Button>
          </div>
        )}
      </div>

      {/* Editor + side panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className={cn("min-h-0 min-w-0 transition-[flex]", sideOpen ? "flex-[3]" : "flex-1")}>
          <VditorEditor
            value={body}
            surface={state.editorSurface}
            onChange={handleBodyChange}
            onSurfaceChange={setEditorSurface}
            onReady={() => {
              editorReadyRef.current = true;
              setEditorReady(true);
            }}
          />
        </div>

        {sideOpen && (
          <>
            <div className="w-px shrink-0 bg-line" />
            <aside className="flex min-h-0 min-w-0 flex-[2] flex-col bg-surface">
              <div className="flex items-center justify-between border-b border-line px-3 py-2">
                <Tabs
                  value={state.right === "agent" ? "agent" : "platform"}
                  onValueChange={(v) => setRight(v === "agent" ? "agent" : "platform")}
                >
                  <TabsList>
                    <TabsTrigger value="platform">平台预览</TabsTrigger>
                    <TabsTrigger value="agent">AI 助手</TabsTrigger>
                  </TabsList>
                </Tabs>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setRight("off")}
                  title="关闭侧栏"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {state.right === "platform" && (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="border-b border-line px-3 py-2">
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
                    <p className="mt-1 text-xs text-muted">
                      模拟「{PLATFORM_LABEL[previewPlatform] ?? previewPlatform}」发表效果 · 不会自动公开发布
                    </p>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4" data-skin={previewPlatform}>
                    <article className="prose prose-sm max-w-none">
                      <h1 className="font-display text-xl font-bold">{title.trim() || "无标题文档"}</h1>
                      <div
                        className="mt-4 text-sm leading-relaxed text-ink [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_code]:rounded [&_code]:bg-primary-soft [&_code]:px-1 [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-lg [&_p]:my-3"
                        dangerouslySetInnerHTML={{ __html: previewHtml }}
                      />
                    </article>
                  </div>
                </div>
              )}

              {state.right === "agent" && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex-1 space-y-3 overflow-y-auto p-3">
                    {state.agentMessages.map((m, i) => (
                      <div
                        key={i}
                        className={cn(
                          "rounded-lg px-3 py-2 text-sm",
                          m.role === "agent"
                            ? "bg-primary-soft text-ink"
                            : "ml-6 text-ink",
                        )}
                      >
                        <div className="mb-1 text-xs font-medium text-muted">
                          {m.role === "agent" ? "OpenClaw Agent" : "你"}
                        </div>
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={submitAgent} className="border-t border-line p-3">
                    <Textarea
                      placeholder="输入指令，例如：润色标题、缩短第二节…"
                      value={agentInput}
                      onChange={(e) => setAgentInput(e.target.value)}
                      rows={3}
                      className="mb-2 resize-none"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          submitAgent(e);
                        }
                      }}
                    />
                    <Button type="submit" variant="primary" size="sm" className="w-full">
                      发送
                    </Button>
                  </form>
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
