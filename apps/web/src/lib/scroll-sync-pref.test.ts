import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadUiPrefs, saveUiPrefs } from "../../modules/persist.ts";
import { createInitialState } from "../../modules/state.ts";
import { isScrollSyncActive, resolveScrollSyncPref } from "./scroll-sync-pref.ts";

describe("scrollSync preference", () => {
  it("defaults to ON when pref is missing or invalid", () => {
    assert.equal(resolveScrollSyncPref(undefined), true);
    assert.equal(resolveScrollSyncPref(null), true);
    assert.equal(resolveScrollSyncPref("false"), true);
    assert.equal(resolveScrollSyncPref(0), true);
  });

  it("honors explicit boolean prefs", () => {
    assert.equal(resolveScrollSyncPref(true), true);
    assert.equal(resolveScrollSyncPref(false), false);
  });

  it("only activates when pref ON, platform panel open, and doc ready", () => {
    assert.equal(
      isScrollSyncActive({
        scrollSync: true,
        platformPanelOpen: true,
        awaitingLibrary: false,
      }),
      true,
    );
    assert.equal(
      isScrollSyncActive({
        scrollSync: false,
        platformPanelOpen: true,
        awaitingLibrary: false,
      }),
      false,
      "settings toggle OFF must disable sync",
    );
    assert.equal(
      isScrollSyncActive({
        scrollSync: true,
        platformPanelOpen: false,
        awaitingLibrary: false,
      }),
      false,
      "closed platform panel must not bind sync",
    );
    assert.equal(
      isScrollSyncActive({
        scrollSync: true,
        platformPanelOpen: true,
        awaitingLibrary: true,
      }),
      false,
      "awaiting library must not bind sync",
    );
  });
});

describe("scrollSync persistence", () => {
  const UI_KEY = "linggo.web.ui.v1";

  function withMemoryLocalStorage(run: () => void) {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    };
    const prev = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      value: storage,
      configurable: true,
      writable: true,
    });
    try {
      run();
    } finally {
      if (prev) Object.defineProperty(globalThis, "localStorage", prev);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }

  it("round-trips scrollSync=false through saveUiPrefs / loadUiPrefs", () => {
    withMemoryLocalStorage(() => {
      saveUiPrefs({
        projectScope: "all",
        publishTasks: [],
        scrollSync: false,
      });
      const raw = globalThis.localStorage.getItem(UI_KEY);
      assert.ok(raw);
      assert.equal(JSON.parse(raw!).scrollSync, false);

      const prefs = loadUiPrefs();
      assert.equal(prefs?.scrollSync, false);
      assert.equal(resolveScrollSyncPref(prefs?.scrollSync), false);
    });
  });

  it("round-trips scrollSync=true through saveUiPrefs / loadUiPrefs", () => {
    withMemoryLocalStorage(() => {
      saveUiPrefs({
        projectScope: "all",
        publishTasks: [],
        scrollSync: true,
      });
      const prefs = loadUiPrefs();
      assert.equal(prefs?.scrollSync, true);
      assert.equal(resolveScrollSyncPref(prefs?.scrollSync), true);
    });
  });

  it("ignores non-boolean scrollSync in stored JSON", () => {
    withMemoryLocalStorage(() => {
      globalThis.localStorage.setItem(
        UI_KEY,
        JSON.stringify({
          version: 1,
          projectScope: "all",
          publishTasks: [],
          savedAt: "",
          scrollSync: "nope",
        }),
      );
      const prefs = loadUiPrefs();
      assert.equal(prefs?.scrollSync, undefined);
      assert.equal(resolveScrollSyncPref(prefs?.scrollSync), true);
    });
  });

  it("createInitialState defaults scrollSync to true when prefs absent", () => {
    withMemoryLocalStorage(() => {
      const state = createInitialState();
      assert.equal(state.scrollSync, true);
    });
  });

  it("createInitialState restores scrollSync=false from prefs", () => {
    withMemoryLocalStorage(() => {
      saveUiPrefs({
        projectScope: "all",
        publishTasks: [],
        scrollSync: false,
      });
      const state = createInitialState();
      assert.equal(state.scrollSync, false);
    });
  });
});
