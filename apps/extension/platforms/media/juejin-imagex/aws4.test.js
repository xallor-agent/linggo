import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canonicalQueryString, signAws4Request } from "./aws4.js";

describe("canonicalQueryString", () => {
  it("sorts keys lexicographically", () => {
    const p = new URLSearchParams();
    p.set("Version", "2018-08-01");
    p.set("Action", "ApplyImageUpload");
    p.set("ServiceId", "73owjymdk6");
    const q = canonicalQueryString(p);
    assert.equal(q, "Action=ApplyImageUpload&ServiceId=73owjymdk6&Version=2018-08-01");
  });
});

describe("signAws4Request", () => {
  it("produces stable Authorization for fixed amzDate", async () => {
    const url =
      "https://imagex.bytedanceapi.com/?Action=ApplyImageUpload&Version=2018-08-01&ServiceId=73owjymdk6";
    const a = await signAws4Request({
      method: "GET",
      url,
      accessKeyId: "AKIATEST",
      secretAccessKey: "secret",
      sessionToken: "sess",
      region: "cn-north-1",
      service: "imagex",
      amzDate: "20260115T120000Z",
    });
    const b = await signAws4Request({
      method: "GET",
      url,
      accessKeyId: "AKIATEST",
      secretAccessKey: "secret",
      sessionToken: "sess",
      region: "cn-north-1",
      service: "imagex",
      amzDate: "20260115T120000Z",
    });
    assert.equal(a.headers.Authorization, b.headers.Authorization);
    assert.match(a.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIATEST\//);
    assert.equal(a.headers["X-Amz-Security-Token"], "sess");
    assert.equal(a.headers["X-Amz-Date"], "20260115T120000Z");
    assert.match(a.headers.Authorization, /SignedHeaders=host;x-amz-date;x-amz-security-token/);
  });
});
