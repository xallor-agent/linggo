// Serialized into the MAIN world. Uses the observed Zhihu Draft editor model
// instead of assigning to contenteditable DOM directly.
export async function zhihuEditorCommand(command, payload = {}) {
  if (
    location.origin !== "https://zhuanlan.zhihu.com" ||
    !/^\/(?:write\/?|p\/\d+\/edit\/?)$/.test(location.pathname)
  ) {
    return { supported: false };
  }

  const roots = [...document.querySelectorAll('.public-DraftEditor-content[contenteditable="true"]')]
    .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
  if (roots.length !== 1) return { supported: false };

  const el = roots[0];
  const key = Object.keys(el).find((name) => name.startsWith("__reactFiber$"));
  let fiber = key && el[key];
  let editor = null;
  for (let i = 0; fiber && i < 40; i += 1, fiber = fiber.return) {
    const instance = fiber.stateNode;
    if (
      typeof instance?.resetWithValue === "function" &&
      typeof instance.toHTML === "function" &&
      typeof instance.isContentEmpty === "function"
    ) {
      if (instance.props?.readOnly) return { supported: false };
      editor = instance;
      break;
    }
  }
  if (!editor) return { supported: false };

  const read = () => editor.toHTML({ source: "Linggo_manual_import" });
  const hash = async (text) =>
    Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  const snapshot = async () => ({
    supported: true,
    kind: "richtext",
    url: location.href,
    fingerprint: await hash(read()),
    empty: editor.isContentEmpty(),
  });

  if (command === "inspect") return snapshot();
  if (command === "backup") return { kind: "richtext", content: read(), url: location.href };
  if (
    command !== "write" ||
    payload.expected?.url !== location.href ||
    payload.expected?.kind !== "richtext" ||
    payload.expected?.fingerprint !== (await hash(read()))
  ) {
    throw Error("编辑页面或正文已变化，请重新打开导入");
  }
  if (!editor.isContentEmpty() && payload.replace !== true) throw Error("请先确认替换当前正文");

  const expected = new DOMParser().parseFromString(payload.html, "text/html");
  const signature = (doc) => ({
    text: doc.body.textContent.replace(/\s+/g, ""),
    images: [...doc.querySelectorAll("img")].map((img) => img.getAttribute("src")),
    headings: doc.querySelectorAll("h1,h2,h3,h4,h5,h6").length,
    tables: doc.querySelectorAll("table").length,
    code: [...doc.querySelectorAll("pre")].map((pre) => pre.textContent.replace(/\r\n/g, "\n").trim()),
  });
  const wanted = JSON.stringify(signature(expected));
  editor.resetWithValue(expected.body.innerHTML);

  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (!el.isConnected || location.href !== payload.expected.url || editor.props?.readOnly) {
      throw Error("写入期间编辑器发生变化，请检查正文；不会自动重试");
    }
    const actual = JSON.stringify(signature(new DOMParser().parseFromString(read(), "text/html")));
    if (actual === wanted) return { ...(await snapshot()), written: true };
  }
  throw Error("知乎编辑器未完整接收内容，请检查当前正文；不会自动重复导入");
}
