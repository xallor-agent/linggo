/**
 * Draft-oriented HTML preprocess using a real DOM (linkedom).
 *
 * Behavior follows Wechatsync `packages/extension/src/lib/content-processor.ts`
 * (studied from references/wechatsync; GPL — rules only, not vendored):
 * - compactHtml: TreeWalker removes whitespace-only text nodes between elements
 *   (skip descendants of pre/code)
 * - removeEmptyLines: drop p/section that only contain whitespace/br
 * - removeEmptyDivs: drop empty divs unless they hold media
 */
import { parseHTML } from "linkedom";

const SHOW_TEXT = 0x4; // NodeFilter.SHOW_TEXT
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

type DomElement = {
  ownerDocument: {
    createTreeWalker: (
      root: DomElement,
      whatToShow: number,
    ) => { nextNode: () => DomNode | null };
  } | null;
  parentElement: DomElement | null;
  closest: (selectors: string) => DomElement | null;
  querySelectorAll: (selectors: string) => ArrayLike<DomElement>;
  querySelector: (selectors: string) => DomElement | null;
  childNodes: ArrayLike<DomNode>;
  tagName: string;
  innerHTML: string;
  remove: () => void;
};

type DomNode = {
  nodeType: number;
  textContent: string | null;
  previousSibling: DomNode | null;
  nextSibling: DomNode | null;
  parentElement: DomElement | null;
  remove: () => void;
};

function withRoot(html: string): { root: DomElement } {
  const { document } = parseHTML(
    `<!DOCTYPE html><html><body><div id="__linggo_root__">${html}</div></body></html>`,
  );
  const root = document.getElementById("__linggo_root__") as DomElement | null;
  if (!root) throw new Error("dom-preprocess: root missing");
  return { root };
}

/** Wechatsync compactHtml — TreeWalker on whitespace text nodes. */
export function compactHtmlDom(container: DomElement): void {
  const doc = container.ownerDocument;
  if (!doc?.createTreeWalker) {
    throw new Error("dom-preprocess: createTreeWalker unavailable");
  }
  const walker = doc.createTreeWalker(container, SHOW_TEXT);
  const nodesToRemove: DomNode[] = [];
  let node = walker.nextNode();
  while (node) {
    if (node.textContent && /^\s+$/.test(node.textContent)) {
      const prev = node.previousSibling;
      const next = node.nextSibling;
      const parent = node.parentElement;
      if (parent && !parent.closest("pre, code")) {
        if ((!prev || prev.nodeType === ELEMENT_NODE) && (!next || next.nodeType === ELEMENT_NODE)) {
          nodesToRemove.push(node);
        }
      }
    }
    node = walker.nextNode();
  }
  for (const n of nodesToRemove) n.remove();
}

function onlyBrOrWhitespace(el: DomElement): boolean {
  return Array.from(el.childNodes).every((child) => {
    if (child.nodeType === TEXT_NODE) {
      return !child.textContent?.trim();
    }
    if (child.nodeType === ELEMENT_NODE) {
      return (child as unknown as DomElement).tagName === "BR";
    }
    return true;
  });
}

/** Wechatsync removeEmptyLines */
export function removeEmptyLinesDom(container: DomElement): void {
  for (const el of Array.from(container.querySelectorAll("p, section"))) {
    if (onlyBrOrWhitespace(el)) el.remove();
  }
}

/** Wechatsync removeEmptyDivs (keep media hosts) */
export function removeEmptyDivsDom(container: DomElement): void {
  for (const div of Array.from(container.querySelectorAll("div"))) {
    if (div.querySelector("img, video, audio, canvas, svg, iframe")) continue;
    if (onlyBrOrWhitespace(div)) div.remove();
  }
}

/** Compact only (WeChat path). */
export function compactHtmlOutsidePre(html: string): string {
  const { root } = withRoot(html);
  compactHtmlDom(root);
  return root.innerHTML.trim();
}

/** Empty blocks + compact (Zhihu sanitize path). Order matches Wechatsync preprocessForPlatform. */
export function preprocessDraftHtml(html: string): string {
  const { root } = withRoot(html);
  // compact first while empty <p> still isolate adjacent whitespace text nodes
  compactHtmlDom(root);
  removeEmptyLinesDom(root);
  removeEmptyDivsDom(root);
  return root.innerHTML.trim();
}
