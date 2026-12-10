export type Kid = Node | string | number | boolean | null | undefined | Kid[];
type Props = Record<string, unknown>;

function append(e: ParentNode, kids: Kid[]) {
  for (const c of kids) {
    if (c == null || typeof c === 'boolean') continue;
    if (Array.isArray(c)) append(e, c);
    else if (c instanceof Node) e.append(c);
    else e.append(document.createTextNode(String(c)));
  }
}

/** Append children (strings, nodes, nested arrays; null/false skipped) to an existing node. */
export const mount = (parent: ParentNode, ...kids: Kid[]) => append(parent, kids);

/** Tiny hyperscript helper: el('div', {class:'x', onclick: fn}, child, 'text', [more]) */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k === 'class') e.className = String(v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else e.setAttribute(k, String(v));
  }
  append(e, kids);
  return e;
}

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error('missing #' + id);
  return e as T;
};

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const hhmm = (d: Date) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
export const money = (n: number | string) => '₱' + Number(n).toLocaleString('en-US');
export const num = (n: number | string) => Number(n).toLocaleString('en-US');

export function ago(t: number): string {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
}

export function lsGet<T>(k: string, d: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
}
export function lsSet(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } }

let toastTimer: number | undefined;
/** A short message at the bottom of the page. With `undo`, it carries one button (and stays a little longer) for taking the action back. */
export function toast(msg: string, undo?: { label: string; run: () => void | Promise<void> }) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('act', !!undo);
  if (undo) t.append(el('button', { class: 'tbtn', onclick: () => { t.classList.remove('show'); void undo.run(); } }, undo.label));
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), undo ? 9000 : 4500);
}

export const newId = (prefix: string) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
