import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretXiaohongshuMeResponse } from "./auth.js";
import { authResultToUiState } from "../shared/auth-ui.js";

describe("interpretXiaohongshuMeResponse", () => {
  for (const json of [null, {}, {success:false,code:300012,data:null}, {data:{nickname:'只有昵称'}}, {success:false,data:{user_id:'u1',nickname:'缓存账号'}}]) {
    it('malformed/business failure never becomes logged-out or a fabricated identity: '+JSON.stringify(json),()=>{
      const r=interpretXiaohongshuMeResponse({status:200,json});
      assert.equal(r.ok,false);assert.equal(r.code,'probe_blocked');assert.equal(authResultToUiState(r).detail,'探测受阻');
    });
  }
  it('unexpected server status is not a login verdict',()=>{const r=interpretXiaohongshuMeResponse({status:500,json:null});assert.equal(r.code,'probe_blocked');});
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
