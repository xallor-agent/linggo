/** Workspace right-pane width drag — pure helpers + imperative binder. */

export const SIDE_WIDTH_KEY = "linggo.workspace.sideWidth";
export const SIDE_WIDTH_DEFAULT = 352;
/** Narrowest usable platform / agent pane. */
export const SIDE_WIDTH_MIN = 200;
/** Soft ceiling; real max is also limited by editor min width. */
export const SIDE_WIDTH_MAX = 1200;
/** Editor column must keep at least this many CSS pixels. */
export const EDITOR_WIDTH_MIN = 360;

export type SideWidthRange = { min: number; max: number };

export function resolveSideWidthRange(availableForPanes?: number): SideWidthRange {
  let max = SIDE_WIDTH_MAX;
  if (availableForPanes != null && Number.isFinite(availableForPanes)) {
    max = Math.min(
      SIDE_WIDTH_MAX,
      Math.max(SIDE_WIDTH_MIN, availableForPanes - EDITOR_WIDTH_MIN),
    );
  }
  return { min: SIDE_WIDTH_MIN, max };
}

export function clampSideWidth(n: number, availableForPanes?: number): number {
  const { min, max } = resolveSideWidthRange(availableForPanes);
  return Math.min(max, Math.max(min, n));
}

/** Dragging left (smaller clientX) widens the right pane. */
export function nextSideWidth(
  startW: number,
  startX: number,
  clientX: number,
  availableForPanes?: number,
): number {
  return clampSideWidth(startW + (startX - clientX), availableForPanes);
}

export function loadSideWidth(
  storage: Pick<Storage, "getItem"> | null | undefined = globalThis.localStorage,
): number {
  try {
    const n = Number(storage?.getItem(SIDE_WIDTH_KEY));
    if (Number.isFinite(n) && n >= SIDE_WIDTH_MIN && n <= SIDE_WIDTH_MAX) return n;
  } catch {
    /* ignore */
  }
  return SIDE_WIDTH_DEFAULT;
}

export function persistSideWidth(
  width: number,
  storage: Pick<Storage, "setItem"> | null | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(SIDE_WIDTH_KEY, String(clampSideWidth(width)));
  } catch {
    /* ignore */
  }
}

export type SideResizePointerDown = {
  button: number;
  clientX: number;
  pointerId: number;
  preventDefault: () => void;
  currentTarget: {
    setPointerCapture?: (pointerId: number) => void;
    releasePointerCapture?: (pointerId: number) => void;
  };
};

type MoveEv = { clientX: number; pointerId: number };

type RootLike = {
  addEventListener: (
    type: string,
    listener: (ev: MoveEv) => void,
    options?: boolean | { capture?: boolean },
  ) => void;
  removeEventListener: (
    type: string,
    listener: (ev: MoveEv) => void,
    options?: boolean | { capture?: boolean },
  ) => void;
};

/**
 * Drag binder that keeps working after the pointer leaves the separator
 * (e.g. into the Vditor editor on the left).
 *
 * Capture-phase window listeners run before the editor can swallow events.
 * Width is clamped against both SIDE_WIDTH_MIN and (available − EDITOR_WIDTH_MIN).
 */
export function bindSideResizeHandle(opts: {
  getWidth: () => number;
  onWidth: (width: number) => void;
  persist?: (width: number) => void;
  /** Width available for editor + side pane (exclude rail / separator). */
  getAvailableForPanes?: () => number | undefined;
  root?: RootLike;
}): {
  onPointerDown: (e: SideResizePointerDown) => void;
} {
  const root: RootLike =
    opts.root ??
    (typeof window !== "undefined"
      ? window
      : {
          addEventListener() {},
          removeEventListener() {},
        });

  return {
    onPointerDown(e: SideResizePointerDown) {
      if (e.button !== 0) return;
      e.preventDefault();
      const pointerId = e.pointerId;
      const el = e.currentTarget;
      const session = { startX: e.clientX, startW: opts.getWidth() };
      let width = session.startW;
      let active = true;

      const available = () => opts.getAvailableForPanes?.();

      const onMove = (ev: MoveEv) => {
        if (!active || ev.pointerId !== pointerId) return;
        width = nextSideWidth(session.startW, session.startX, ev.clientX, available());
        opts.onWidth(width);
      };
      const onUp = (ev: MoveEv) => {
        if (!active || ev.pointerId !== pointerId) return;
        active = false;
        root.removeEventListener("pointermove", onMove, true);
        root.removeEventListener("pointerup", onUp, true);
        root.removeEventListener("pointercancel", onUp, true);
        try {
          el.releasePointerCapture?.(ev.pointerId);
        } catch {
          /* already released */
        }
        opts.persist?.(width);
      };

      try {
        el.setPointerCapture?.(pointerId);
      } catch {
        /* optional */
      }
      root.addEventListener("pointermove", onMove, true);
      root.addEventListener("pointerup", onUp, true);
      root.addEventListener("pointercancel", onUp, true);
    },
  };
}

/** Legacy bubble-phase root binding — fails when the editor swallows moves. */
export function bindSideResizeOnRootBubble(opts: {
  root: RootLike;
  getWidth: () => number;
  onWidth: (width: number) => void;
}): {
  onPointerDown: (e: SideResizePointerDown) => void;
  dispose: () => void;
} {
  let session: { startX: number; startW: number } | null = null;

  const onMove = (ev: MoveEv) => {
    if (!session) return;
    opts.onWidth(nextSideWidth(session.startW, session.startX, ev.clientX));
  };
  const onUp = () => {
    session = null;
  };

  opts.root.addEventListener("pointermove", onMove, false);
  opts.root.addEventListener("pointerup", onUp, false);

  return {
    onPointerDown(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      session = { startX: e.clientX, startW: opts.getWidth() };
    },
    dispose() {
      opts.root.removeEventListener("pointermove", onMove, false);
      opts.root.removeEventListener("pointerup", onUp, false);
    },
  };
}
