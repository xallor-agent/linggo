import Vditor from "vditor";
import "vditor/dist/index.css";
import { findVditorScrollRoot } from "./findScrollRoot";

export type EditorSurface = "source" | "preview";

type ChangeListener = (markdown: string) => void;

const FULLSCREEN_HTML_CLASS = "linggo-editor-fullscreen";

/**
 * Thin adapter around a single Vditor instance.
 * Workspace code should talk to this — not poke Vditor DOM class names.
 */
export class EditorAdapter {
  private vditor: Vditor | null = null;
  private host: HTMLElement | null = null;
  private markdownCache = "";
  private surface: EditorSurface = "preview";
  private onChange: ChangeListener | null = null;
  private ready: Promise<void> = Promise.resolve();
  private readyResolve: (() => void) | null = null;
  private fullscreenObserver: MutationObserver | null = null;

  /** The element that fires scroll events (for dual-pane sync). */
  getScrollRoot(): HTMLElement | null {
    if (!this.host) return null;
    return findVditorScrollRoot(this.host);
  }

  getSurface(): EditorSurface {
    return this.surface;
  }

  getMarkdown(): string {
    if (this.vditor) {
      try {
        this.markdownCache = this.vditor.getValue();
      } catch {
        /* keep cache */
      }
    }
    return this.markdownCache;
  }

  async mount(opts: {
    host: HTMLElement;
    value?: string;
    surface?: EditorSurface;
    onChange?: ChangeListener;
  }): Promise<void> {
    this.host = opts.host;
    this.markdownCache = opts.value ?? "";
    this.surface = opts.surface ?? "preview";
    this.onChange = opts.onChange ?? null;
    await this.mountSurface(this.surface, this.markdownCache);
  }

  async setMarkdown(markdown: string): Promise<void> {
    this.markdownCache = markdown;
    await this.ready;
    if (this.vditor) {
      this.vditor.setValue(markdown, true);
    } else if (this.host) {
      await this.mountSurface(this.surface, markdown);
    }
  }

  async setSurface(next: EditorSurface): Promise<void> {
    if (next === this.surface && this.vditor) return;
    const value = this.getMarkdown();
    await this.mountSurface(next, value);
  }

  destroy(): void {
    this.fullscreenObserver?.disconnect();
    this.fullscreenObserver = null;
    this.syncFullscreenClass(null);
    try {
      this.vditor?.destroy();
    } catch {
      /* ignore */
    }
    this.vditor = null;
  }

  private vditorMode(next: EditorSurface): "sv" | "wysiwyg" {
    return next === "source" ? "sv" : "wysiwyg";
  }

  private syncFullscreenClass(el: HTMLElement | null | undefined) {
    const on = !!el?.classList.contains("vditor--fullscreen");
    document.documentElement.classList.toggle(FULLSCREEN_HTML_CLASS, on);
    if (!on) document.body.style.overflow = "";
  }

  private watchFullscreen(el: HTMLElement) {
    this.fullscreenObserver?.disconnect();
    this.syncFullscreenClass(el);
    this.fullscreenObserver = new MutationObserver(() => this.syncFullscreenClass(el));
    this.fullscreenObserver.observe(el, { attributes: true, attributeFilter: ["class"] });
  }

  private remountMountPoint(): HTMLElement {
    if (!this.host) throw new Error("vditor host missing");
    this.host.innerHTML = `<div id="vditor"></div>`;
    return this.host.querySelector("#vditor") as HTMLElement;
  }

  private createInstance(mode: "sv" | "wysiwyg", value: string): Promise<Vditor> {
    const mount = this.remountMountPoint();
    return new Promise((resolve) => {
      const instance = new Vditor(mount, {
        value,
        height: "100%",
        mode,
        theme: "classic",
        icon: "ant",
        placeholder:
          mode === "sv"
            ? "开始写作…Markdown 源码"
            : "开始写作…所见即所得，可直接点选编辑",
        cache: { enable: false },
        toolbarConfig: { pin: true },
        fullscreen: { index: 2400 },
        preview: {
          delay: 200,
          maxWidth: 100000,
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
          const root = instance.vditor?.element as HTMLElement | undefined;
          if (root) this.watchFullscreen(root);
          resolve(instance);
        },
        input: (val) => {
          this.markdownCache = val;
          this.onChange?.(val);
        },
      });
    });
  }

  private async mountSurface(next: EditorSurface, value: string): Promise<void> {
    this.ready = new Promise((r) => {
      this.readyResolve = r;
    });
    if (this.vditor) {
      try {
        this.markdownCache = this.vditor.getValue();
      } catch {
        /* ignore */
      }
      this.fullscreenObserver?.disconnect();
      this.fullscreenObserver = null;
      this.syncFullscreenClass(null);
      try {
        this.vditor.destroy();
      } catch {
        /* ignore */
      }
      this.vditor = null;
    }
    const mode = this.vditorMode(next);
    this.surface = next;
    this.vditor = await this.createInstance(mode, value);
    this.markdownCache = value;
    this.readyResolve?.();
  }
}

/** App-wide workbench editor (one pane today). */
export const workbenchEditor = new EditorAdapter();
