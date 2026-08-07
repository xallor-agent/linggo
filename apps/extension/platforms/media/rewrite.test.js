import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isHttpOrDataImageSrc,
  rewriteHtmlImages,
  rewriteMarkdownImages,
} from "./rewrite.js";

describe("isHttpOrDataImageSrc", () => {
  it("accepts http(s) and data:image", () => {
    assert.equal(isHttpOrDataImageSrc("https://a.com/x.png"), true);
    assert.equal(isHttpOrDataImageSrc("data:image/png;base64,aa"), true);
    assert.equal(isHttpOrDataImageSrc("blob:foo"), false);
    assert.equal(isHttpOrDataImageSrc(""), false);
  });
});

describe("rewriteMarkdownImages", () => {
  it("rewrites and caches same src (upload once)", async () => {
    let uploads = 0;
    const { markdown, warnings } = await rewriteMarkdownImages(
      "![a](https://ex.com/a.png) ![b](https://ex.com/a.png)",
      {
        upload: async () => {
          uploads += 1;
          return "https://cdn/x.png";
        },
        logTag: "test",
      },
    );
    assert.equal(uploads, 1);
    assert.equal(warnings.length, 0);
    assert.equal(markdown, "![a](https://cdn/x.png) ![b](https://cdn/x.png)");
  });

  it("soft-fails and keeps original src", async () => {
    const md = "![a](https://ex.com/a.png)";
    const { markdown, warnings } = await rewriteMarkdownImages(md, {
      upload: async () => {
        throw new Error("boom");
      },
    });
    assert.equal(markdown, md);
    assert.deepEqual(warnings, ["boom"]);
  });

  it("respects shouldSkip", async () => {
    let uploads = 0;
    const md = "![a](https://cdn.example/keep.png)";
    const out = await rewriteMarkdownImages(md, {
      shouldSkip: (src) => /cdn\.example/i.test(src),
      upload: async () => {
        uploads += 1;
        return "https://other";
      },
    });
    assert.equal(out.markdown, md);
    assert.equal(uploads, 0);
  });
});

describe("rewriteHtmlImages", () => {
  it("rewrites img src soft-fail", async () => {
    const html = '<p><img src="https://ex.com/a.png"></p>';
    const ok = await rewriteHtmlImages(html, {
      upload: async () => "https://cdn/z.png",
    });
    assert.match(ok.html, /cdn\/z\.png/);

    const bad = await rewriteHtmlImages(html, {
      upload: async () => {
        throw new Error("upfail");
      },
    });
    assert.equal(bad.html, html);
    assert.deepEqual(bad.warnings, ["upfail"]);
  });
});
