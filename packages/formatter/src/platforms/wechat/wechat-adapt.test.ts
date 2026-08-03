import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyWechatInlineStyles,
  stripWechatExternalLinks,
  toWechatHtml,
} from "./html.js";
import { replaceMathWithWechatHtml } from "./math.js";
import { WechatOaFormatter } from "./index.js";

describe("wechat html reshape", () => {
  it("strips non-wechat links but keeps mp.weixin.qq.com", () => {
    const html =
      `<p><a href="https://example.com/x">外链</a> and ` +
      `<a href="https://mp.weixin.qq.com/s/abc">公众号</a></p>`;
    const out = stripWechatExternalLinks(html);
    assert.match(out, /外链/);
    assert.doesNotMatch(out, /example\.com/);
    assert.match(out, /mp\.weixin\.qq\.com/);
  });

  it("inlines reading styles onto paragraphs and headings", () => {
    const out = applyWechatInlineStyles("<p>hi</p><h2>T</h2>");
    assert.match(out, /<p style="[^"]*font-size: 15px/);
    assert.match(out, /<h2 style="[^"]*font-weight: bold/);
  });

  it("wraps body in section shell", () => {
    const out = toWechatHtml("<p>x</p>");
    assert.match(out, /^<section style=/);
    assert.match(out, /<\/section>$/);
  });
});

describe("wechat math", () => {
  it("converts latex to codecogs images", () => {
    const out = replaceMathWithWechatHtml("inline $a^2$ and\n\n$$\\frac{1}{2}$$\n");
    assert.match(out, /latex\.codecogs\.com/);
    assert.match(out, /dpi\{120\}/);
    assert.match(out, /dpi\{150\}/);
  });

  it("leaves math inside fences alone", () => {
    const out = replaceMathWithWechatHtml("```js\nconst x = '$a$';\n```\n");
    assert.doesNotMatch(out, /codecogs/);
  });
});

describe("WechatOaFormatter", () => {
  it("emits html with inline styles and digest meta", () => {
    const f = new WechatOaFormatter();
    const out = f.format({
      title: "你好微信",
      bodyMarkdown: "见 [文档](https://evil.com/a) 与 **粗体**\n",
    });
    assert.equal(out.contentType, "html");
    assert.equal(out.meta?.digest, "你好微信");
    assert.match(out.body, /<strong[^>]*>粗体<\/strong>/);
    assert.match(out.body, /文档/);
    assert.doesNotMatch(out.body, /evil\.com/);
  });
});
