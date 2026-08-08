import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretToutiaoMediaInfoResponse } from "./auth.js";
import { authResultToUiState } from "../shared/auth-ui.js";

describe("interpretToutiaoMediaInfoResponse", () => {
  it("200 + user → ok", () => {
    const r = interpretToutiaoMediaInfoResponse({
      status: 200,
      json: { data: { user: { id: 1, screen_name: "头条作者" } } },
    });
    assert.equal(r.ok, true);
    assert.equal(r.name, "头条作者");
  });

  it("401 → need_login", () => {
    const r = interpretToutiaoMediaInfoResponse({ status: 401, json: null });
    assert.equal(r.code, undefined);
    assert.equal(authResultToUiState(r).kind, "need_login");
  });

  it("200 without user → need_login", () => {
    const r = interpretToutiaoMediaInfoResponse({ status: 200, json: { data: {} } });
    assert.equal(authResultToUiState(r).kind, "need_login");
  });

  it("403 → probe_blocked", () => {
    const r = interpretToutiaoMediaInfoResponse({ status: 403, json: null });
    assert.equal(r.code, "probe_blocked");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });

  it("HTML challenge on 200 → probe_blocked", () => {
    const r = interpretToutiaoMediaInfoResponse({
      status: 200,
      json: null,
      bodyText: "<!DOCTYPE html><html>captcha</html>",
    });
    assert.equal(r.code, "probe_blocked");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });

  it("network → probe_network (not need_login)", () => {
    const r = interpretToutiaoMediaInfoResponse({ status: 0, json: null, networkError: true });
    assert.equal(r.code, "probe_network");
    assert.equal(authResultToUiState(r).kind, "need_setup");
  });
});
