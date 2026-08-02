/** Bottom-right import progress panel (DOM + pure status copy). */

export type ImportProgressPhase = "reading" | "uploading" | "picking" | "done" | "partial" | "error";

export type ImportProgressState = {
  phase: ImportProgressPhase;
  title: string;
  detail: string;
  /** 0–1 when known; null = indeterminate */
  ratio: number | null;
};

export function formatImportProgress(state: ImportProgressState): {
  title: string;
  detail: string;
  tone: "busy" | "ok" | "warn" | "err";
} {
  const tone =
    state.phase === "done"
      ? "ok"
      : state.phase === "partial"
        ? "warn"
        : state.phase === "error"
          ? "err"
          : "busy";
  return { title: state.title, detail: state.detail, tone };
}

export function importReadingDetail(fileCount: number): string {
  return `正在读取 ${fileCount} 个文件…`;
}

export function importUploadingDetail(doneBatches: number, totalBatches: number, fileCount: number): string {
  return `正在上传 ${doneBatches}/${totalBatches} 批（共 ${fileCount} 个文件）…`;
}

export function importDoneDetail(created: number, skipped: number, errors: number): string {
  const errPart = errors ? `，错误 ${errors}` : "";
  return `新建 ${created}，跳过 ${skipped}${errPart}`;
}

/** Title / phase for batch import totals (0 success + N errors ≠ 「导入完成」). */
export function importResultPresentation(
  created: number,
  skipped: number,
  errors: number,
  firstError?: string,
): ImportProgressState {
  const base = importDoneDetail(created, skipped, errors);
  const detail =
    errors > 0 && firstError?.trim()
      ? `${base}。${firstError.trim()}`
      : base;
  if (errors === 0) {
    return { phase: "done", title: "导入完成", detail: base, ratio: 1 };
  }
  if (created === 0 && skipped === 0) {
    return { phase: "error", title: "导入失败", detail, ratio: null };
  }
  return { phase: "partial", title: "部分完成", detail, ratio: 1 };
}

export type ImportProgressHandle = {
  set: (state: ImportProgressState) => void;
  done: (detail: string) => void;
  fail: (detail: string) => void;
  /** Apply title/phase from importResultPresentation (success / partial / fail). */
  finish: (state: ImportProgressState) => void;
  close: () => void;
};

const PANEL_ID = "linggo-import-progress";

function ensurePanel(): HTMLElement {
  let el = document.getElementById(PANEL_ID);
  if (el) return el;
  el = document.createElement("div");
  el.id = PANEL_ID;
  el.className = "import-progress";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.innerHTML = `<strong class="import-progress-title"></strong><p class="import-progress-detail"></p><div class="import-progress-bar" hidden><i></i></div>`;
  document.body.appendChild(el);
  return el;
}

function paint(el: HTMLElement, state: ImportProgressState): void {
  const { title, detail, tone } = formatImportProgress(state);
  el.classList.toggle("is-ok", tone === "ok");
  el.classList.toggle("is-warn", tone === "warn");
  el.classList.toggle("is-err", tone === "err");
  el.classList.toggle("is-busy", tone === "busy");
  const titleEl = el.querySelector(".import-progress-title");
  const detailEl = el.querySelector(".import-progress-detail");
  const bar = el.querySelector(".import-progress-bar") as HTMLElement | null;
  const fill = el.querySelector(".import-progress-bar i") as HTMLElement | null;
  if (titleEl) titleEl.textContent = title;
  if (detailEl) detailEl.textContent = detail;
  if (bar && fill) {
    if (state.ratio == null || tone !== "busy") {
      bar.hidden = true;
    } else {
      bar.hidden = false;
      fill.style.width = `${Math.max(0, Math.min(1, state.ratio)) * 100}%`;
    }
  }
}

/** Show / reuse the bottom-right import progress panel. */
export function openImportProgress(title = "正在导入"): ImportProgressHandle {
  const el = ensurePanel();
  el.hidden = false;
  let dismissTimer: ReturnType<typeof setTimeout> | undefined;

  const clearDismiss = () => {
    if (dismissTimer != null) {
      clearTimeout(dismissTimer);
      dismissTimer = undefined;
    }
  };

  const scheduleDismiss = (ms: number) => {
    dismissTimer = setTimeout(() => handle.close(), ms);
  };

  const handle: ImportProgressHandle = {
    set(state) {
      clearDismiss();
      paint(el, state);
    },
    done(detail) {
      clearDismiss();
      paint(el, {
        phase: "done",
        title: "导入完成",
        detail,
        ratio: 1,
      });
      scheduleDismiss(3200);
    },
    fail(detail) {
      clearDismiss();
      paint(el, {
        phase: "error",
        title: "导入失败",
        detail,
        ratio: null,
      });
      scheduleDismiss(4800);
    },
    finish(state) {
      clearDismiss();
      paint(el, state);
      const ms = state.phase === "error" ? 5600 : state.phase === "partial" ? 4800 : 3200;
      scheduleDismiss(ms);
    },
    close() {
      clearDismiss();
      el.hidden = true;
    },
  };

  handle.set({
    phase: "reading",
    title,
    detail: "准备中…",
    ratio: null,
  });
  return handle;
}
