export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function uid(): string {
  return crypto.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function nowLocal(): string {
  return new Date().toLocaleString("zh-CN", { hour12: false });
}

/** Display timestamps without ISO noise (e.g. drop `.206Z`). */
export function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return raw.replace(/\.\d{3}Z$/i, "").replace("T", " ").replace(/Z$/i, "");
  }
  return d.toLocaleString("zh-CN", { hour12: false });
}

export function toast(message: string): void {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

export function qs<T extends Element>(sel: string): T {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`Missing element: ${sel}`);
  return el as T;
}

export function qsa(sel: string): Element[] {
  return [...document.querySelectorAll(sel)];
}
