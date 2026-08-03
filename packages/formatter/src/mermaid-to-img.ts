/**
 * Diagram fences → Zhihu-ready media.
 *
 * - Browser preview: inline SVG (vector, crisp; avoids broken <img data:svg> / canvas failures)
 * - Node publish/claim: PNG data-URI (知乎图床 / Draft 对 SVG 不稳)
 *   via system Chrome + mermaid ESM (puppeteer-core), Kroki fallback
 * - Graphviz: local `dot -Tpng` → Kroki PNG (Node); Kroki in browser
 */

const MERMAID_FENCE_RE = /```mermaid\s*\r?\n([\s\S]*?)```/gi;
const GRAPHVIZ_FENCE_RE = /```(?:graphviz|dot)\s*\r?\n([\s\S]*?)```/gi;

/** Target CSS width for publish PNG; raster at 2× for sharpness. */
const TARGET_DISPLAY_WIDTH = 960;
const RASTER_SCALE = 2;

const DIAGRAM_PLACEHOLDER = (i: number) => `%%LINGGO_DIAGRAM_${i}%%`;

let browserMermaidReady: Promise<typeof import("mermaid")> | null = null;

/** True only in real Node (Vite may polyfill `process` in the browser). */
export function isNodeRuntime(): boolean {
  const g = globalThis as typeof globalThis & { window?: unknown; document?: unknown };
  if (typeof g.window !== "undefined" || typeof g.document !== "undefined") return false;
  return typeof process !== "undefined" && Boolean(process.versions?.node);
}

/**
 * Mermaid `securityLevel: "strict"` rejects HTML in labels.
 * Editors often use `<br/>` for line breaks — normalize to `\n` (native Mermaid).
 */
export function normalizeMermaidDefinition(definition: string): string {
  return definition
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&lt;br\s*\/?&gt;/gi, "\n");
}

/** Read intrinsic SVG size from viewBox / width+height attrs. */
export function parseSvgSize(svg: string): { width: number; height: number } {
  const vb = svg.match(
    /viewBox\s*=\s*["']\s*([0-9.+-eE]+)\s+([0-9.+-eE]+)\s+([0-9.+-eE]+)\s+([0-9.+-eE]+)\s*["']/i,
  );
  if (vb) {
    const width = Number(vb[3]);
    const height = Number(vb[4]);
    if (width > 0 && height > 0) return { width, height };
  }
  const w = svg.match(/\bwidth\s*=\s*["']([0-9.]+)(?:px)?["']/i);
  const h = svg.match(/\bheight\s*=\s*["']([0-9.]+)(?:px)?["']/i);
  if (w && h) {
    const width = Number(w[1]);
    const height = Number(h[1]);
    if (width > 0 && height > 0) return { width, height };
  }
  return { width: 800, height: 450 };
}

/**
 * Force absolute px size on SVG so puppeteer screenshot / canvas don't collapse.
 */
export function prepareSvgForRaster(svg: string): {
  svg: string;
  displayWidth: number;
  displayHeight: number;
  pixelWidth: number;
  pixelHeight: number;
} {
  const intrinsic = parseSvgSize(svg);
  const displayWidth = Math.max(TARGET_DISPLAY_WIDTH, Math.round(intrinsic.width));
  const displayHeight = Math.max(
    1,
    Math.round((displayWidth / intrinsic.width) * intrinsic.height),
  );
  const pixelWidth = Math.round(displayWidth * RASTER_SCALE);
  const pixelHeight = Math.round(displayHeight * RASTER_SCALE);

  let out = svg.replace(/<\?xml[^>]*>/i, "").trim();
  if (!/\sxmlns\s*=/.test(out)) {
    out = out.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (/\bwidth\s*=/.test(out)) {
    out = out.replace(/\bwidth\s*=\s*["'][^"']*["']/i, `width="${displayWidth}"`);
  } else {
    out = out.replace(/<svg\b/i, `<svg width="${displayWidth}"`);
  }
  if (/\bheight\s*=/.test(out)) {
    out = out.replace(/\bheight\s*=\s*["'][^"']*["']/i, `height="${displayHeight}"`);
  } else {
    out = out.replace(/<svg\b/i, `<svg height="${displayHeight}"`);
  }

  return { svg: out, displayWidth, displayHeight, pixelWidth, pixelHeight };
}

/** Inline SVG for browser preview: fluid width, keep viewBox. */
export function prepareSvgForInline(svg: string): string {
  let out = svg.replace(/<\?xml[^>]*>/i, "").trim();
  if (!/\sxmlns\s*=/.test(out)) {
    out = out.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  // Prefer percentage width so preview column never overflows
  if (/\bwidth\s*=/.test(out)) {
    out = out.replace(/\bwidth\s*=\s*["'][^"']*["']/i, 'width="100%"');
  } else {
    out = out.replace(/<svg\b/i, '<svg width="100%"');
  }
  if (/\bheight\s*=/.test(out)) {
    out = out.replace(/\bheight\s*=\s*["'][^"']*["']/i, 'height="auto"');
  } else {
    out = out.replace(/<svg\b/i, '<svg height="auto"');
  }
  if (/\bstyle\s*=/.test(out)) {
    out = out.replace(
      /\bstyle\s*=\s*["']([^"']*)["']/i,
      (_m, s: string) =>
        `style="max-width:100%;height:auto;display:block;${s.replace(/max-width:[^;]+;?/gi, "").trim()}"`,
    );
  } else {
    out = out.replace(/<svg\b/i, '<svg style="max-width:100%;height:auto;display:block"');
  }
  return out;
}

function pngBytesToDataUri(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  }
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/png;base64,${btoa(bin)}`;
}

export function pngSizeFromBytes(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height) return null;
  return { width, height };
}

export type DiagramFragment =
  | { kind: "png"; alt: string; dataUri: string; width: number; height: number }
  | { kind: "svg-inline"; alt: string; svg: string; width: number; height: number };

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function fragmentToHtml(frag: DiagramFragment): string {
  // Zhihu shows data-caption / alt as the figure title under the image.
  // Fence language ("mermaid") must not leak into that slot — leave empty.
  const caption = frag.alt.trim();
  const captionAttr = caption ? ` data-caption="${escapeAttr(caption)}"` : "";
  const altAttr = caption ? ` alt="${escapeAttr(caption)}"` : ' alt=""';

  if (frag.kind === "svg-inline") {
    return (
      `<figure data-size="normal"${captionAttr} class="linggo-diagram">` +
      `${frag.svg}</figure>`
    );
  }
  // No inline style — Zhihu Draft strips/rejects style; sizing via data-raw* + CSS.
  return (
    `<figure data-size="normal"><img src="${frag.dataUri}"${altAttr}` +
    `${captionAttr} data-rawwidth="${frag.width}" data-rawheight="${frag.height}"` +
    `></figure>`
  );
}

async function renderMermaidSvgInBrowser(definition: string, index: number): Promise<string> {
  if (!browserMermaidReady) {
    browserMermaidReady = import("mermaid").then((mod) => {
      mod.default.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "default",
        fontFamily: "sans-serif",
        flowchart: { htmlLabels: false, useMaxWidth: true },
        sequence: { useMaxWidth: true },
      });
      return mod;
    });
  }
  const { default: mermaid } = await browserMermaidReady;
  const id = `linggo-mmd-${Date.now()}-${index}`;
  const { svg } = await mermaid.render(id, normalizeMermaidDefinition(definition));
  return svg;
}

async function findChromeExecutable(): Promise<string | null> {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const home = process.env.LOCALAPPDATA || process.env.HOME || "";
  const candidates = [
    process.env.LINGGO_CHROME_PATH,
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    home ? path.join(home, "Google", "Chrome", "Application", "chrome.exe") : "",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      /* next */
    }
  }
  return null;
}

async function renderMermaidPngWithPuppeteer(
  definition: string,
): Promise<{ dataUri: string; width: number; height: number }> {
  const executablePath = await findChromeExecutable();
  if (!executablePath) throw new Error("system Chrome not found");

  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);

  const mermaidEsm = require.resolve("mermaid/dist/mermaid.esm.min.mjs");
  const mermaidHref = pathToFileURL(mermaidEsm).href;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linggo-mmd-"));
  const htmlPath = path.join(dir, "render.html");
  await fs.writeFile(
    htmlPath,
    `<!doctype html><html><body>
<script type="module">
  import mermaid from ${JSON.stringify(mermaidHref)};
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'default',
    flowchart: { htmlLabels: false, useMaxWidth: false },
    sequence: { useMaxWidth: false },
  });
  window.__mermaid = mermaid;
  window.__ready = true;
</script>
</body></html>`,
    "utf8",
  );

  const puppeteer = await import("puppeteer-core");
  const browser = await puppeteer.default.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--allow-file-access-from-files"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlPath).href, {
      waitUntil: "networkidle0",
      timeout: 60_000,
    });
    await page.waitForFunction("window.__ready === true", { timeout: 60_000 });
    const normalized = normalizeMermaidDefinition(definition);

    const svg = await page.evaluate(async (def) => {
      const w = globalThis as typeof globalThis & {
        __mermaid: { render: (id: string, d: string) => Promise<{ svg: string }> };
      };
      const { svg: out } = await w.__mermaid.render(`m-${Date.now()}`, def);
      return out;
    }, normalized);

    const prepared = prepareSvgForRaster(svg);
    await page.setViewport({
      width: prepared.pixelWidth,
      height: Math.max(prepared.pixelHeight, 100),
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<!doctype html><html><head><style>
        html,body{margin:0;padding:0;background:#fff;}
        svg{display:block;width:${prepared.displayWidth}px;height:${prepared.displayHeight}px;}
      </style></head><body>${prepared.svg}</body></html>`,
      { waitUntil: "load", timeout: 30_000 },
    );
    const el = await page.$("svg");
    if (!el) throw new Error("puppeteer: svg element missing after setContent");
    const buf = (await el.screenshot({ type: "png", omitBackground: false })) as Buffer;
    return {
      dataUri: pngBytesToDataUri(new Uint8Array(buf)),
      width: prepared.displayWidth,
      height: prepared.displayHeight,
    };
  } finally {
    await browser.close().catch(() => undefined);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function renderViaKrokiPng(
  diagramType: "mermaid" | "graphviz",
  definition: string,
): Promise<{ dataUri: string; width: number; height: number }> {
  const body =
    diagramType === "mermaid" ? normalizeMermaidDefinition(definition) : definition.trim();
  const res = await fetch(`https://kroki.io/${diagramType}/png`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`kroki ${res.status}: ${t.slice(0, 120)}`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length < 8 || buf[0] !== 0x89) throw new Error("kroki returned non-png");
  const size = pngSizeFromBytes(buf) ?? { width: 800, height: 400 };
  const width = Math.max(TARGET_DISPLAY_WIDTH, size.width);
  const height = Math.max(1, Math.round((width / size.width) * size.height));
  return { dataUri: pngBytesToDataUri(buf), width, height };
}

async function renderOneMermaid(definition: string, index: number): Promise<DiagramFragment> {
  const alt = "";
  if (!isNodeRuntime()) {
    const svg = await renderMermaidSvgInBrowser(definition, index);
    const size = parseSvgSize(svg);
    return {
      kind: "svg-inline",
      alt,
      svg: prepareSvgForInline(svg),
      width: size.width,
      height: size.height,
    };
  }
  const errors: string[] = [];
  try {
    const png = await renderMermaidPngWithPuppeteer(definition);
    return { kind: "png", alt, ...png };
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  try {
    const png = await renderViaKrokiPng("mermaid", definition);
    return { kind: "png", alt, ...png };
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  throw new Error(`mermaid render failed: ${errors.join(" | ")}`);
}

async function renderGraphvizWithDot(
  definition: string,
): Promise<{ dataUri: string; width: number; height: number }> {
  if (!isNodeRuntime()) throw new Error("dot CLI only in Node");
  const { spawn } = await import("node:child_process");
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const child = spawn("dot", ["-Tpng"], { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on("data", (c) => chunks.push(c as Buffer));
    child.stderr.on("data", (c) => errChunks.push(c as Buffer));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`dot exit ${code}: ${Buffer.concat(errChunks).toString("utf8").slice(0, 120)}`));
        return;
      }
      resolve(new Uint8Array(Buffer.concat(chunks)));
    });
    child.stdin.write(definition.trim());
    child.stdin.end();
  });
  const size = pngSizeFromBytes(bytes) ?? { width: 800, height: 400 };
  const width = Math.max(TARGET_DISPLAY_WIDTH, size.width);
  const height = Math.max(1, Math.round((width / size.width) * size.height));
  return { dataUri: pngBytesToDataUri(bytes), width, height };
}

async function renderOneGraphviz(definition: string): Promise<DiagramFragment> {
  const alt = "";
  const errors: string[] = [];
  if (isNodeRuntime()) {
    try {
      const png = await renderGraphvizWithDot(definition);
      return { kind: "png", alt, ...png };
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  try {
    const png = await renderViaKrokiPng("graphviz", definition);
    return { kind: "png", alt, ...png };
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  throw new Error(`graphviz render failed: ${errors.join(" | ")}`);
}

type FenceHit = {
  start: number;
  end: number;
  raw: string;
  def: string;
  kind: "mermaid" | "graphviz";
};

function collectFences(markdown: string): FenceHit[] {
  const hits: FenceHit[] = [];
  for (const re of [MERMAID_FENCE_RE, GRAPHVIZ_FENCE_RE]) {
    re.lastIndex = 0;
    const kind = re === MERMAID_FENCE_RE ? "mermaid" : "graphviz";
    for (const m of markdown.matchAll(re)) {
      hits.push({
        start: m.index ?? 0,
        end: (m.index ?? 0) + m[0].length,
        raw: m[0],
        def: m[1] ?? "",
        kind,
      });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  return hits;
}

/**
 * Replace diagram fences with opaque placeholders, render fragments separately.
 * Call injectDiagramFragments after marked so huge SVG/PNG never goes through the MD parser.
 */
export async function extractAndRenderDiagrams(markdown: string): Promise<{
  markdown: string;
  fragments: DiagramFragment[];
}> {
  const hits = collectFences(markdown);
  if (!hits.length) return { markdown, fragments: [] };

  const fragments: DiagramFragment[] = [];
  const parts: string[] = [];
  let last = 0;
  let i = 0;
  for (const hit of hits) {
    parts.push(markdown.slice(last, hit.start));
    try {
      const frag =
        hit.kind === "mermaid"
          ? await renderOneMermaid(hit.def, i)
          : await renderOneGraphviz(hit.def);
      fragments.push(frag);
      parts.push(DIAGRAM_PLACEHOLDER(fragments.length - 1));
    } catch (err) {
      // Node publish/claim: fail the job. Browser preview: keep fence so editing can continue.
      if (isNodeRuntime()) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`${hit.kind} render failed (publish requires PNG): ${msg}`);
      }
      console.warn(`[formatter] ${hit.kind} render failed, keeping fence`, err);
      parts.push(hit.raw);
    }
    last = hit.end;
    i += 1;
  }
  parts.push(markdown.slice(last));
  return { markdown: parts.join(""), fragments };
}

export function injectDiagramFragments(html: string, fragments: DiagramFragment[]): string {
  let out = html;
  for (let i = 0; i < fragments.length; i++) {
    const ph = DIAGRAM_PLACEHOLDER(i);
    // marked may wrap placeholder in <p>; also works on raw markdown placeholders
    const blockRe = new RegExp(
      `(?:<p>\\s*)?${ph.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s*</p>)?`,
      "g",
    );
    out = out.replace(blockRe, () => fragmentToHtml(fragments[i]!));
  }
  return out;
}

export function markdownHasMermaid(markdown: string): boolean {
  MERMAID_FENCE_RE.lastIndex = 0;
  return MERMAID_FENCE_RE.test(markdown);
}

export function markdownHasGraphviz(markdown: string): boolean {
  GRAPHVIZ_FENCE_RE.lastIndex = 0;
  return GRAPHVIZ_FENCE_RE.test(markdown);
}
