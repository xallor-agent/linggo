import { useMemo, useRef, useState } from "react";
import { ChevronDown, MoreHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { filterContents, listProjectNav, projectName, projectScopeLabel, resolveNewContentProjectId } from "../../modules/content";
import { buildMarkdownZip, downloadBlob, zipFileName } from "../../modules/export-zip";
import { SOURCE_LABEL, displayStageLabel } from "../../modules/labels";
import {
  collectMarkdownFromDirectoryHandle,
  collectMarkdownFromFileList,
  fileToImportPayload,
  snapshotFileList,
  type ImportPayloadFile,
} from "../../modules/local-md";
import {
  apiListProjectPlatformTargets,
  apiUpsertProjectPlatformTarget,
} from "../../modules/api";
import type { ContentStageFilter, LibraryStageAction, ProjectScope } from "../../modules/types";
import { formatDateTime } from "../../modules/util";
import { SEND_PLATFORMS, useApp } from "@/app/AppProvider";
import { toast } from "@/app/toast";

const STAGE_TABS: Array<{ key: ContentStageFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "drafting", label: "撰写中" },
  { key: "ready", label: "待发布" },
  { key: "published", label: "已发布" },
];

const STAGE_ACTIONS: Array<{ key: LibraryStageAction; label: string }> = [
  { key: "drafting", label: "撰写中" },
  { key: "ready", label: "待发布" },
  { key: "published", label: "已发布" },
];

type PickProjectMode = "content" | "import";

async function readAllDirectoryEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const out: FileSystemEntry[] = [];
  let batch: FileSystemEntry[];
  do {
    batch = await new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    out.push(...batch);
  } while (batch.length > 0);
  return out;
}

async function collectMarkdownFromEntry(
  entry: FileSystemEntry,
  prefix = "",
): Promise<ImportPayloadFile[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => {
      (entry as FileSystemFileEntry).file(resolve, reject);
    });
    const rel = prefix ? `${prefix}/${file.name}` : file.name;
    const payload = await fileToImportPayload(file, rel);
    return payload ? [payload] : [];
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const children = await readAllDirectoryEntries(reader);
    const nested = await Promise.all(
      children.map((child) =>
        collectMarkdownFromEntry(child, prefix ? `${prefix}/${child.name}` : child.name),
      ),
    );
    return nested.flat();
  }
  return [];
}

async function collectMarkdownFromDataTransfer(dt: DataTransfer): Promise<ImportPayloadFile[]> {
  const entries: FileSystemEntry[] = [];
  for (const item of dt.items) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }
  if (entries.length) {
    const nested = await Promise.all(entries.map((entry) => collectMarkdownFromEntry(entry)));
    return nested.flat();
  }
  const { files } = await collectMarkdownFromFileList(snapshotFileList(dt.files));
  return files;
}

export function ContentPage() {
  const {
    state,
    setSearch,
    setProjectScope,
    setStageFilter,
    toggleSelect,
    toggleSelectAll,
    openContent,
    createProject,
    createContent,
    renameProject,
    deleteProject,
    importMarkdownFiles,
    deleteContent,
    batchDelete,
    batchMove,
    setContentStage,
    renameContent,
    toggleSendPlatform,
    sendToPlatforms,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState("");
  const [pickProjectOpen, setPickProjectOpen] = useState(false);
  const [pickProjectMode, setPickProjectMode] = useState<PickProjectMode>("content");
  const [pickProjectId, setPickProjectId] = useState("");
  const [pendingImportFiles, setPendingImportFiles] = useState<ImportPayloadFile[]>([]);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [pendingSendIds, setPendingSendIds] = useState<string[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameOriginal, setRenameOriginal] = useState("");
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [pendingMoveIds, setPendingMoveIds] = useState<string[]>([]);
  const [renameProjectOpen, setRenameProjectOpen] = useState(false);
  const [renameProjectId, setRenameProjectId] = useState("");
  const [renameProjectValue, setRenameProjectValue] = useState("");
  const [jianshuNotebookId, setJianshuNotebookId] = useState("");
  const [jianshuNotebookName, setJianshuNotebookName] = useState("");
  const [juejinCategoryId, setJuejinCategoryId] = useState("");
  const [juejinCategoryName, setJuejinCategoryName] = useState("");
  const [juejinColumnId, setJuejinColumnId] = useState("");
  const [juejinColumnName, setJuejinColumnName] = useState("");
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deleteProjectId, setDeleteProjectId] = useState("");
  const [deleteProjectName, setDeleteProjectName] = useState("");
  const [deleteProjectConfirm, setDeleteProjectConfirm] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const skipRenameBlurRef = useRef(false);
  const renameComposingRef = useRef(false);

  const items = useMemo(() => filterContents(state), [state]);
  const visibleIds = useMemo(() => items.map((c) => c.id), [items]);
  const nav = useMemo(() => listProjectNav(state), [state]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => state.selectedIds.has(id));
  const someSelected = visibleIds.some((id) => state.selectedIds.has(id));

  const defaultProjectId = state.projects[0]?.id ?? "";

  function openNewProject() {
    setProjectNameInput("");
    setProjectDialogOpen(true);
  }

  async function confirmNewProject() {
    const ok = await createProject(projectNameInput);
    if (ok) setProjectDialogOpen(false);
  }

  async function handleNewContent() {
    if (!state.projects.length) {
      toast("请先新建一个项目");
      openNewProject();
      return;
    }
    const resolved = resolveNewContentProjectId(state);
    if (resolved === "pick") {
      setPickProjectMode("content");
      setPickProjectId(defaultProjectId);
      setPickProjectOpen(true);
      return;
    }
    await createContent(resolved);
  }

  async function confirmPickProject() {
    if (!pickProjectId) {
      toast("请选择项目");
      return;
    }
    setPickProjectOpen(false);
    if (pickProjectMode === "import") {
      const files = pendingImportFiles;
      setPendingImportFiles([]);
      await importMarkdownFiles(pickProjectId, files);
      return;
    }
    await createContent(pickProjectId);
  }

  async function startImport(files: ImportPayloadFile[]) {
    if (!files.length) {
      toast("没有可导入的 Markdown 文件");
      return;
    }
    if (!state.projects.length) {
      toast("请先新建一个项目");
      openNewProject();
      return;
    }
    if (state.projectScope !== "all") {
      await importMarkdownFiles(state.projectScope, files);
      return;
    }
    setPendingImportFiles(files);
    setPickProjectMode("import");
    setPickProjectId(defaultProjectId);
    setPickProjectOpen(true);
  }

  async function handlePickFiles() {
    fileInputRef.current?.click();
  }

  async function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = snapshotFileList(e.target.files);
    e.target.value = "";
    const { files } = await collectMarkdownFromFileList(raw);
    await startImport(files);
  }

  async function handlePickFolder() {
    const picker = (
      window as Window & {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      toast("请使用 Chrome/Edge，或将文件夹拖入列表区域");
      return;
    }
    try {
      const handle = await picker();
      const files = await collectMarkdownFromDirectoryHandle(handle);
      await startImport(files);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast(err instanceof Error ? err.message : "选择文件夹失败");
    }
  }

  function handleDragEnter(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    try {
      const files = await collectMarkdownFromDataTransfer(e.dataTransfer);
      await startImport(files);
    } catch (err) {
      toast(err instanceof Error ? err.message : "读取拖放文件失败");
    }
  }

  async function openRenameProject(projectId: string, name: string) {
    setRenameProjectId(projectId);
    setRenameProjectValue(name);
    setJianshuNotebookId("");
    setJianshuNotebookName("");
    setJuejinCategoryId("");
    setJuejinCategoryName("");
    setJuejinColumnId("");
    setJuejinColumnName("");
    setRenameProjectOpen(true);
    try {
      const targets = await apiListProjectPlatformTargets(projectId);
      const nb = targets.find(
        (t) => t.platform === "jianshu" && t.containerKind === "notebook",
      );
      if (nb) {
        setJianshuNotebookId(nb.remoteId);
        setJianshuNotebookName(nb.remoteName ?? "");
      }
      const cat = targets.find(
        (t) => t.platform === "juejin" && t.containerKind === "category",
      );
      if (cat) {
        setJuejinCategoryId(cat.remoteId);
        setJuejinCategoryName(cat.remoteName ?? "");
      }
      const col = targets.find(
        (t) => t.platform === "juejin" && t.containerKind === "column",
      );
      if (col) {
        setJuejinColumnId(col.remoteId);
        setJuejinColumnName(col.remoteName ?? "");
      }
    } catch {
      /* non-blocking: name rename still works */
    }
  }

  async function confirmRenameProject() {
    const ok = await renameProject(renameProjectId, renameProjectValue);
    if (!ok) return;
    try {
      await apiUpsertProjectPlatformTarget({
        projectId: renameProjectId,
        platform: "jianshu",
        containerKind: "notebook",
        remoteId: jianshuNotebookId.trim(),
        remoteName: jianshuNotebookName.trim() || null,
      });
      await apiUpsertProjectPlatformTarget({
        projectId: renameProjectId,
        platform: "juejin",
        containerKind: "category",
        remoteId: juejinCategoryId.trim(),
        remoteName: juejinCategoryName.trim() || null,
      });
      await apiUpsertProjectPlatformTarget({
        projectId: renameProjectId,
        platform: "juejin",
        containerKind: "column",
        remoteId: juejinColumnId.trim(),
        remoteName: juejinColumnName.trim() || null,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "平台落点绑定保存失败");
      return;
    }
    setRenameProjectOpen(false);
  }

  function openDeleteProject(projectId: string, name: string) {
    setDeleteProjectId(projectId);
    setDeleteProjectName(name);
    setDeleteProjectConfirm("");
    setDeleteProjectOpen(true);
  }

  async function confirmDeleteProject() {
    if (deleteProjectConfirm !== deleteProjectName) return;
    const ok = await deleteProject(deleteProjectId);
    if (ok) setDeleteProjectOpen(false);
  }

  function openDeleteConfirm(ids: string[]) {
    setPendingDeleteIds(ids);
    setDeleteDialogOpen(true);
  }

  async function confirmDelete() {
    if (pendingDeleteIds.length === 1) {
      await deleteContent(pendingDeleteIds[0]!);
    } else {
      await batchDelete(pendingDeleteIds);
    }
    setDeleteDialogOpen(false);
    setPendingDeleteIds([]);
  }

  function openSendDialog(ids: string[]) {
    const unique = [...new Set(ids)].filter((id) => state.contents.some((c) => c.id === id && !c.trash));
    if (!unique.length) {
      toast("请先选择要发送的内容");
      return;
    }
    setPendingSendIds(unique);
    setSendDialogOpen(true);
  }

  function confirmSend() {
    const platforms = [...state.sendSelected];
    sendToPlatforms(pendingSendIds, platforms);
    setSendDialogOpen(false);
    setPendingSendIds([]);
  }

  function openMoveDialog(ids: string[]) {
    const unique = [...new Set(ids)].filter((id) => state.contents.some((c) => c.id === id && !c.trash));
    if (!unique.length) {
      toast("请先选择要移动的内容");
      return;
    }
    if (!state.projects.length) {
      toast("请先新建一个项目");
      return;
    }
    setPendingMoveIds(unique);
    setMoveDialogOpen(true);
  }

  async function confirmMove(projectId: string) {
    await batchMove(pendingMoveIds, projectId);
    setMoveDialogOpen(false);
    setPendingMoveIds([]);
  }

  function handleBatchDownload() {
    const ids = [...state.selectedIds];
    const selected = state.contents.filter((c) => ids.includes(c.id));
    if (!selected.length) return;
    try {
      const zip = buildMarkdownZip(
        selected.map((c) => ({ title: c.title, bodyMarkdown: c.bodyMarkdown })),
      );
      downloadBlob(zipFileName(projectScopeLabel(state, state.projectScope)), zip);
      toast(`已导出 ${selected.length} 篇`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "导出失败");
    }
  }

  function startRename(id: string, title: string) {
    setRenamingId(id);
    setRenameOriginal(title);
    // Keep input empty so the original title shows as gray placeholder background.
    setRenameValue("");
  }

  function cancelRename() {
    skipRenameBlurRef.current = true;
    setRenamingId(null);
    setRenameValue("");
    setRenameOriginal("");
  }

  async function finishRename() {
    if (skipRenameBlurRef.current) {
      skipRenameBlurRef.current = false;
      return;
    }
    if (renameComposingRef.current) return;
    if (!renamingId) return;
    const id = renamingId;
    const original = renameOriginal;
    const value = renameValue.trim();
    setRenamingId(null);
    setRenameValue("");
    setRenameOriginal("");
    // No typed text → restore original (do not call API; empty would become「未命名内容」).
    if (!value || value === original.trim()) return;
    await renameContent(id, value);
  }

  const showProjectCol = state.projectScope === "all";

  return (
    <div className="flex h-full min-h-0">
      {/* Project rail */}
      <aside className="flex w-44 shrink-0 flex-col border-r border-line bg-surface">
        <div className="border-b border-line p-2">
          <Input
            type="search"
            placeholder="搜索标题…"
            value={state.search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div className="flex items-center justify-between px-2 py-1.5 text-[0.65rem] font-medium text-muted">
          <span>项目</span>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={openNewProject} title="新建项目">
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
        <nav className="flex-1 overflow-y-auto px-1.5 pb-2">
          {nav.map((p) => (
            <div
              key={String(p.key)}
              className={cn(
                "group mb-0.5 flex items-center rounded-md",
                state.projectScope === p.key && "bg-primary-soft",
              )}
            >
              <button
                type="button"
                onClick={() => setProjectScope(p.key as ProjectScope)}
                className={cn(
                  "min-w-0 flex-1 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                  state.projectScope === p.key
                    ? "font-medium text-ink"
                    : "text-muted hover:bg-primary-soft hover:text-ink",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate">{p.label}</span>
                  <span className="shrink-0 text-xs tabular-nums opacity-70">{p.count}</span>
                </span>
              </button>
              {p.renamable && p.projectId && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="mr-0.5 h-6 w-6 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                      title="项目操作"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onClick={() => openRenameProject(p.projectId!, p.label)}>
                      项目设置
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-danger focus:text-danger"
                      onClick={() => openDeleteProject(p.projectId!, p.label)}
                    >
                      删除
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main list */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div className="flex items-baseline gap-2">
            <h1 className="font-display text-lg font-semibold">
              {projectScopeLabel(state, state.projectScope)}
            </h1>
            <span className="text-sm text-muted">{items.length} 篇</span>
          </div>
          <div className="flex items-center gap-4">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="link" size="sm">
                  本地
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handlePickFiles}>选择文件…</DropdownMenuItem>
                <DropdownMenuItem onClick={handlePickFolder}>选择文件夹…</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="link" size="sm" onClick={handleNewContent}>
              新建
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,text/markdown"
              multiple
              className="hidden"
              onChange={handleFileInputChange}
            />
          </div>
        </div>

        <div className="flex gap-4 border-b border-line px-5 py-2">
          {STAGE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStageFilter(t.key)}
              className={cn(
                "pb-1.5 text-sm transition-colors",
                state.stageFilter === t.key
                  ? "border-b border-ink font-medium text-ink"
                  : "border-b border-transparent text-muted hover:text-ink",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {state.selectedIds.size > 0 && (
          <div className="flex items-center gap-4 border-b border-line px-5 py-2 text-sm">
            <span className="text-muted">已选 {state.selectedIds.size}</span>
            <Button variant="link" size="sm" onClick={() => openDeleteConfirm([...state.selectedIds])}>
              删除
            </Button>
            <Button variant="link" size="sm" onClick={() => openMoveDialog([...state.selectedIds])}>
              移动
            </Button>
            <Button variant="link" size="sm" onClick={handleBatchDownload}>
              下载 ZIP
            </Button>
            <Button variant="link" size="sm" onClick={() => openSendDialog([...state.selectedIds])}>
              发送到平台草稿
            </Button>
          </div>
        )}

        <div
          className={cn(
            "relative flex-1 overflow-y-auto px-5 py-3 transition-colors",
            isDragging && "bg-primary-soft",
          )}
          onDragEnter={handleDragEnter}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {isDragging && (
            <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center border border-dashed border-line-strong text-sm text-muted">
              松开以导入 Markdown 文件或文件夹
            </div>
          )}
          {!state.projects.length ? (
            <p className="py-12 text-center text-sm text-muted">
              还没有项目。点左侧 <strong className="text-ink">+</strong> 创建第一个项目。
            </p>
          ) : !items.length ? (
            <p className="py-12 text-center text-sm text-muted">
              {state.search
                ? `没有匹配「${state.search}」的内容。`
                : "暂无内容。点击「新建」开始写作，或使用「本地」/ 拖放导入 Markdown。"}
            </p>
          ) : (
            <div className="min-w-0 overflow-hidden">
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className="w-10 px-3 py-2">
                      <Checkbox
                        checked={allSelected ? true : someSelected ? "indeterminate" : false}
                        onCheckedChange={() => toggleSelectAll(visibleIds)}
                        aria-label="全选"
                      />
                    </th>
                    <th className="min-w-0 px-3 py-2 font-medium">标题</th>
                    <th className="hidden w-14 px-3 py-2 font-medium sm:table-cell">来源</th>
                    <th className="w-16 px-3 py-2 font-medium">阶段</th>
                    {showProjectCol && (
                      <th className="hidden w-24 px-3 py-2 font-medium md:table-cell">项目</th>
                    )}
                    <th className="hidden w-28 px-3 py-2 font-medium lg:table-cell">更新</th>
                    <th className="w-44 px-3 py-2 sm:w-52" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => (
                    <tr
                      key={c.id}
                      className={cn(
                        "border-b border-line last:border-0 transition-colors hover:bg-primary-soft/70",
                        state.selectedIds.has(c.id) && "bg-primary-soft",
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <Checkbox
                          checked={state.selectedIds.has(c.id)}
                          onCheckedChange={() => toggleSelect(c.id, { visibleIds })}
                          aria-label="选择"
                        />
                      </td>
                      <td className="min-w-0 overflow-hidden px-3 py-2.5">
                        {renamingId === c.id ? (
                          <div className="relative min-w-0 max-w-full overflow-hidden">
                            {!renameValue && (
                              <span
                                className="pointer-events-none absolute inset-0 truncate font-medium text-muted"
                                aria-hidden
                              >
                                {renameOriginal}
                              </span>
                            )}
                            <input
                              autoFocus
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onCompositionStart={() => {
                                renameComposingRef.current = true;
                              }}
                              onCompositionEnd={(e) => {
                                renameComposingRef.current = false;
                                setRenameValue(e.currentTarget.value);
                              }}
                              onBlur={() => void finishRename()}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing || renameComposingRef.current) return;
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  e.currentTarget.blur();
                                }
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  cancelRename();
                                }
                              }}
                              className="relative w-full min-w-0 truncate bg-transparent p-0 font-medium text-ink outline-none caret-[var(--color-ink)]"
                              aria-label="重命名"
                              placeholder=""
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="block w-full min-w-0 truncate text-left font-medium hover:opacity-70"
                            title={`${c.title}（点击改标题；打开请用右侧「编辑」）`}
                            onClick={() => startRename(c.id, c.title)}
                          >
                            {c.title}
                          </button>
                        )}
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 sm:table-cell">
                        <span className="text-xs text-muted">{SOURCE_LABEL[c.source]}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="text-xs text-muted hover:text-ink"
                            >
                              {displayStageLabel(c.stage)}
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            {STAGE_ACTIONS.map((s) => (
                              <DropdownMenuItem
                                key={s.key}
                                onClick={() => setContentStage(c.id, s.key)}
                              >
                                {s.label}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                      {showProjectCol && (
                        <td className="hidden min-w-0 truncate whitespace-nowrap px-3 py-2.5 text-muted md:table-cell">
                          {projectName(state, c.projectId)}
                        </td>
                      )}
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-xs text-muted lg:table-cell">
                        {formatDateTime(c.updatedAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            variant="link"
                            size="sm"
                            className="h-8 px-1.5"
                            onClick={() => openContent(c.id)}
                          >
                            编辑
                          </Button>
                          <Button
                            variant="link"
                            size="sm"
                            className="h-8 px-1.5"
                            onClick={() => openSendDialog([c.id])}
                          >
                            发送
                          </Button>
                          <Button
                            variant="link"
                            size="sm"
                            className="h-8 px-1.5"
                            onClick={() => openMoveDialog([c.id])}
                          >
                            移动
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                className="text-danger focus:text-danger"
                                onClick={() => openDeleteConfirm([c.id])}
                              >
                                删除
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* New project dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建项目</DialogTitle>
            <DialogDescription>项目用于组织你的内容文档。</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder="项目名称"
            value={projectNameInput}
            onChange={(e) => setProjectNameInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirmNewProject()}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setProjectDialogOpen(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={confirmNewProject}>
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pick project for new content / import */}
      <Dialog open={pickProjectOpen} onOpenChange={setPickProjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pickProjectMode === "import" ? "选择导入目标项目" : "选择归属项目"}</DialogTitle>
            <DialogDescription>
              {pickProjectMode === "import"
                ? `将 ${pendingImportFiles.length} 个 Markdown 文件导入到所选项目。`
                : "新建内容需要归属到一个项目。"}
            </DialogDescription>
          </DialogHeader>
          <Select value={pickProjectId} onValueChange={setPickProjectId}>
            <SelectTrigger>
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
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPickProjectOpen(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={confirmPickProject}>
              {pickProjectMode === "import" ? "开始导入" : "继续"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move to project */}
      <Dialog
        open={moveDialogOpen}
        onOpenChange={(open) => {
          setMoveDialogOpen(open);
          if (!open) setPendingMoveIds([]);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>移动到项目</DialogTitle>
            <DialogDescription>
              将 {pendingMoveIds.length} 篇内容移动到所选项目。
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
            {state.projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className="rounded-md px-3 py-2 text-left text-sm hover:bg-primary-soft"
                onClick={() => void confirmMove(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setMoveDialogOpen(false)}>
              取消
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Project settings (name + platform landing binds) */}
      <Dialog open={renameProjectOpen} onOpenChange={setRenameProjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>项目设置</DialogTitle>
            <DialogDescription>
              修改名称；可选粘贴平台落点 ID。未绑定：简书默认首个文集；掘金分类为 0、专栏为空（直发才带专栏）。
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder="项目名称"
            value={renameProjectValue}
            onChange={(e) => setRenameProjectValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirmRenameProject()}
          />
          <Input
            placeholder="简书文集 ID（可留空）"
            value={jianshuNotebookId}
            onChange={(e) => setJianshuNotebookId(e.target.value)}
          />
          <Input
            placeholder="简书文集名称（可选，仅展示）"
            value={jianshuNotebookName}
            onChange={(e) => setJianshuNotebookName(e.target.value)}
          />
          <Input
            placeholder="掘金分类 ID（可留空）"
            value={juejinCategoryId}
            onChange={(e) => setJuejinCategoryId(e.target.value)}
          />
          <Input
            placeholder="掘金分类名称（可选，仅展示）"
            value={juejinCategoryName}
            onChange={(e) => setJuejinCategoryName(e.target.value)}
          />
          <Input
            placeholder="掘金专栏 ID（可留空；仅直发）"
            value={juejinColumnId}
            onChange={(e) => setJuejinColumnId(e.target.value)}
          />
          <Input
            placeholder="掘金专栏名称（可选，仅展示）"
            value={juejinColumnName}
            onChange={(e) => setJuejinColumnName(e.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameProjectOpen(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={confirmRenameProject} disabled={!renameProjectValue.trim()}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete project (type to confirm) */}
      <Dialog open={deleteProjectOpen} onOpenChange={setDeleteProjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除项目</DialogTitle>
            <DialogDescription>
              将永久删除项目「{deleteProjectName}」及其全部内容。请输入项目名称以确认。
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            placeholder={deleteProjectName}
            value={deleteProjectConfirm}
            onChange={(e) => setDeleteProjectConfirm(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirmDeleteProject()}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteProjectOpen(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              onClick={confirmDeleteProject}
              disabled={deleteProjectConfirm !== deleteProjectName}
            >
              删除项目
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>
              确定删除选中的 {pendingDeleteIds.length} 篇内容？此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send dialog */}
      <Dialog open={sendDialogOpen} onOpenChange={setSendDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>发送到平台草稿</DialogTitle>
            <DialogDescription>
              将 {pendingSendIds.length} 篇内容加入发布队列（演示）。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {SEND_PLATFORMS.map((p) => {
              const on = state.sendSelected.has(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleSendPlatform(p.id)}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left transition-colors",
                    on ? "border-line-strong bg-primary-soft" : "border-line hover:border-line-strong",
                  )}
                >
                  <strong className="text-sm">{p.name}</strong>
                  <span className="mt-0.5 block text-xs text-muted">{p.hint}</span>
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSendDialogOpen(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={confirmSend}>
              加入队列
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
