// Full-screen photo viewer: tap a phone's photo to enlarge it; arrows / swipe / ← → move, Esc or a tap outside closes.
import { el } from './util';
import { icon } from './icons';

export function openLightbox(imgs: string[], start = 0, alt = 'Phone photo') {
  if (!imgs.length) return;
  let i = Math.min(Math.max(start, 0), imgs.length - 1);
  const img = el('img', { alt, draggable: 'false' });
  const count = el('div', { class: 'lbc' });
  const prev = el('button', { class: 'lbn l', 'aria-label': 'Previous photo' }, icon('chev-left', 26));
  const next = el('button', { class: 'lbn r', 'aria-label': 'Next photo' }, icon('chev-right', 26));
  const close = el('button', { class: 'lbx', 'aria-label': 'Close photo' }, icon('x', 20));
  const box = el('div', { class: 'lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': alt }, close, prev, el('div', { class: 'lbs' }, img), next, count);
  const show = () => {
    img.src = imgs[i]; img.alt = `${alt} ${i + 1} of ${imgs.length}`;
    count.textContent = imgs.length > 1 ? `${i + 1} / ${imgs.length}` : '';
    prev.style.display = next.style.display = imgs.length > 1 ? '' : 'none';
  };
  const go = (d: number) => { i = (i + d + imgs.length) % imgs.length; show(); };
  const end = () => { document.removeEventListener('keydown', onKey, true); box.remove(); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); end(); }
    else if (e.key === 'ArrowLeft') { e.stopPropagation(); go(-1); }
    else if (e.key === 'ArrowRight') { e.stopPropagation(); go(1); }
  };
  prev.onclick = (e) => { e.stopPropagation(); go(-1); };
  next.onclick = (e) => { e.stopPropagation(); go(1); };
  close.onclick = end;
  box.onclick = (e) => { if (e.target === box || (e.target as HTMLElement).classList.contains('lbs')) end(); };
  let x0 = 0;
  box.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50 && imgs.length > 1) go(dx < 0 ? 1 : -1); }, { passive: true });
  document.addEventListener('keydown', onKey, true);
  show();
  document.body.append(box);
  close.focus();
}
