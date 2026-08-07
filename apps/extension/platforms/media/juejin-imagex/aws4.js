/**
 * Minimal AWS Signature Version 4 (public AWS algorithm).
 * Scoped for ImageX query-style requests (GET/POST, optional session token).
 *
 * Uses Web Crypto (available in MV3 SW and Node ≥18).
 */

/**
 * @param {BufferSource} key
 * @param {string} data
 * @returns {Promise<ArrayBuffer>}
 */
async function hmacSha256(key, data) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
}

/**
 * @param {BufferSource} data
 * @returns {Promise<string>}
 */
async function sha256Hex(data) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * @param {ArrayBuffer} buf
 * @returns {string}
 */
function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * @param {string} secretAccessKey
 * @param {string} dateStamp  YYYYMMDD
 * @param {string} region
 * @param {string} service
 * @returns {Promise<ArrayBuffer>}
 */
async function deriveSigningKey(secretAccessKey, dateStamp, region, service) {
  const kDate = await hmacSha256(
    new TextEncoder().encode(`AWS4${secretAccessKey}`),
    dateStamp,
  );
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

/**
 * Build sorted canonical query string (AWS requires lexicographic key order).
 * @param {URLSearchParams} params
 */
export function canonicalQueryString(params) {
  /** @type {Array<[string, string]>} */
  const pairs = [];
  for (const [k, v] of params.entries()) {
    pairs.push([encodeURIComponent(k), encodeURIComponent(v)]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return pairs.map(([k, v]) => `${k}=${v}`).join("&");
}

/**
 * @param {{
 *   method: string,
 *   url: string,
 *   accessKeyId: string,
 *   secretAccessKey: string,
 *   sessionToken?: string,
 *   region: string,
 *   service: string,
 *   amzDate?: string,
 *   body?: string | ArrayBuffer | Uint8Array,
 * }} input
 * @returns {Promise<{ headers: Record<string, string>, amzDate: string }>}
 */
export async function signAws4Request(input) {
  const method = String(input.method || "GET").toUpperCase();
  const url = new URL(input.url);
  const region = input.region;
  const service = input.service;
  const amz =
    input.amzDate ||
    new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dateStamp = amz.slice(0, 8);

  /** @type {Uint8Array} */
  let bodyBytes;
  if (input.body == null || input.body === "") {
    bodyBytes = new Uint8Array(0);
  } else if (typeof input.body === "string") {
    bodyBytes = new TextEncoder().encode(input.body);
  } else if (input.body instanceof ArrayBuffer) {
    bodyBytes = new Uint8Array(input.body);
  } else {
    bodyBytes = input.body;
  }

  const payloadHash = await sha256Hex(bodyBytes);
  const host = url.host;
  const canonicalQuery = canonicalQueryString(url.searchParams);

  /** @type {Record<string, string>} */
  const signedHeadersMap = {
    host: host,
    "x-amz-date": amz,
  };
  if (input.sessionToken) {
    signedHeadersMap["x-amz-security-token"] = input.sessionToken;
  }
  if (method === "POST" || method === "PUT") {
    // ImageX Commit uses empty body; still declare content-length when callers set it.
  }

  const signedHeaderNames = Object.keys(signedHeadersMap).sort();
  const canonicalHeaders = signedHeaderNames
    .map((n) => `${n}:${signedHeadersMap[n]}\n`)
    .join("");
  const signedHeaders = signedHeaderNames.join(";");

  const canonicalRequest = [
    method,
    url.pathname || "/",
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amz,
    credentialScope,
    await sha256Hex(new TextEncoder().encode(canonicalRequest)),
  ].join("\n");

  const signingKey = await deriveSigningKey(
    input.secretAccessKey,
    dateStamp,
    region,
    service,
  );
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  /** @type {Record<string, string>} */
  const headers = {
    Host: host,
    "X-Amz-Date": amz,
    Authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  if (input.sessionToken) {
    headers["X-Amz-Security-Token"] = input.sessionToken;
  }

  return { headers, amzDate: amz };
}
