import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  checkJianshuAuth,
  interpretJianshuNotebooksResponse,
  interpretJianshuSettingsResponse,
  assertJianshuSession,
} from "./auth.js";
import { authResultToUiState } from "../shared/auth-ui.js";

describe("interpretJianshuSettingsResponse", () => {
  it("200 + nickname → ok", () => {
    const r = interpretJianshuSettingsResponse({
      status: 200,
      json: { data: { nickname: "大康", avatar: "https://cdn/u/123/a.jpg" } },
    });
    assert.equal(r?.ok, true);
    assert.equal(r?.name, "大康");
  });

  it("401 → need_login (no code)", () => {
    const r = interpretJianshuSettingsResponse({ status: 401, json: null });
    assert.equal(r?.ok, false);
    assert.equal(r?.code, undefined);
  });

  it("403 → probe_blocked (not need_login)", () => {
    const r = interpretJianshuSettingsResponse({ status: 403, json: null });
    assert.equal(r?.ok, false);
    assert.equal(r?.code, "probe_blocked");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });

  it("200 empty nick → null (do not need_login yet)", () => {
    const r = interpretJianshuSettingsResponse({ status: 200, json: { data: {} } });
    assert.equal(r, null);
  });

  it("networkError → probe_network", () => {
    const r = interpretJianshuSettingsResponse({ status: 0, json: null, networkError: true });
    assert.equal(r?.code, "probe_network");
  });
});

describe("interpretJianshuNotebooksResponse", () => {
  it("list with id → ok", () => {
    const r = interpretJianshuNotebooksResponse({
      status: 200,
      json: [{ id: 9, name: "日记" }],
    });
    assert.equal(r?.ok, true);
    assert.equal(r?.name, "日记");
    assert.equal(r?.id, "9");
  });

  it("empty array never elevates", () => {
    assert.equal(interpretJianshuNotebooksResponse({ status: 200, json: [] }), null);
  });

  it("403 → probe_blocked", () => {
    const r = interpretJianshuNotebooksResponse({ status: 403, json: null });
    assert.equal(r?.code, "probe_blocked");
  });
});

describe("checkJianshuAuth integration", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("settings nick wins", async () => {
    mock.method(globalThis, "fetch", async (url) => {
      if (String(url).includes("settings/basic")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { nickname: "大康", avatar: "/x/y/z/uid/a.png" } }),
        };
      }
      throw new Error("unexpected " + url);
    });
    const r = await checkJianshuAuth();
    assert.equal(r.ok, true);
    assert.equal(r.name, "大康");
  });

  it("settings 403 + notebooks with id → ok", async () => {
    mock.method(globalThis, "fetch", async (url) => {
      if (String(url).includes("settings/basic")) {
        return { ok: false, status: 403, json: async () => null };
      }
      if (String(url).includes("/author/notebooks")) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 1, name: "文集A" }],
        };
      }
      throw new Error("unexpected " + url);
    });
    const r = await checkJianshuAuth();
    assert.equal(r.ok, true);
    assert.equal(r.name, "文集A");
  });

  it("settings 403 + empty notebooks → probe_blocked (not need_login)", async () => {
    mock.method(globalThis, "fetch", async (url) => {
      if (String(url).includes("settings/basic")) {
        return { ok: false, status: 403, json: async () => null };
      }
      if (String(url).includes("/author/notebooks")) {
        return { ok: true, status: 200, json: async () => [] };
      }
      throw new Error("unexpected " + url);
    });
    const r = await checkJianshuAuth();
    assert.equal(r.ok, false);
    assert.equal(r.code, "probe_blocked");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });

  it("both probes throw → probe_network", async () => {
    mock.method(globalThis, "fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const r = await checkJianshuAuth();
    assert.equal(r.code, "probe_network");
  });

  it("assertJianshuSession throws on probe_blocked", async () => {
    mock.method(globalThis, "fetch", async (url) => {
      if (String(url).includes("settings")) {
        return { ok: false, status: 403, json: async () => null };
      }
      return { ok: true, status: 200, json: async () => [] };
    });
    await assert.rejects(() => assertJianshuSession(), /拦截|无法投递/);
  });
});
