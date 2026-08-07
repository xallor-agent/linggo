/**
 * Unit tests for shared probe helpers (Node — no chrome.cookies).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickHumanLabel } from "./probe.js";

describe("pickHumanLabel", () => {
  it("prefers non-numeric nicknames over spaceUserId", () => {
    assert.equal(
      pickHumanLabel(["", 3837461, "WangAndy", "blog-app"]),
      "WangAndy",
    );
  });

  it("skips pure digits by default", () => {
    assert.equal(pickHumanLabel([3837461, ""]), "");
    assert.equal(pickHumanLabel([3837461], { allowNumeric: true }), "3837461");
  });
});
