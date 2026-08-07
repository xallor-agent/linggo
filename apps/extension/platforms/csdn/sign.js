/**
 * CSDN bizapi x-ca-* HMAC (same client key/secret baked into editor.csdn.net).
 * Control flow matches community Wechatsync / common CSDN blog tooling — not invented.
 *
 * Sign string lines (Accept is star-slash-star, written carefully to avoid ending this comment):
 *   GET:  METHOD, Accept, empty MD5, empty Content-Type, empty, x-ca headers, PATH
 *   POST: METHOD, Accept, empty MD5, application/json, empty, x-ca headers, PATH
 */

/** Public editor client credentials (visible in CSDN web bundle). */
export const CSDN_API_KEY = "203803574";
export const CSDN_API_SECRET = "9znpamsyl2c7cdrr9sas0le9vbc3r6ba";

/** Accept header value required by the CA signature string. */
const ACCEPT_ALL = ["*", "/", "*"].join("");

export function createUuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function hmacSha256Base64(message, secret) {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  const bytes = new Uint8Array(signature);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * @param {string} apiPath e.g. /blog-console-api/v3/mdeditor/saveArticle
 * @param {'GET' | 'POST'} method
 */
export async function signCsdnRequest(apiPath, method = "POST") {
  const nonce = createUuid();
  const signStr =
    method === "GET"
      ? `GET\n${ACCEPT_ALL}\n\n\n\nx-ca-key:${CSDN_API_KEY}\nx-ca-nonce:${nonce}\n${apiPath}`
      : `POST\n${ACCEPT_ALL}\n\napplication/json\n\nx-ca-key:${CSDN_API_KEY}\nx-ca-nonce:${nonce}\n${apiPath}`;

  const signature = await hmacSha256Base64(signStr, CSDN_API_SECRET);

  /** @type {Record<string, string>} */
  const headers = {
    Accept: ACCEPT_ALL,
    "x-ca-key": CSDN_API_KEY,
    "x-ca-nonce": nonce,
    "x-ca-signature": signature,
    "x-ca-signature-headers": "x-ca-key,x-ca-nonce",
    Origin: "https://editor.csdn.net",
    Referer: "https://editor.csdn.net/",
  };
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}
