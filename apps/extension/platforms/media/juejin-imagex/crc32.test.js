import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { crc32Hex } from "./crc32.js";

describe("crc32Hex (IEEE)", () => {
  it("matches classic vector for ASCII 123456789", () => {
    const bytes = new TextEncoder().encode("123456789");
    assert.equal(crc32Hex(bytes), "cbf43926");
  });

  it("empty buffer is 00000000", () => {
    assert.equal(crc32Hex(new Uint8Array(0)), "00000000");
  });
});
