import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  collectNoteAssets,
  extractCoverFromFrontmatter,
  extractMarkdownImageRefs,
  localFileToDataUri,
  assetRowsToDataUriMapping,
} from "../src/assets.js";

describe("asset pipeline helpers", () => {
  it("extracts markdown images and cover frontmatter", () => {
    const md = `---
title: t
cover: ./cover.png
---

# Hi

![a](./a.png)
![b](https://example.com/b.jpg)
`;
    assert.equal(extractCoverFromFrontmatter(md), "./cover.png");
    const refs = extractMarkdownImageRefs(md);
    assert.equal(refs.length, 2);
    assert.equal(refs[0].target, "./a.png");
  });

  it("materializes local relative images", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linggo-assets-"));
    const note = path.join(dir, "note.md");
    const img = path.join(dir, "pic.png");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await fs.writeFile(img, png);
    await fs.writeFile(
      note,
      `---\ncover: ./pic.png\n---\n\n![x](./pic.png)\n`,
      "utf8",
    );
    const dest = path.join(dir, "out");
    const result = await collectNoteAssets({
      bodyMarkdown: await fs.readFile(note, "utf8"),
      sourceFilePath: note,
      destDir: dest,
    });
    assert.ok(result.assets.length >= 1);
    assert.ok(result.cover);
    assert.equal(result.warnings.length, 0);
  });

  it("rejects path traversal outside note directory", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linggo-assets-"));
    const note = path.join(dir, "note.md");
    await fs.writeFile(note, `![x](../../etc/passwd)\n`, "utf8");
    const dest = path.join(dir, "out");
    const result = await collectNoteAssets({
      bodyMarkdown: await fs.readFile(note, "utf8"),
      sourceFilePath: note,
      destDir: dest,
    });
    assert.equal(result.assets.length, 0);
    assert.ok(result.warnings.some((w) => w.includes("escapes") || w.includes("rejected")));
  });

  it("converts local files to data URIs for extension upload", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linggo-datauri-"));
    const img = path.join(dir, "pic.png");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await fs.writeFile(img, png);
    const uri = await localFileToDataUri(img, "image/png");
    assert.match(uri, /^data:image\/png;base64,/);

    const mapping = await assetRowsToDataUriMapping([
      { source_ref: "./pic.png", local_path: img, content_type: "image/png" },
    ]);
    assert.equal(mapping["./pic.png"], uri);
  });
});
