import Vditor from "vditor";
import "vditor/dist/index.css";

export type EditorSurface = "source" | "preview";

type Listener = (markdown: string) => void;
type SurfaceListener = (surface: EditorSurface) => void;

let vditor: Vditor | null = null;
let host: HTMLElement | null = null;
let markdownCache = "";
let surface: EditorSurface = "preview";
let onChange: Listener | null = null;
let onSurfaceRequest: SurfaceListener | null = null;
let ready: Promise<void> = Promise.resolve();
let readyResolve: (() => void) | null = null;

function vditorMode(next: EditorSurface): "sv" | "ir" {
  return next === "source" ? "sv" : "ir";
}

function remountMountPoint(): HTMLElement {
  if (!host) throw new Error("vditor host missing");
  host.innerHTML = `<div id="vditor"></div>`;
  return host.querySelector("#vditor") as HTMLElement;
}

function injectModeToggle(instance: Vditor, current: EditorSurface) {
  const toolbar = instance.vditor.toolbar?.element as HTMLElement | undefined;
  if (!toolbar) return;
  toolbar.querySelector(".ab-mode-toggle")?.remove();

  const wrap = document.createElement("div");
  wrap.className = "ab-mode-toggle";
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "编辑形态");
  wrap.innerHTML = `
    <button type="button" data-surface="source">源码</button>
    <button type="button" data-surface="preview">预览</button>
  `;
  wrap.querySelectorAll("button").forEach((btn) => {
    const mode = btn.getAttribute("data-surface") as EditorSurface;
    btn.classList.toggle("active", mode === current);
    btn.addEventListener("click", () => {
      if (mode === surface) return;
      onSurfaceRequest?.(mode);
    });
  });
  toolbar.appendChild(wrap);
}

function createInstance(mode: "sv" | "ir", value: string): Promise<Vditor> {
  const mount = remountMountPoint();
  return new Promise((resolve) => {
    const instance = new Vditor(mount, {
      value,
      height: "100%",
      mode,
      theme: "classic",
      icon: "ant",
      placeholder: "开始写作…支持 Markdown；预览形态下可直接点选编辑",
      cache: { enable: false },
      toolbarConfig: { pin: true },
      preview: {
        delay: 200,
        mode: mode === "sv" ? "editor" : "both",
        markdown: {
          toc: true,
          mark: true,
          footnotes: true,
          autoSpace: true,
        },
      },
      toolbar: [
        "headings",
        "bold",
        "italic",
        "strike",
        "|",
        "list",
        "ordered-list",
        "check",
        "|",
        "quote",
        "code",
        "inline-code",
        "link",
        "table",
        "|",
        "undo",
        "redo",
        "|",
        "fullscreen",
        "outline",
      ],
      after: () => {
        if (mode === "sv") {
          try {
            instance.setPreviewMode("editor");
          } catch {
            /* ignore */
          }
        }
        injectModeToggle(instance, surface);
        resolve(instance);
      },
      input: (val) => {
        markdownCache = val;
        onChange?.(val);
      },
    });
  });
}

export async function initEditor(opts: {
  host: HTMLElement;
  value?: string;
  surface?: EditorSurface;
  onChange?: Listener;
  onSurfaceRequest?: SurfaceListener;
}): Promise<void> {
  host = opts.host;
  markdownCache = opts.value ?? "";
  surface = opts.surface ?? "preview";
  onChange = opts.onChange ?? null;
  onSurfaceRequest = opts.onSurfaceRequest ?? null;
  await mountSurface(surface, markdownCache);
}

async function mountSurface(next: EditorSurface, value: string): Promise<void> {
  ready = new Promise((r) => {
    readyResolve = r;
  });
  if (vditor) {
    try {
      markdownCache = vditor.getValue();
    } catch {
      /* ignore */
    }
    try {
      vditor.destroy();
    } catch {
      /* ignore */
    }
    vditor = null;
  }
  const mode = vditorMode(next);
  surface = next;
  vditor = await createInstance(mode, value);
  markdownCache = value;
  readyResolve?.();
}

export async function setEditorSurface(next: EditorSurface): Promise<void> {
  if (next === surface && vditor) {
    injectModeToggle(vditor, next);
    return;
  }
  const value = getMarkdown();
  await mountSurface(next, value);
}

export function getEditorSurface(): EditorSurface {
  return surface;
}

export function getMarkdown(): string {
  if (vditor) {
    try {
      markdownCache = vditor.getValue();
    } catch {
      /* keep cache */
    }
  }
  return markdownCache;
}

export async function setMarkdown(markdown: string): Promise<void> {
  markdownCache = markdown;
  await ready;
  if (vditor) {
    vditor.setValue(markdown, true);
  } else if (host) {
    await mountSurface(surface, markdown);
  }
}

export function destroyEditor(): void {
  try {
    vditor?.destroy();
  } catch {
    /* ignore */
  }
  vditor = null;
}
