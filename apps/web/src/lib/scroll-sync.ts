/**
 * Dual-pane scroll binding.
 * Maps progress between adjacent matched headings so the peer scrolls smoothly
 * instead of snapping to each section title.
 * Scroll root discovery lives in EditorAdapter.getScrollRoot().
 */

function scrollDelta(el: HTMLElement): number {
  return el.scrollHeight - el.clientHeight;
}

function scrollRatio(el: HTMLElement): number {
  const max = scrollDelta(el);
  if (max <= 0) return 0;
  return el.scrollTop / max;
}

function applyScrollRatio(el: HTMLElement, ratio: number) {
  const max = scrollDelta(el);
  if (max <= 0) return;
  el.scrollTop = ratio * max;
}

function contentTop(el: HTMLElement, scrollParent: HTMLElement): number {
  return (
    el.getBoundingClientRect().top -
    scrollParent.getBoundingClientRect().top +
    scrollParent.scrollTop
  );
}

type HeadHit = { el: HTMLElement; text: string; top: number };

function headingsIn(scrollParent: HTMLElement): HeadHit[] {
  return [...scrollParent.querySelectorAll<HTMLElement>("h1, h2, h3")]
    .map((el) => ({
      el,
      text: (el.textContent || "").replace(/\s+/g, " ").trim(),
      top: contentTop(el, scrollParent),
    }))
    .filter((h) => h.text.length > 0);
}

/** Pair headings that exist on both panes (stable order, first text match). */
function pairedTops(
  fromHeads: HeadHit[],
  toHeads: HeadHit[],
): Array<{ from: number; to: number }> {
  const used = new Set<number>();
  const pairs: Array<{ from: number; to: number }> = [];
  for (const fh of fromHeads) {
    const idx = toHeads.findIndex((th, i) => !used.has(i) && th.text === fh.text);
    if (idx < 0) continue;
    used.add(idx);
    pairs.push({ from: fh.top, to: toHeads[idx]!.top });
  }
  return pairs;
}

/**
 * Map source scrollTop onto target using linear interpolation between
 * consecutive shared headings. Falls back to global ratio when < 2 pairs.
 */
function mapScrollByHeadings(
  from: HTMLElement,
  to: HTMLElement,
  fromHeads: HeadHit[],
  toHeads: HeadHit[],
): number | null {
  const pairs = pairedTops(fromHeads, toHeads);
  if (pairs.length < 2) return null;

  const fromEnd = from.scrollHeight;
  const toEnd = to.scrollHeight;
  const anchors = [
    { from: 0, to: 0 },
    ...pairs,
    { from: fromEnd, to: toEnd },
  ];

  const y = from.scrollTop;
  let i = 0;
  while (i < anchors.length - 2 && anchors[i + 1]!.from <= y) i += 1;

  const a = anchors[i]!;
  const b = anchors[i + 1]!;
  const span = b.from - a.from;
  const t = span <= 0 ? 0 : Math.min(1, Math.max(0, (y - a.from) / span));
  const mapped = a.to + t * (b.to - a.to);
  const max = scrollDelta(to);
  return Math.max(0, Math.min(max, mapped));
}

export function bindHeadingScrollSync(
  editorScroll: HTMLElement,
  previewScroll: HTMLElement,
): () => void {
  let syncing = false;

  const mirror = (from: HTMLElement, to: HTMLElement) => {
    if (syncing) return;
    syncing = true;
    try {
      const mapped = mapScrollByHeadings(
        from,
        to,
        headingsIn(from),
        headingsIn(to),
      );
      if (mapped != null) {
        to.scrollTop = mapped;
      } else {
        applyScrollRatio(to, scrollRatio(from));
      }
    } finally {
      requestAnimationFrame(() => {
        syncing = false;
      });
    }
  };

  const onEditor = () => mirror(editorScroll, previewScroll);
  const onPreview = () => mirror(previewScroll, editorScroll);
  editorScroll.addEventListener("scroll", onEditor, { passive: true });
  previewScroll.addEventListener("scroll", onPreview, { passive: true });

  return () => {
    editorScroll.removeEventListener("scroll", onEditor);
    previewScroll.removeEventListener("scroll", onPreview);
  };
}
