/**
 * Browser-level guard for workspace side-pane resize.
 * Requires Vite on http://127.0.0.1:5173 with workbench + right pane open.
 *
 *   npx playwright install chromium   # once
 *   node scripts/side-resize.e2e.mjs
 */
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);

async function main() {
  let playwright;
  try {
    playwright = require("playwright");
  } catch {
    console.error("playwright not installed; skip e2e (unit tests still cover binder)");
    process.exit(0);
  }

  const { chromium } = playwright;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  try {
    await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle", timeout: 15000 });

    // Open workbench if needed
    const wsBtn = page.getByRole("button", { name: "工作台" });
    if (await wsBtn.count()) await wsBtn.click();

    // Ensure right pane open (platform or agent)
    const resize = page.getByTestId("workspace-side-resize");
    if (!(await resize.count())) {
      const openBtn = page.getByTitle("打开右侧分栏");
      if (await openBtn.count()) await openBtn.click();
      else {
        const agent = page.getByTitle("AI 助手");
        if (await agent.count()) await agent.click();
      }
    }

    await resize.waitFor({ state: "visible", timeout: 8000 });
    const pane = page.getByTestId("workspace-side-pane");
    await pane.waitFor({ state: "visible" });

    const before = await pane.evaluate((el) => el.getBoundingClientRect().width);
    const box = await resize.boundingBox();
    assert.ok(box, "resize handle has a box");

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();

    const after = await pane.evaluate((el) => el.getBoundingClientRect().width);
    assert.ok(
      Math.abs(after - before) >= 40,
      `expected side pane width to change by >=40px (before=${before}, after=${after})`,
    );
    console.log(`e2e OK: side width ${before.toFixed(1)} → ${after.toFixed(1)}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
