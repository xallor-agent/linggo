import { dataImageToBlob } from "../image-data.js";
/**
 * Juejin ImageX 5-step upload (clean-room control flow).
 *
 * gen_token → ApplyImageUpload (SigV4) → TOS PUT (CRC32) → CommitImageUpload → get_img_url
 *
 * Soft-fail belongs in the MediaProvider layer; this module throws on hard failures.
 */

import { signAws4Request } from "./aws4.js";
import {
  IMAGEX_AID,
  IMAGEX_API_HOST,
  IMAGEX_REGION,
  IMAGEX_SERVICE,
  IMAGEX_SERVICE_ID,
  JUEJIN_API,
} from "./constants.js";
import { crc32Hex } from "./crc32.js";

/**
 * @typedef {{ AccessKeyId: string, SecretAccessKey: string, SessionToken: string, ExpiredTimeMs: number }} ImageXToken
 * @typedef {{ StoreUri: string, Auth: string, UploadID?: string }} StoreInfo
 * @typedef {{ StoreInfos: StoreInfo[], UploadHosts: string[], SessionKey: string }} UploadAddress
 */

function newClientUuid() {
  return (
    "xxxxxxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)) +
    Date.now().toString()
  );
}

/** Session-scoped client uuid + STS cache (one deliver / materialize pass). */
export function createImageXSession() {
  /** @type {ImageXToken | null} */
  let token = null;
  const uuid = newClientUuid();

  return {
    uuid,
    /**
     * @returns {Promise<ImageXToken>}
     */
    async getToken() {
      if (token && Date.now() < token.ExpiredTimeMs - 60_000) return token;

      const url = `${JUEJIN_API}/imagex/v2/gen_token?aid=${IMAGEX_AID}&uuid=${uuid}&client=web`;
      const res = await fetch(url, {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json, text/plain, */*",
          Origin: "https://juejin.cn",
          Referer: "https://juejin.cn/",
        },
      });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`juejin imagex gen_token non-JSON: ${text.slice(0, 120)}`);
      }
      if (json?.err_no && json.err_no !== 0) {
        throw new Error(json.err_msg || `juejin imagex gen_token err_no=${json.err_no}`);
      }
      const t = json?.data?.token;
      if (!t?.AccessKeyId || !t?.SecretAccessKey) {
        throw new Error("juejin imagex gen_token: missing STS fields");
      }
      token = {
        AccessKeyId: String(t.AccessKeyId),
        SecretAccessKey: String(t.SecretAccessKey),
        SessionToken: String(t.SessionToken || ""),
        ExpiredTimeMs: new Date(t.ExpiredTime).getTime() || Date.now() + 14 * 60_000,
      };
      return token;
    },
  };
}

/**
 * @param {ImageXToken} token
 * @returns {Promise<UploadAddress>}
 */
export async function applyImageUpload(token) {
  const url = `${IMAGEX_API_HOST}/?Action=ApplyImageUpload&Version=2018-08-01&ServiceId=${IMAGEX_SERVICE_ID}`;
  const { headers } = await signAws4Request({
    method: "GET",
    url,
    accessKeyId: token.AccessKeyId,
    secretAccessKey: token.SecretAccessKey,
    sessionToken: token.SessionToken,
    region: IMAGEX_REGION,
    service: IMAGEX_SERVICE,
  });
  const res = await fetch(url, { method: "GET", headers });
  const json = await res.json();
  const addr = json?.Result?.UploadAddress;
  if (!addr?.StoreInfos?.[0] || !addr?.UploadHosts?.[0] || !addr?.SessionKey) {
    throw new Error("juejin imagex ApplyImageUpload: missing UploadAddress");
  }
  return addr;
}

/**
 * @param {UploadAddress} address
 * @param {Blob} blob
 */
export async function putImageToTos(address, blob) {
  const store = address.StoreInfos[0];
  const host = address.UploadHosts[0];
  if (!store || !host) throw new Error("juejin imagex TOS: incomplete address");

  const buf = await blob.arrayBuffer();
  const crc = crc32Hex(buf);
  const uploadUrl = `https://${host}/${store.StoreUri}`;
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: store.Auth,
      "Content-Type": blob.type || "application/octet-stream",
      "Content-CRC32": crc,
    },
    body: blob,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`juejin imagex TOS PUT ${res.status}: ${text.slice(0, 120)}`);
  }
}

/**
 * @param {ImageXToken} token
 * @param {string} sessionKey
 */
export async function commitImageUpload(token, sessionKey) {
  const url =
    `${IMAGEX_API_HOST}/?Action=CommitImageUpload&Version=2018-08-01` +
    `&SessionKey=${encodeURIComponent(sessionKey)}&ServiceId=${IMAGEX_SERVICE_ID}`;
  const { headers } = await signAws4Request({
    method: "POST",
    url,
    accessKeyId: token.AccessKeyId,
    secretAccessKey: token.SecretAccessKey,
    sessionToken: token.SessionToken,
    region: IMAGEX_REGION,
    service: IMAGEX_SERVICE,
    body: "",
  });
  const res = await fetch(url, {
    method: "POST",
    headers: { ...headers, "Content-Length": "0" },
  });
  const json = await res.json();
  if (!json?.Result) {
    throw new Error("juejin imagex CommitImageUpload failed");
  }
  return json.Result;
}

/**
 * @param {string} uuid
 * @param {string} uri  StoreUri
 * @returns {Promise<string>} CDN URL
 */
export async function getImageCdnUrl(uuid, uri) {
  const url =
    `${JUEJIN_API}/imagex/v2/get_img_url?aid=${IMAGEX_AID}&uuid=${uuid}` +
    `&uri=${encodeURIComponent(uri)}&img_type=private`;
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      Origin: "https://juejin.cn",
      Referer: "https://juejin.cn/",
    },
  });
  const json = await res.json();
  if (json?.err_no && json.err_no !== 0) {
    throw new Error(json.err_msg || `juejin imagex get_img_url err_no=${json.err_no}`);
  }
  const cdn = json?.data?.main_url || json?.data?.backup_url;
  if (!cdn) throw new Error("juejin imagex get_img_url: missing URL");
  return String(cdn);
}

/**
 * Full upload for one blob → CDN URL.
 * @param {Blob} blob
 * @param {{ session?: ReturnType<typeof createImageXSession> }} [opts]
 */
export async function uploadBlobViaImageX(blob, opts = {}) {
  const session = opts.session || createImageXSession();
  const token = await session.getToken();
  const address = await applyImageUpload(token);
  await putImageToTos(address, blob);
  await commitImageUpload(token, address.SessionKey);
  const storeUri = address.StoreInfos[0]?.StoreUri;
  if (!storeUri) throw new Error("juejin imagex: missing StoreUri");
  return getImageCdnUrl(session.uuid, storeUri);
}

/**
 * Fetch remote / data URI then upload.
 * @param {string} src
 * @param {{ session?: ReturnType<typeof createImageXSession> }} [opts]
 */
export async function uploadSrcViaImageX(src, opts = {}) {
  let blob;
  if (src.startsWith("data:image/")) {
    blob = dataImageToBlob(src);
  } else {
    const r = await fetch(src, { credentials: "omit" });
    if (!r.ok) throw new Error(`fetch image ${r.status}`);
    blob = await r.blob();
  }
  return uploadBlobViaImageX(blob, opts);
}
