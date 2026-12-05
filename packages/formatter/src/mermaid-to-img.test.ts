import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {
  extractAndRenderDiagrams,
  injectDiagramFragments,
  isNodeRuntime,
  markdownHasGraphviz,
  markdownHasMermaid,
  normalizeMermaidDefinition,
  parseSvgSize,
  prepareSvgForInline,
  prepareSvgForRaster,
} from "./mermaid-to-img.js";

async function renderDiagramsInline(markdown: string): Promise<string> {
  const { markdown: md, fragments } = await extractAndRenderDiagrams(markdown);
  return injectDiagramFragments(md, fragments);
}

describe("mermaid → image", () => {
  it("detects node runtime in tests", () => {
    assert.equal(isNodeRuntime(), true);
  });

  it("normalizes br tags in labels to newlines", () => {
    const out = normalizeMermaidDefinition('A["输入<br/>CUDA 仓库"]');
    assert.equal(out, 'A["输入\nCUDA 仓库"]');
  });

  it("scales svg raster size from viewBox to readable width", () => {
    const svg =
      '<svg viewBox="0 0 200 100" width="100%" xmlns="http://www.w3.org/2000/svg"></svg>';
    assert.deepEqual(parseSvgSize(svg), { width: 200, height: 100 });
    const prepared = prepareSvgForRaster(svg);
    assert.equal(prepared.displayWidth, 960);
    assert.equal(prepared.displayHeight, 480);
    assert.equal(prepared.pixelWidth, 1920);
    assert.match(prepared.svg, /width="960"/);
  });

  it("prepares fluid inline svg for preview", () => {
    const svg = '<svg viewBox="0 0 200 100" width="200" height="100"></svg>';
    const out = prepareSvgForInline(svg);
    assert.match(out, /width="100%"/);
    assert.match(out, /max-width:100%/);
  });

  it("detects mermaid fences", () => {
    assert.equal(markdownHasMermaid("```mermaid\ngraph LR\nA-->B\n```"), true);
    assert.equal(markdownHasMermaid("```js\n1\n```"), false);
  });

  it("detects graphviz fences", () => {
    assert.equal(markdownHasGraphviz("```dot\ndigraph { a -> b }\n```"), true);
    assert.equal(markdownHasGraphviz("```graphviz\ngraph { a -- b }\n```"), true);
    assert.equal(markdownHasGraphviz("```js\n1\n```"), false);
  });

  it("replaces fence with png figure in node", async () => {
    const md = ["intro", "", "```mermaid", "flowchart LR", "  A-->B", "```", "", "tail"].join(
      "\n",
    );
    const out = await renderDiagramsInline(md);
    assert.match(out, /<figure[^>]*>\s*<img src="data:image\/png;base64,/);
    assert.match(out, /data-rawwidth="9\d{2,}"/);
    assert.doesNotMatch(out, /```mermaid/);
    assert.doesNotMatch(out, /data-caption=["']mermaid["']/);
    assert.doesNotMatch(out, /alt=["']mermaid["']/);
    assert.match(out, /intro/);
    assert.match(out, /tail/);
  });

  it("renders flowchart with br labels instead of keeping fence", async () => {
    const md = [
      "```mermaid",
      "flowchart LR",
      '  A["输入<br/>CUDA 仓库 / 开源项目"] --> B{"项目目标"}',
      '  B -->|长期维护| C["musify<br/>源码级迁移"]',
      "```",
    ].join("\n");
    const out = await renderDiagramsInline(md);
    assert.match(out, /data:image\/png;base64,/);
    assert.doesNotMatch(out, /```mermaid/);
  });

  it("injects fragments after placeholder pass", async () => {
    const md = ["before", "", "```mermaid", "flowchart LR", "  A-->B", "```", "", "after"].join(
      "\n",
    );
    const { markdown, fragments } = await extractAndRenderDiagrams(md);
    assert.match(markdown, /%%LINGGO_DIAGRAM_0%%/);
    assert.equal(fragments.length, 1);
    const html = injectDiagramFragments(
      `<p>before</p>\n<p>%%LINGGO_DIAGRAM_0%%</p>\n<p>after</p>`,
      fragments,
    );
    assert.match(html, /<figure/);
    assert.doesNotMatch(html, /%%LINGGO_DIAGRAM_0%%/);
  });

  it("replaces graphviz fence with png when renderer available", async () => {
    const md = ["```dot", "digraph G { a -> b }", "```"].join("\n");
    if(spawnSync('dot',['-V']).error) {
      await assert.rejects(renderDiagramsInline(md),/Install Graphviz/);
      return;
    }
    const out = await renderDiagramsInline(md);
    assert.match(out, /data:image\/png;base64,/);
    assert.match(out, /data-rawwidth="/);
  });
});

it('local diagram failures never upload definitions to a remote renderer', async () => {
  const originalFetch=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error('Network must not be used');};
  try {
    await assert.rejects(extractAndRenderDiagrams('```mermaid\nthis is not a valid diagram\n```'));
    await assert.rejects(extractAndRenderDiagrams('```dot\nnot valid dot syntax\n```'));
    assert.equal(calls,0,'a local rendering failure must not disclose article content remotely');
  } finally {globalThis.fetch=originalFetch;}
});
