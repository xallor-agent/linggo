/**
 * CSDN auth label — pure helpers (no network / chrome.cookies).
 * Guards against showing machine UserName (qq_…) instead of UI nick (软件小王).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isCsdnMachineUsername,
  parseCsdnBaseInfo,
  resolveCsdnAuthLabel,
} from "./index.js";

describe("isCsdnMachineUsername", () => {
  it("flags qq_/weixin_ passport ids", () => {
    assert.equal(isCsdnMachineUsername("qq_38655425"), true);
    assert.equal(isCsdnMachineUsername("weixin_123"), true);
    assert.equal(isCsdnMachineUsername("软件小王"), false);
    assert.equal(isCsdnMachineUsername("wangandy"), false);
  });
});

describe("parseCsdnBaseInfo", () => {
  it("reads nickname when present", () => {
    assert.deepEqual(
      parseCsdnBaseInfo({
        code: 200,
        data: { name: "qq_38655425", nickname: "软件小王" },
      }),
      { loginId: "qq_38655425", nickname: "软件小王" },
    );
  });

  it("accepts nickName casing when nickname empty", () => {
    assert.deepEqual(
      parseCsdnBaseInfo({
        code: 200,
        data: { name: "qq_38655425", nickName: "软件小王", nickname: "" },
      }),
      { loginId: "qq_38655425", nickname: "软件小王" },
    );
  });

  it("returns empty nickname when API only has login id", () => {
    assert.deepEqual(
      parseCsdnBaseInfo({
        code: 200,
        data: { name: "qq_38655425", nickname: "" },
      }),
      { loginId: "qq_38655425", nickname: "" },
    );
  });
});

describe("resolveCsdnAuthLabel", () => {
  it("prefers API nickname over machine login id", () => {
    assert.deepEqual(
      resolveCsdnAuthLabel({
        api: { loginId: "qq_38655425", nickname: "软件小王" },
        userNick: null,
        userName: "qq_38655425",
      }),
      { ok: true, id: "qq_38655425", name: "软件小王" },
    );
  });

  it("falls back to UserNick cookie when API nickname empty (regression)", () => {
    assert.deepEqual(
      resolveCsdnAuthLabel({
        api: { loginId: "qq_38655425", nickname: "" },
        userNick: "软件小王",
        userName: "qq_38655425",
      }),
      { ok: true, id: "qq_38655425", name: "软件小王" },
    );
  });

  it("does not show qq_… as the sidebar label", () => {
    assert.deepEqual(
      resolveCsdnAuthLabel({
        api: { loginId: "qq_38655425", nickname: "" },
        userNick: null,
        userName: "qq_38655425",
      }),
      { ok: true, id: "qq_38655425", name: "已登录" },
    );
  });

  it("may show human login username when no separate nick", () => {
    assert.deepEqual(
      resolveCsdnAuthLabel({
        api: { loginId: "wangandy", nickname: "" },
        userNick: null,
        userName: "wangandy",
      }),
      { ok: true, id: "wangandy", name: "wangandy" },
    );
  });

  it("returns null when nothing probed", () => {
    assert.equal(
      resolveCsdnAuthLabel({ api: null, userNick: null, userName: null }),
      null,
    );
  });
});
