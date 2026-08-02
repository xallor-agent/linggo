import assert from "node:assert/strict";
import test from "node:test";
import { SORT_STEP, midpointSortOrder, nextAppendSortOrder } from "./sort-order.js";

test("SORT_STEP is 1<<20", () => {
  assert.equal(SORT_STEP, 1_048_576);
});

test("midpoint between neighbors", () => {
  assert.equal(midpointSortOrder(SORT_STEP, 2 * SORT_STEP), Math.floor((SORT_STEP + 2 * SORT_STEP) / 2));
});

test("midpoint at ends", () => {
  assert.equal(midpointSortOrder(null, SORT_STEP), 0);
  assert.equal(midpointSortOrder(SORT_STEP, null), 2 * SORT_STEP);
  assert.equal(midpointSortOrder(null, null), SORT_STEP);
});

test("midpoint exhausted throws", () => {
  assert.throws(() => midpointSortOrder(10, 11), /gap exhausted/);
});

test("nextAppendSortOrder", () => {
  assert.equal(nextAppendSortOrder(null), SORT_STEP);
  assert.equal(nextAppendSortOrder(0), SORT_STEP);
  assert.equal(nextAppendSortOrder(SORT_STEP), 2 * SORT_STEP);
});
