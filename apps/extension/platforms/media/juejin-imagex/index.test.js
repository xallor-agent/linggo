/**
 * Juejin ImageX provider — skip rules + soft-fail + mocked 5-step upload.
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  isJuejinHostedImage,
  juejinImagexProvider,
  materializeJuejinMarkdownImages,
} from "./index.js";

describe("isJuejinHostedImage", () => {
  it("skips juejin / byteimg CDN", () => {
    assert.equal(isJuejinHostedImage("https://p1-juejin.byteimg.com/a.png"), true);
    assert.equal(isJuejinHostedImage("https://lf3-static.bytednsdoc.com/x"), false);
    assert.equal(isJuejinHostedImage("https://example.com/a.png"), false);
  });
});

describe("materializeJuejinMarkdownImages", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;

  before(() => {
    previousFetch = globalThis.fetch;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
  });

  beforeEach(() => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();

      if (url.includes("/imagex/v2/gen_token")) {
        return Response.json({
          err_no: 0,
          data: {
            token: {
              AccessKeyId: "AKID",
              SecretAccessKey: "SECRET",
              SessionToken: "TOK",
              ExpiredTime: new Date(Date.now() + 3600_000).toISOString(),
            },
          },
        });
      }
      if (url.includes("Action=ApplyImageUpload")) {
        return Response.json({
          Result: {
            UploadAddress: {
              StoreInfos: [{ StoreUri: "tos-cn-i-xxx/obj.png", Auth: "auth-hdr" }],
              UploadHosts: ["tos-d-x-lf.douyin.com"],
              SessionKey: "sess-key",
            },
          },
        });
      }
      if (url.includes("tos-d-x-lf.douyin.com") && method === "PUT") {
        return new Response(null, { status: 200 });
      }
      if (url.includes("Action=CommitImageUpload") && method === "POST") {
        return Response.json({
          Result: { Results: [{ Uri: "tos-cn-i-xxx/obj.png", UriStatus: 2000 }] },
        });
      }
      if (url.includes("/imagex/v2/get_img_url")) {
        return Response.json({
          err_no: 0,
          data: { main_url: "https://p1-juejin.byteimg.com/tos-cn-i-xxx/obj.png" },
        });
      }
      if (url.startsWith("https://example.com/pic.png")) {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      return new Response(`not mocked ${method} ${url}`, { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
  });

  it("rewrites external markdown images to byteimg CDN", async () => {
    const { markdown, warnings } = await materializeJuejinMarkdownImages(
      "hello ![a](https://example.com/pic.png) end",
    );
    assert.equal(warnings.length, 0);
    assert.match(markdown, /p1-juejin\.byteimg\.com/);
    assert.doesNotMatch(markdown, /example\.com\/pic/);
  });

  it("skips already-hosted images without network upload", async () => {
    let puts = 0;
    const prev = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("douyin.com") && String(init?.method || "").toUpperCase() === "PUT") {
        puts += 1;
      }
      return prev(input, init);
    };
    const md = "![x](https://p3-juejin.byteimg.com/keep.png)";
    const out = await materializeJuejinMarkdownImages(md);
    assert.equal(out.markdown, md);
    assert.equal(puts, 0);
  });

  it("soft-fails on upload error and keeps original src", async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith("data:image/")) {
        return previousFetch(input);
      }
      if (url.includes("gen_token")) {
        return Response.json({ err_no: 1, err_msg: "未登录" });
      }
      return new Response("no", { status: 404 });
    };
    const md = "![a](data:image/png;base64,iVBORw0KGgo=)";
    const out = await materializeJuejinMarkdownImages(md);
    assert.equal(out.markdown, md);
    assert.ok(out.warnings.some((w) => /未登录|gen_token/.test(w)));
  });

  it("provider id is juejin-imagex", async () => {
    assert.equal(juejinImagexProvider.id, "juejin-imagex");
    const out = await juejinImagexProvider.materialize({ markdown: "no images" });
    assert.equal(out.markdown, "no images");
  });
});
