/**
 * Smoke tests for extension platform registry (runs in Node).
 * Guards against SW-breaking parse/import regressions (e.g. premature block-comment close).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PLATFORMS,
  checkAllAuth,
  collectHostPermissions,
  deliverablePlatformIds,
  getPlatform,
  listUiMeta,
} from "./registry.js";
import { signCsdnRequest, CSDN_API_KEY } from "./csdn/sign.js";

describe("extension platform registry", () => {
  it("loads adapters without syntax/import errors", () => {
    assert.ok(PLATFORMS.length >= 5);
    for (const id of ["zhihu", "csdn", "juejin", "jianshu", "cnblogs", "xiaohongshu"]) {
      assert.equal(getPlatform(id)?.id, id, id);
      assert.equal(typeof getPlatform(id)?.checkAuth, "function", `${id}.checkAuth`);
    }
    assert.equal(typeof getPlatform("juejin")?.deliver, "function");
    assert.equal(typeof getPlatform("jianshu")?.deliver, "function");
    assert.equal(typeof getPlatform("cnblogs")?.deliver, "function");
    assert.equal(typeof getPlatform("xiaohongshu")?.deliver, "undefined");
  });

  it("lists UI meta without functions", () => {
    const meta = listUiMeta();
    assert.ok(meta.some((p) => p.id === "juejin"));
    assert.ok(meta.some((p) => p.id === "cnblogs"));
    assert.ok(meta.some((p) => p.id === "xiaohongshu"));
    for (const p of meta) {
      assert.equal(typeof p.checkAuth, "undefined");
      assert.equal(typeof p.deliver, "undefined");
      assert.ok(p.name);
      assert.ok(p.loginUrl);
    }
  });

  it("marks deliverable platforms (not xhs detect-only)", () => {
    const ids = deliverablePlatformIds().sort();
    assert.deepEqual(ids, ["cnblogs", "csdn", "jianshu", "juejin", "zhihu"]);
  });

  it("collects host permissions for new platforms", () => {
    const hosts = collectHostPermissions().join(" ");
    assert.match(hosts, /zhihu/);
    assert.match(hosts, /csdn/);
    assert.match(hosts, /juejin/);
    assert.match(hosts, /jianshu/);
    assert.match(hosts, /cnblogs/);
    assert.match(hosts, /xiaohongshu|edith/);
    assert.doesNotMatch(hosts, /upload\.cnblogs/);
    assert.equal(typeof getPlatform("cnblogs")?.ensureTransport, "function");
  });

  it("checkAllAuth returns a state for every registered platform", async () => {
    const states = await checkAllAuth();
    for (const p of PLATFORMS) {
      assert.ok(states[p.id], `missing state for ${p.id}`);
      assert.ok(
        ["ok", "need_login", "need_setup", "server", "unchecked", "checking"].includes(
          states[p.id].kind,
        ),
        `unexpected kind for ${p.id}: ${states[p.id].kind}`,
      );
    }
  });
});

describe("csdn sign", () => {
  it("builds POST headers with CA signature fields", async () => {
    const headers = await signCsdnRequest("/blog-console-api/v3/mdeditor/saveArticle", "POST");
    assert.equal(headers["x-ca-key"], CSDN_API_KEY);
    assert.ok(headers["x-ca-nonce"]);
    assert.ok(headers["x-ca-signature"]);
    assert.equal(headers["Content-Type"], "application/json");
    assert.equal(headers.Accept, "*/*");
  });

  it("builds GET headers without content-type", async () => {
    const headers = await signCsdnRequest("/blog-console-api/v3/editor/getBaseInfo", "GET");
    assert.equal(headers["Content-Type"], undefined);
    assert.ok(headers["x-ca-signature"]);
  });
});
