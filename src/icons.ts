// A small inline-SVG icon set (24px grid, 1.8 stroke), so icons look the same on every device instead of depending on emoji fonts.
const PATHS: Record<string, string> = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7.5 8.5 6 8.5-6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.3C19.5 15.4 12 20 12 20z"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4.5h11.5l-2 4 2 4H5"/>',
  pin: '<path d="M12 21s7-6.1 7-11.4a7 7 0 1 0-14 0C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.6" r="2.4"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.3 2.9 7.6 7 9.5 4.1-1.9 7-5.2 7-9.5V6l-7-3z"/><path d="m9 12 2 2 4-4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  'chev-left': '<path d="m15 5-7 7 7 7"/>',
  'chev-right': '<path d="m9 5 7 7-7 7"/>',
  compare: '<path d="M8 3 4 7l4 4"/><path d="M4 7h13"/><path d="m16 21 4-4-4-4"/><path d="M20 17H7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="m21 3-6.5 18-4-7.5L3 9.5 21 3z"/>',
  star: '<path d="m12 3.6 2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.9L6.7 20.2l1-6L3.3 10l6-.9L12 3.6z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4M4.5 4.5V8H8"/><path d="M4 13a8 8 0 0 0 14.3 4M19.5 19.5V16H16"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chat: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
  bookmark: '<path d="M7 4h10v17l-5-3.5L7 21V4z"/>',
  locate: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5"/>',
  sort: '<path d="M8 5v14M8 5 4.5 8.5M8 5l3.5 3.5"/><path d="M16 19V5m0 14-3.5-3.5M16 19l3.5-3.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  store: '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
};

/** An inline SVG icon. `fill` draws it solid (for "saved" hearts and stars). */
export function icon(name: string, size = 18, fill = false): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] ?? ''}</svg>`;
  return t.content.firstElementChild as SVGElement;
}

/** Fill every `<span data-ic="name">` placeholder in the page shell with its icon. */
export function mountIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-ic]').forEach((s) => { s.replaceChildren(icon(s.dataset.ic!, +(s.dataset.size ?? 18), s.dataset.fill === '1')); });
}
