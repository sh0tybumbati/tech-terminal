import './styles.css';
import { $ } from './util';
import { state, gate, hooks } from './state';
import { backend, startBackend } from './backend';
import { renderBoard, tick } from './board';
import { setStatus, updateAdmin, updateFavBadge, updateMe, updateMsgBadge, guardProfile, requireUser } from './chrome';
import { isModalOpen, closeModal } from './modal';
import { openInfo } from './views/info';
import { openFavs } from './views/favs';
import { PLACES } from './places';
import { openInbox } from './views/chat';
import { mountIcons } from './icons';
import { openFilters } from './views/filters';
import { openAdmin } from './views/admin';
import { openSell } from './views/sell';

const renderAll = () => { renderBoard(); if (state.loaded) setStatus(); };
hooks.renderAll = renderAll;
hooks.updateMe = updateMe;
hooks.updateFavBadge = updateFavBadge;
hooks.updateAdmin = updateAdmin;
hooks.updateMsgBadge = updateMsgBadge;

// city suggestions shared by every city input (profile, listing, location picker)
const placeList = document.createElement('datalist');
placeList.id = 'ph-places';
for (const p of PLACES) placeList.append(new Option(p.name));
document.body.append(placeList);

mountIcons();
// header + footer buttons
document.querySelectorAll<HTMLElement>('[data-i]').forEach((b) => { b.onclick = () => openInfo(b.dataset.i!); });
$('adminBtn').onclick = async () => { await backend.refreshReports?.(); openAdmin(); };
$('favBtn').onclick = openFavs;
$('msgBtn').onclick = () => requireUser(() => openInbox());
$('fBtn').onclick = openFilters;
$('sellBtn').onclick = () => guardProfile(() => openSell());

// keyboard: Esc closes, "/" focuses search, Enter/Space opens a focused board row
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isModalOpen()) closeModal();
  if (e.key === '/' && !isModalOpen() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) { e.preventDefault(); $('q').focus(); }
  const a = document.activeElement as HTMLElement | null;
  if ((e.key === 'Enter' || e.key === ' ') && a?.classList.contains('r')) { e.preventDefault(); a.click(); }
});

// board timer + search box + pause on hover
setInterval(tick, 100);
setInterval(() => { if (state.loaded && !isModalOpen()) renderBoard(); }, 60000);
$<HTMLInputElement>('q').addEventListener('input', (e) => { gate.q = (e.target as HTMLInputElement).value.trim(); gate.sp = 0; renderBoard(); });
$('board').addEventListener('mouseenter', () => { gate.paused = true; });
$('board').addEventListener('mouseleave', () => { gate.paused = false; });

// go: draw the empty board right away ("Loading…" tiles), then fill it once the backend is up
renderAll();
updateMe();
await startBackend();
updateMe();
updateFavBadge();
updateAdmin();
updateMsgBadge();
renderAll();
