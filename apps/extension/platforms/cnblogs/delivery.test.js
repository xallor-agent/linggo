/**
 * Cookie × PAT × requestedMode matrix for resolveCnblogsDelivery.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveCnblogsDelivery } from "./delivery.js";
import {
  interpretCnblogsPatStorage,
} from "./pat.js";

describe("resolveCnblogsDelivery", () => {
  it("draft + any PAT → cookie draft (no degrade)", () => {
    for (const patStatus of ["none", "present", "invalid"]) {
      assert.deepEqual(
        resolveCnblogsDelivery({ requestedMode: "draft", patStatus }),
        { mode: "draft", transport: "cookie", degraded: false },
        patStatus,
      );
    }
  });

  it("publish + none → degrade cookie draft", () => {
    assert.deepEqual(
      resolveCnblogsDelivery({ requestedMode: "publish", patStatus: "none" }),
      {
        mode: "draft",
        transport: "cookie",
        degraded: true,
        reason: "missing_pat",
      },
    );
  });

  it("publish + present → openapi", () => {
    assert.deepEqual(
      resolveCnblogsDelivery({ requestedMode: "publish", patStatus: "present" }),
      { mode: "publish", transport: "openapi", degraded: false },
    );
  });

  it("publish + invalid → credential_invalid (no silent draft)", () => {
    const plan = resolveCnblogsDelivery({
      requestedMode: "publish",
      patStatus: "invalid",
    });
    assert.equal(plan.error, "credential_invalid");
    assert.equal(plan.reason, "pat_invalid");
    assert.equal(plan.degraded, false);
    assert.notEqual(plan.mode, "draft");
  });
});

describe("interpretCnblogsPatStorage", () => {
  it("empty token → none even if status says present", () => {
    assert.equal(
      interpretCnblogsPatStorage({ token: "", status: "present" }),
      "none",
    );
  });

  it("token + invalid → invalid", () => {
    assert.equal(
      interpretCnblogsPatStorage({ token: "abc", status: "invalid" }),
      "invalid",
    );
  });

  it("token without status → present", () => {
    assert.equal(interpretCnblogsPatStorage({ token: "abc" }), "present");
  });
});
