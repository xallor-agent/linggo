import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bindSideResizeHandle,
  bindSideResizeOnRootBubble,
  clampSideWidth,
  EDITOR_WIDTH_MIN,
  loadSideWidth,
  nextSideWidth,
  persistSideWidth,
  resolveSideWidthRange,
  SIDE_WIDTH_DEFAULT,
  SIDE_WIDTH_MAX,
  SIDE_WIDTH_MIN,
} from "./side-resize.ts";

describe("side-resize math", () => {
  it("clamps to min/max", () => {
    assert.equal(clampSideWidth(100), SIDE_WIDTH_MIN);
    assert.equal(clampSideWidth(9999), SIDE_WIDTH_MAX);
    assert.equal(clampSideWidth(400), 400);
  });

  it("caps side width so editor keeps EDITOR_WIDTH_MIN", () => {
    const available = 800; // editor + side
    const range = resolveSideWidthRange(available);
    assert.equal(range.max, available - EDITOR_WIDTH_MIN);
    assert.equal(clampSideWidth(900, available), available - EDITOR_WIDTH_MIN);
  });

  it("allows narrowing below the old hard 280px floor down to SIDE_WIDTH_MIN", () => {
    assert.equal(nextSideWidth(280, 500, 560), 220);
    assert.equal(nextSideWidth(220, 500, 560), SIDE_WIDTH_MIN);
  });

  it("widens right pane when pointer moves left", () => {
    assert.equal(nextSideWidth(400, 500, 450), 450);
  });

  it("narrows right pane when pointer moves right", () => {
    assert.equal(nextSideWidth(400, 500, 560), 340);
  });

  it("load/persist round-trip via memory storage", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    assert.equal(loadSideWidth(storage), SIDE_WIDTH_DEFAULT);
    persistSideWidth(420, storage);
    assert.equal(loadSideWidth(storage), 420);
  });
});

type Listener = (ev: { clientX: number; pointerId: number }) => void;

function createFakeRoot() {
  const bubble = new Map<string, Set<Listener>>();
  const capture = new Map<string, Set<Listener>>();

  const bag = (options?: boolean | { capture?: boolean }) => {
    const useCapture =
      options === true || (typeof options === "object" && Boolean(options.capture));
    return useCapture ? capture : bubble;
  };

  return {
    addEventListener(
      type: string,
      listener: Listener,
      options?: boolean | { capture?: boolean },
    ) {
      const map = bag(options);
      if (!map.has(type)) map.set(type, new Set());
      map.get(type)!.add(listener);
    },
    removeEventListener(
      type: string,
      listener: Listener,
      options?: boolean | { capture?: boolean },
    ) {
      bag(options).get(type)?.delete(listener);
    },
    emitCapture(type: string, ev: { clientX: number; pointerId: number }) {
      for (const l of capture.get(type) ?? []) l(ev);
    },
  };
}

function createFakeSeparator() {
  return {
    setPointerCapture() {},
    releasePointerCapture() {},
  };
}

describe("side-resize binding — drag into editor (left of divider)", () => {
  it("legacy bubble-phase root misses moves swallowed by editor", () => {
    const root = createFakeRoot();
    const sep = createFakeSeparator();
    const widths: number[] = [];
    let width = 400;

    const ctl = bindSideResizeOnRootBubble({
      root,
      getWidth: () => width,
      onWidth: (w) => {
        width = w;
        widths.push(w);
      },
    });

    ctl.onPointerDown({
      button: 0,
      clientX: 800,
      pointerId: 1,
      preventDefault() {},
      currentTarget: sep,
    });

    assert.equal(widths.length, 0);
    ctl.dispose();
  });

  it("capture-phase binder keeps updating while pointer is over the editor (left)", () => {
    const root = createFakeRoot();
    const sep = createFakeSeparator();
    const widths: number[] = [];
    let width = 400;

    const ctl = bindSideResizeHandle({
      root,
      getWidth: () => width,
      onWidth: (w) => {
        width = w;
        widths.push(w);
      },
    });

    ctl.onPointerDown({
      button: 0,
      clientX: 800,
      pointerId: 1,
      preventDefault() {},
      currentTarget: sep,
    });

    root.emitCapture("pointermove", { clientX: 700, pointerId: 1 });
    root.emitCapture("pointermove", { clientX: 600, pointerId: 1 });
    assert.deepEqual(widths, [500, 600]);

    root.emitCapture("pointerup", { clientX: 600, pointerId: 1 });
    root.emitCapture("pointermove", { clientX: 500, pointerId: 1 });
    assert.deepEqual(widths, [500, 600]);
  });

  it("respects available pane budget while dragging right (narrow side)", () => {
    const root = createFakeRoot();
    const sep = createFakeSeparator();
    const widths: number[] = [];
    let width = 280;

    const ctl = bindSideResizeHandle({
      root,
      getWidth: () => width,
      getAvailableForPanes: () => 1000,
      onWidth: (w) => {
        width = w;
        widths.push(w);
      },
    });

    ctl.onPointerDown({
      button: 0,
      clientX: 500,
      pointerId: 1,
      preventDefault() {},
      currentTarget: sep,
    });

    // Drag right a lot — should reach SIDE_WIDTH_MIN, not stick at 280.
    root.emitCapture("pointermove", { clientX: 700, pointerId: 1 });
    assert.equal(widths.at(-1), SIDE_WIDTH_MIN);
  });
});
