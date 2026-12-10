import './styles.css';
import { $, toast } from './util';
import { openDetail } from './views/detail';
import { state, gate, hooks, expireHolds } from './state';
import { startIdleGuard } from './idle';
import { backend, startBackend } from './backend';
import { renderBoard, tick } from './board';
import { setStatus, updateAdmin, updateFavBadge, updateMe, updateMsgBadge, requireUser } from './chrome';
import { drawTray } from './views/compare';
import { openVisit } from './views/visit';
import { startI18n } from './i18n';
import { isModalOpen, closeModal, refreshModal, trapTab } from './modal';
import { openInfo } from './views/info';
import { openFavs } from './views/favs';
import { setDemoRole } from './backend/local';
import { openInbox } from './views/chat';
import { mountIcons } from './icons';
import { openFilters } from './views/filters';
import { fromQuery } from './urlstate';
import { heroScene } from './iso';
import { openAdmin } from './views/admin';
import { openSell } from './views/sell';

// A link like #phone=<id> opens that phone once the stock has loaded (and again if the link changes).
let hashDone = false;
function openFromHash(force = false) {
  const m = /^#phone=([\w-]+)$/.exec(location.hash);
  if (!m || !state.loaded || (hashDone && !force)) return;
  hashDone = true;
  if (state.listings.some((l) => l.id === m[1])) openDetail(m[1]);
  else { history.replaceState(null, '', location.pathname + location.search); toast('That phone is no longer in the store.'); }
}
addEventListener('hashchange', () => openFromHash(true));
const renderAll = () => { renderBoard(); if (state.loaded) { setStatus(); openFromHash(); } };
hooks.renderAll = renderAll;
hooks.updateMe = updateMe;
hooks.updateFavBadge = updateFavBadge;
hooks.updateAdmin = updateAdmin;
hooks.updateMsgBadge = updateMsgBadge;

mountIcons();
// header + footer buttons
document.getElementById('visitLink')!.onclick = () => openVisit();
document.querySelectorAll<HTMLElement>('[data-i]').forEach((b) => { b.onclick = () => openInfo(b.dataset.i!); });
$('adminBtn').onclick = () => openAdmin();
$('roleBtn').onclick = () => setDemoRole(state.isAdmin ? 'customer' : 'owner');
$('favBtn').onclick = openFavs;
$('msgBtn').onclick = () => requireUser(() => openInbox());
$('fBtn').onclick = openFilters;
$('sellBtn').onclick = () => { if (state.isAdmin) openSell(); };

$('introArt').innerHTML = heroScene();

// offline banner
const offline = () => { $('offline').hidden = navigator.onLine; };
addEventListener('online', offline); addEventListener('offline', offline); offline();

// the terminal behind the page drifts a little as you scroll, so the sign feels like it hangs in front of it
let py = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)'); // no parallax for people who asked for less motion
addEventListener('scroll', () => {
  if (py || calm.matches) return;
  py = requestAnimationFrame(() => { py = 0; document.documentElement.style.setProperty('--py', String(Math.min(scrollY * 0.08, 48))); });
}, { passive: true });

// keyboard: Esc closes, "/" focuses search, Enter/Space opens a focused board row
document.addEventListener('keydown', (e) => {
  trapTab(e);
  if (e.key === 'Escape' && isModalOpen()) closeModal();
  if (e.key === '/' && !isModalOpen() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) { e.preventDefault(); $('q').focus(); }
  const a = document.activeElement as HTMLElement | null;
  if ((e.key === 'Enter' || e.key === ' ') && a?.classList.contains('r')) { e.preventDefault(); a.click(); }
});

// board timer + search box + pause on hover
setInterval(tick, 100);
setInterval(() => { if (state.loaded && !isModalOpen()) renderBoard(); }, 60000);
setInterval(() => { if (state.loaded && expireHolds()) { renderBoard(); refreshModal(); } drawTray(); }, 20000); // a hold that runs out frees the phone without a reload
// A phone the store hides sends customers no live event (they can no longer read the row), so re-read the stock now and then
const resync = () => { if (state.loaded && state.store === 'supabase' && !isModalOpen() && !document.hidden) void backend.refresh().catch(() => {}); };
setInterval(resync, 60000);
document.addEventListener('visibilitychange', resync);
startIdleGuard(); // team members are signed out after 30 minutes without use
$<HTMLInputElement>('q').addEventListener('input', (e) => { gate.q = (e.target as HTMLInputElement).value.trim(); gate.sp = 0; renderBoard(); });
$('board').addEventListener('mouseenter', () => { gate.paused = true; });
$('board').addEventListener('mouseleave', () => { gate.paused = false; });

// a shared link can carry a search: ?q=iphone&brand=Apple&max=40000
{
  const s = fromQuery(location.search);
  gate.q = s.q; gate.f = s.f;
  $<HTMLInputElement>('q').value = s.q;
}

// go: draw the empty board right away ("Loading…" tiles), then fill it once the backend is up
renderAll();
updateMe();
await startBackend();
updateMe();
updateFavBadge();
updateAdmin();
updateMsgBadge();
renderAll();
startI18n();
