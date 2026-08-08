import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertDeliverSession } from "./deliver-session.js";

describe("assertDeliverSession", () => {
  it("requires checkSession (no silent skip)", async () => {
    await assert.rejects(
      () => assertDeliverSession({ id: "x" }),
      /checkSession required/,
    );
  });

  it("uses checkSession and throws product error when not ok", async () => {
    await assert.rejects(
      () =>
        assertDeliverSession({
          id: "zhihu",
          async checkSession() {
            return { ok: false, error: "need login" };
          },
        }),
      /need login/,
    );
  });

  it("does not call checkAuth", async () => {
    let authHits = 0;
    const r = await assertDeliverSession({
      id: "csdn",
      async checkAuth() {
        authHits += 1;
        return { ok: true, name: "heavy" };
      },
      async checkSession() {
        return { ok: true, name: "light" };
      },
    });
    assert.equal(r.name, "light");
    assert.equal(authHits, 0);
  });
});
