/**
 * H2 — deliver media prelude shell.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { packDeliverWarnings, prepareDeliverMedia } from "./deliver-prepare.js";

describe("packDeliverWarnings", () => {
  it("omits empty → undefined", () => {
    assert.equal(packDeliverWarnings(), undefined);
    assert.equal(packDeliverWarnings([]), undefined);
    assert.equal(packDeliverWarnings(["", "  "]), undefined);
  });

  it("flattens and trims non-empty", () => {
    assert.deepEqual(packDeliverWarnings([" a ", "b"], null, ["c"]), ["a", "b", "c"]);
  });
});

describe("prepareDeliverMedia", () => {
  it("no-op when mediaProviderId missing", async () => {
    const r = await prepareDeliverMedia({}, { markdown: "# hi", html: "<p>hi</p>" });
    assert.equal(r.markdown, "# hi");
    assert.equal(r.html, "<p>hi</p>");
    assert.deepEqual(r.warnings, []);
  });

  it("surfaces missing provider as soft warning", async () => {
    const r = await prepareDeliverMedia(
      { mediaProviderId: "no-such-provider-xyz" },
      { markdown: "x" },
    );
    assert.equal(r.markdown, "x");
    assert.ok(r.warnings.some((w) => /图床未就绪/.test(w)));
  });
});

describe("source lock: adapters use prepareDeliverMedia", () => {
  it("zhihu / csdn / juejin deliver via shell (not applyMediaProvider)", async () => {
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    for (const id of ["zhihu", "csdn", "juejin"]) {
      const src = readFileSync(join(root, id, "index.js"), "utf8");
      assert.match(src, /prepareDeliverMedia\(this/, id);
      assert.doesNotMatch(src, /applyMediaProvider\(this\.mediaProviderId/, id);
      assert.doesNotMatch(src, /from ["']\.\.\/media\/apply\.js["']/, id);
    }
  });
});
