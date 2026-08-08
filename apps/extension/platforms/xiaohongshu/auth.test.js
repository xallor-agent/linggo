import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretXiaohongshuMeResponse } from "./auth.js";
import { authResultToUiState } from "../shared/auth-ui.js";

describe("interpretXiaohongshuMeResponse", () => {
  it("logged-in user → ok", () => {
    const r = interpretXiaohongshuMeResponse({
      status: 200,
      json: { data: { guest: false, nickname: "小红", user_id: "u1" } },
    });
    assert.equal(r.ok, true);
    assert.equal(r.name, "小红");
  });

  it("guest → need_login", () => {
    const r = interpretXiaohongshuMeResponse({
      status: 200,
      json: { data: { guest: true } },
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, undefined);
    assert.equal(authResultToUiState(r).kind, "need_login");
  });

  it("401 → need_login", () => {
    const r = interpretXiaohongshuMeResponse({ status: 401, json: null });
    assert.equal(authResultToUiState(r).kind, "need_login");
  });

  it("403 → probe_blocked not need_login", () => {
    const r = interpretXiaohongshuMeResponse({ status: 403, json: null });
    assert.equal(r.code, "probe_blocked");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });

  it("network → probe_network", () => {
    const r = interpretXiaohongshuMeResponse({ status: 0, json: null, networkError: true });
    assert.equal(r.code, "probe_network");
  });
});
