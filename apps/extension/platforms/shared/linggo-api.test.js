/**
 * Protects extension↔Linggo discovery: direct API connections must be healthy.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { discoverLinggoApiBase, probeLinggoStatus } from "./linggo-api.js";

describe("probeLinggoStatus", () => {
  it("succeeds on HTTP 200 JSON", async () => {
    const fetchImpl = async () =>
      Response.json({ connected: false });
    const data = await probeLinggoStatus("http://127.0.0.1:3000", fetchImpl);
    assert.equal(data.connected, false);
  });

  it("rejects an unhealthy API (HTTP 500)", async () => {
    const fetchImpl = async () => new Response("bad gateway", { status: 500 });
    await assert.rejects(
      () => probeLinggoStatus("http://127.0.0.1:3001", fetchImpl),
      /HTTP 500/,
    );
  });

  it("fails when TCP refused", async () => {
    const fetchImpl = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(
      () => probeLinggoStatus("http://127.0.0.1:3000", fetchImpl),
      /无响应.*Failed to fetch/,
    );
  });
});

describe("discoverLinggoApiBase", () => {
  it("defaults to the local API even when a retired Web server responds", async () => {
    const base = await discoverLinggoApiBase({
      fetchImpl: async () => Response.json({ connected: false }),
    });
    assert.equal(base, "http://127.0.0.1:3000");
  });
  it("falls back from dead :3000 to healthy :3001", async () => {
    const fetchImpl = async (url) => {
      if (String(url).includes(":3000")) {
        throw new TypeError("Failed to fetch");
      }
      return Response.json({ connected: false });
    };
    const base = await discoverLinggoApiBase({
      saved: "http://127.0.0.1:3000",
      candidates: ["http://127.0.0.1:3001", "http://127.0.0.1:3000"],
      forceDiscover: true,
      fetchImpl,
    });
    assert.equal(base, "http://127.0.0.1:3001");
  });

  it("does not treat HTTP 500 on :3001 as connected (regression)", async () => {
    const fetchImpl = async () => new Response("server error", { status: 500 });
    await assert.rejects(
      () =>
        discoverLinggoApiBase({
          saved: "http://127.0.0.1:3000",
          candidates: ["http://127.0.0.1:3001", "http://127.0.0.1:3000"],
          forceDiscover: true,
          fetchImpl,
        }),
      /无法连接 Linggo/,
    );
  });
});
