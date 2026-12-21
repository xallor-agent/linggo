import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getMediaProvider, listMediaProviderIds } from "./registry.js";

describe("media registry", () => {
  it("registers zhihu-images, csdn-obs, and juejin-imagex providers", () => {
    assert.deepEqual(listMediaProviderIds(), ["csdn-obs", "juejin-imagex", "zhihu-images"]);
    assert.equal(typeof getMediaProvider("zhihu-images")?.materialize, "function");
    assert.equal(typeof getMediaProvider("zhihu-images")?.upload, "function");
    assert.equal(typeof getMediaProvider("csdn-obs")?.materialize, "function");
    assert.equal(typeof getMediaProvider("csdn-obs")?.upload, "function");
    assert.equal(typeof getMediaProvider("juejin-imagex")?.materialize, "function");
  });

  it("materialize is soft on empty html", async () => {
    const p = getMediaProvider("zhihu-images");
    const out = await p.materialize({ html: "<p>hi</p>" });
    assert.equal(out.html, "<p>hi</p>");
  });

  it("csdn-obs skips already-hosted images without network", async () => {
    const p = getMediaProvider("csdn-obs");
    const md = "![x](https://img-blog.csdnimg.cn/a.png)";
    const out = await p.materialize({ markdown: md, html: `<img src="https://img-blog.csdnimg.cn/a.png">` });
    assert.equal(out.markdown, md);
    assert.match(String(out.html), /csdnimg\.cn/);
  });
});
