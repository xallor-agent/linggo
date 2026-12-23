// Serialized into the MAIN world. Uses the observed Zhihu Draft editor model
// instead of assigning to contenteditable DOM directly.
export async function zhihuEditorCommand(command, payload = {}) {
  if (location.origin !== "https://zhuanlan.zhihu.com" ||
      !/^\/(?:write|p\/\d+\/edit)\/?$/.test(location.pathname)) return {supported:false};

  const roots = [...document.querySelectorAll('.public-DraftEditor-content[contenteditable="true"]')]
    .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
  if (roots.length !== 1) return { supported: false };

  const el = roots[0];
  const key = Object.keys(el).find((name) => name.startsWith("__reactFiber$"));
  let editor;
  for (let fiber = el[key]; fiber; fiber = fiber.return) {
    const instance = fiber.stateNode;
    if (typeof instance?.resetWithValue === "function" && typeof instance.toHTML === "function" &&
        typeof instance.isContentEmpty === "function") {
      editor = instance;
      break;
    }
  }
  if (!editor || editor.props?.readOnly) return { supported: false };

  if (command === "probe") return {supported:true};

  // Zhihu may assign a draft ID on autosave. Only the same mounted editor
  // can cross /write -> /p/<id>/edit, and it cannot switch between IDs.
  const keyForDraft = Symbol.for("linggo.zhihu.draft");
  function draft() {
    const path = location.pathname.replace(/\/$/, "");
    const prev = el[keyForDraft];
    if (prev?.editor === editor && prev.path === "/write" && /^\/p\/\d+\/edit$/.test(path)) prev.path = path;
    if (prev?.editor !== editor || prev.path !== path) {
      el[keyForDraft] = {editor, path, url: location.href, id: crypto.randomUUID()};
    }
    return el[keyForDraft];
  }
  const target = draft();
  const read = () => editor.toHTML({source:"Linggo_manual_import"});
  const content = read();
  if (command === "inspect") {
    return {supported:true, kind:"richtext", url:target.url, editorId:target.id, empty:editor.isContentEmpty(), content};
  }
  if (command !== "write" || payload.expected.editorId !== target.id || payload.expected.content !== content) {
    throw Error("编辑页面或正文已变化，请重新打开导入");
  }

  // A React update may finish after resetWithValue returns. Never repeat the write.
  editor.resetWithValue(payload.body);
  for (let i = 0; i < 40; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    if (!el.isConnected || draft() !== target || editor.props?.readOnly) {
      throw Error("写入期间编辑器发生变化，请检查正文；不会自动重试");
    }
    const actual = read();
    if (actual !== content || actual === payload.body) return {written:true, content:actual};
  }
  throw Error("知乎编辑器未确认写入，请检查正文；不会自动重试");
}
