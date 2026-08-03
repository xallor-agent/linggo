/**
 * Locate the element that actually scrolls inside a Vditor host.
 * wysiwyg: `pre.vditor-reset` (overflow:auto) — NOT `.vditor-wysiwyg`.
 */

function canOverflowY(el: HTMLElement): boolean {
  const y = getComputedStyle(el).overflowY;
  return y === "auto" || y === "scroll" || y === "overlay";
}

function scrollDelta(el: HTMLElement): number {
  return el.scrollHeight - el.clientHeight;
}

export function findVditorScrollRoot(host: HTMLElement): HTMLElement | null {
  const preferred = [
    host.querySelector<HTMLElement>(".vditor-wysiwyg pre.vditor-reset"),
    host.querySelector<HTMLElement>(".vditor-ir pre.vditor-reset"),
    host.querySelector<HTMLElement>(".vditor-sv"),
    host.querySelector<HTMLElement>(".vditor-preview > .vditor-reset"),
    host.querySelector<HTMLElement>(".vditor-content"),
  ];

  for (const el of preferred) {
    if (el && canOverflowY(el) && scrollDelta(el) > 2) return el;
  }

  let best: HTMLElement | null = null;
  let bestDelta = 0;
  for (const el of host.querySelectorAll<HTMLElement>("*")) {
    if (!canOverflowY(el)) continue;
    const d = scrollDelta(el);
    if (d > bestDelta) {
      bestDelta = d;
      best = el;
    }
  }
  return best;
}
