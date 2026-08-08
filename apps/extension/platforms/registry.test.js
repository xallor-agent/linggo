/**
 * Smoke tests for extension platform registry (runs in Node).
 * Guards against SW-breaking parse/import regressions (e.g. premature block-comment close).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
import {
  degradedPublishToDraftMessage,
  getPlatformFeatures,
} from "./shared/capabilities.js";
import { signCsdnRequest, CSDN_API_KEY } from "./csdn/sign.js";

const FEATURES_SOT = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../packages/application/src/best-effort-platform-features.json",
    ),
    "utf8",
  ),
);

describe("extension platform registry", () => {
  it("loads adapters without syntax/import errors", () => {
    assert.ok(PLATFORMS.length >= 5);
    for (const id of ["zhihu", "csdn", "juejin", "jianshu", "cnblogs", "xiaohongshu", "toutiao"]) {
      assert.equal(getPlatform(id)?.id, id, id);
      assert.equal(typeof getPlatform(id)?.checkAuth, "function", `${id}.checkAuth`);
    }
    assert.equal(typeof getPlatform("juejin")?.deliver, "function");
    assert.equal(typeof getPlatform("jianshu")?.deliver, "function");
    assert.equal(typeof getPlatform("cnblogs")?.deliver, "function");
    assert.equal(typeof getPlatform("xiaohongshu")?.deliver, "undefined");
    assert.equal(typeof getPlatform("toutiao")?.deliver, "function");
    assert.equal(getPlatform("toutiao")?.authMode, "browser");
    assert.ok(getPlatform("toutiao")?.capabilities?.includes("detect"));
    assert.ok(getPlatform("toutiao")?.capabilities?.includes("draft"));
    assert.ok(getPlatform("toutiao")?.capabilities?.includes("publish"));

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
    assert.deepEqual(ids, ["cnblogs", "csdn", "jianshu", "juejin", "toutiao", "zhihu"]);
  });

  it("deliverable adapters implement checkSession (not checkAuth in deliver)", () => {
    for (const id of deliverablePlatformIds()) {
      const p = getPlatform(id);
      assert.equal(typeof p?.checkSession, "function", `${id}.checkSession`);
      assert.equal(typeof p?.ensureTransport, "undefined", `${id}.ensureTransport removed`);
    }
  });

  it("exposes transportSpec / mediaProvider / features on adapters", () => {
    assert.equal(getPlatform("cnblogs")?.transportSpecId, "cnblogs");
    assert.equal(getPlatform("juejin")?.transportSpecId, "juejin");
    assert.equal(getPlatform("juejin")?.mediaProviderId, "juejin-imagex");
    assert.equal(getPlatform("zhihu")?.mediaProviderId, "zhihu-images");
    assert.equal(getPlatform("csdn")?.mediaProviderId, "csdn-obs");
    const meta = listUiMeta().find((p) => p.id === "cnblogs");
    assert.equal(meta?.features?.draft, true);
    assert.equal(meta?.features?.publish, true);
    const zhihuMeta = listUiMeta().find((p) => p.id === "zhihu");
    assert.equal(zhihuMeta?.features?.mediaUpload, true);
    const csdnMeta = listUiMeta().find((p) => p.id === "csdn");
    assert.equal(csdnMeta?.features?.mediaUpload, true);
    const juejinMeta = listUiMeta().find((p) => p.id === "juejin");
    assert.equal(juejinMeta?.features?.mediaUpload, true);
  });

  it("draft/publish features match application FEATURES SoT (A1 dual-table)", () => {
    for (const [id, expected] of Object.entries(FEATURES_SOT)) {
      const adapter = getPlatform(id);
      assert.ok(adapter, id);
      const f = getPlatformFeatures(adapter);
      assert.equal(f.draft, expected.draft, `${id}.draft`);
      assert.equal(f.publish, expected.publish, `${id}.publish`);
    }
  });

  it("taxonomy flag honest: jianshu + juejin deliver read job.taxonomy", () => {
    assert.equal(getPlatformFeatures(getPlatform("jianshu")).taxonomy, true);
    assert.equal(getPlatformFeatures(getPlatform("juejin")).taxonomy, true);
    assert.equal(getPlatformFeatures(getPlatform("zhihu")).taxonomy, false);
  });

  it("degraded publish→draft message matches application SoT (H4)", () => {
    // Keep in lockstep with packages/application/src/best-effort-capabilities.ts
    assert.equal(
      degradedPublishToDraftMessage("知乎"),
      "知乎当前仅支持草稿，已改为发送到编辑区（未直发）",
    );
  });

  it("ships downloaded brand favicon for every registered platform id", async () => {
    const { access } = await import("node:fs/promises");
    const { join, dirname } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const { PLATFORM_ICON_FILES } = await import("./shared/platform-icons.js");
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    for (const p of PLATFORMS) {
      const file = PLATFORM_ICON_FILES[p.id];
      assert.ok(file, `PLATFORM_ICON_FILES missing ${p.id}`);
      await access(join(root, "icons", "platforms", file));
    }
  });

  it("collects host permissions for new platforms", () => {
    const hosts = collectHostPermissions().join(" ");
    assert.match(hosts, /zhihu/);
    assert.match(hosts, /csdn/);
    assert.match(hosts, /juejin/);
    assert.match(hosts, /imagex\.bytedanceapi/);
    assert.match(hosts, /douyin\.com/);
    assert.match(hosts, /jianshu/);
    assert.match(hosts, /cnblogs/);
    assert.match(hosts, /xiaohongshu|edith/);
    assert.match(hosts, /mp\.toutiao/);
    assert.doesNotMatch(hosts, /upload\.cnblogs/);
    assert.equal(getPlatform("cnblogs")?.transportSpecId, "cnblogs");
    assert.equal(typeof getPlatform("cnblogs")?.ensureTransport, "undefined");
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
