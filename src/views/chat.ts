// Messages: the inbox, and one conversation between a buyer and a seller about one listing.
import { state, canReview } from '../state';
import type { Message, Thread } from '../types';
import { ago, el, hhmm, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { avatar } from '../chrome';
import { openDetail } from './detail';
import { openProfile } from './profile';
import { openReport } from './report';
import { icon } from '../icons';

const drafts: Record<string, string> = {};

const otherOf = (t: Thread) => (t.sellerId === state.myId ? t.buyerId : t.sellerId);
const listingOf = (t: Thread) => state.listings.find((l) => l.id === t.listingId);
const title = (t: Thread) => { const l = listingOf(t); return l ? l.brand + ' ' + l.model : 'A listing that is no longer up'; };

export function openInbox(silent?: boolean) {
  state.viewingThread = null;
  const threads = state.threads.filter((t) => t.last); // a conversation nobody has written in yet is not shown
  const rows = threads.map((t) => {
    const o = state.profiles[otherOf(t)], selling = t.sellerId === state.myId;
    return el('div', { class: 'prow chatrow' + (t.unread ? ' unread' : ''), role: 'button', tabindex: '0', onclick: () => openThread(t.id) },
      avatar(o || { name: '?' }, 38),
      el('div', { class: 'm' },
        el('b', {}, o?.name || 'Someone'),
        el('small', {}, title(t) + ' · ' + (selling ? 'you’re selling' : 'you’re buying')),
        el('small', { class: 'snip' }, (t.lastBy === state.myId ? 'You: ' : '') + t.last)),
      el('div', { class: 'a', style: 'flex-direction:column;align-items:flex-end;gap:4px' }, el('small', { style: 'color:var(--mut)' }, ago(t.lastAt)), t.unread ? el('span', { class: 'dot' }, String(t.unread)) : null));
  });
  show([
    el('h2', {}, 'Messages'),
    el('p', { class: 'sub' }, 'Your conversations with buyers and sellers. Open a phone and tap “Message seller” to start one.'),
    rows.length ? rows : el('div', { style: 'color:var(--mut);padding:18px 0' }, 'No conversations yet.'),
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { live: () => openInbox(true), silent });
}

function bubble(m: Message) {
  return el('div', { class: 'bub' + (m.senderId === state.myId ? ' me' : '') }, m.body, el('small', {}, hhmm(new Date(m.ts))));
}
const dayLabel = (ts: number) => {
  const d = new Date(ts), today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

export function openThread(id: string) {
  const first = state.threads.find((x) => x.id === id);
  if (!first) { toast('That conversation is no longer available.'); return; }
  state.viewingThread = id;
  const me = state.myId, otherId = otherOf(first), o = state.profiles[otherId];
  const list = el('div', { class: 'msgs', 'aria-live': 'polite' });
  const input = el('textarea', { rows: 2, maxlength: 2000, placeholder: 'Write a message…  (Enter to send, Shift+Enter for a new line)', 'aria-label': 'Message' });
  input.value = drafts[id] ?? '';
  input.oninput = () => { drafts[id] = input.value; };
  const err = el('div', { class: 'err' });
  const sendBtn = el('button', { class: 'btn sm' }, 'Send');
  const doSend = async () => {
    const body = input.value.trim();
    if (!body) return;
    sendBtn.disabled = true;
    err.textContent = '';
    try { await backend.sendMessage(id, body); input.value = ''; drafts[id] = ''; }
    catch (e) { err.textContent = (e as Error).message; }
    sendBtn.disabled = false;
    input.focus();
  };
  sendBtn.onclick = () => { void doSend(); };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void doSend(); } };

  const head = el('div', { class: 'phead', style: 'margin-bottom:6px' });
  const tools = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' });
  const foot = el('div', {});
  let footMode = '', toolsKey = '', firstPaint = true;

  const paint = () => {
    const t = state.threads.find((x) => x.id === id);
    if (!t) { closeModal(); return; }
    const l = listingOf(t), msgs = state.messages[id] ?? [], blocked = state.blocked.has(otherId), mineSell = t.sellerId === me;
    state.viewingThread = id;

    head.textContent = '';
    head.append(avatar(o || { name: '?' }, 44), el('div', { style: 'min-width:0' },
      el('h2', { style: 'margin:0;padding-right:34px;cursor:pointer', onclick: () => { state.viewingThread = null; openProfile(otherId); } }, o?.name || 'Someone'),
      l ? el('button', { class: 'linkbtn', style: 'text-align:left', onclick: () => { state.viewingThread = null; openDetail(l.id); } }, l.brand + ' ' + l.model + ' · ' + l.storage + ' · ' + money(l.price) + (l.status === 'sold' ? ' (sold)' : ''))
        : el('small', { style: 'color:var(--mut)' }, 'This listing is no longer up'),
      el('div', { style: 'color:var(--mut);font-size:12.5px' }, mineSell ? 'Asking about your phone' : 'You’re the buyer')));

    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.textContent = '';
    let day = '';
    for (const m of msgs) {
      const d = dayLabel(m.ts);
      if (d !== day) { day = d; list.append(el('div', { class: 'day' }, d)); }
      list.append(bubble(m));
    }
    if (!msgs.length) list.append(el('div', { class: 'day' }, mineSell ? 'No messages yet.' : 'Say hello – ask if it’s still available, the battery health, or where to meet.'));
    if (firstPaint || nearBottom) list.scrollTop = list.scrollHeight;

    // the composer is only rebuilt when it changes mode, so typing and focus survive live updates
    const mode = blocked ? 'blocked' : 'open';
    if (mode !== footMode) {
      footMode = mode;
      foot.textContent = '';
      if (blocked) foot.append(el('div', { class: 'note' }, 'You blocked this person, so you won’t get their messages and they can’t see your listings. ', el('button', { class: 'linkbtn', onclick: () => { void backend.setBlocked(otherId, false).catch(() => toast('Could not unblock.')); } }, 'Unblock')));
      else foot.append(el('div', { class: 'composer' }, input, sendBtn), err);
    }

    const key = [blocked, !!l, canReview(t.sellerId), mineSell].join();
    if (key !== toolsKey) {
      toolsKey = key;
      tools.textContent = '';
      if (!mineSell && canReview(t.sellerId)) tools.append(el('button', { class: 'btn sec sm', onclick: () => { state.viewingThread = null; openProfile(t.sellerId); } }, icon('star', 15), 'Review this seller'));
      if (!mineSell && l) tools.append(el('button', { class: 'btn ghost sm', onclick: () => { state.viewingThread = null; openReport(l); } }, icon('flag', 15), 'Report listing'));
      if (!blocked) tools.append(confirmBtn('Block ' + (o?.name || 'this person'), 'ghost', async () => { try { await backend.setBlocked(otherId, true); toast('Blocked.'); } catch { toast('Could not block.'); } }));
    }

    if (firstPaint) firstPaint = false;
    if (msgs.some((m) => m.senderId !== me && !m.read)) void backend.markRead(id).catch(() => {});
  };

  show([
    head,
    el('div', { class: 'note blue', style: 'margin:6px 0 8px' }, 'Keep it safe: meet in a busy public place, check the phone before you pay, and never send money in advance. Nobody here will ask you for a code.'),
    list, foot, tools,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => { state.viewingThread = null; openInbox(); } }, icon('back', 16), 'All messages'), el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { live: paint });
  paint();
  void backend.loadMessages(id).then(paint).catch(() => {});
  input.focus({ preventScroll: true });
}

/** Start (or continue) a conversation about a listing. Needs an account and a profile; the caller guards that. */
export async function messageSeller(listingId: string) {
  try { openThread(await backend.openThread(listingId)); }
  catch (e) { toast((e as Error).message); }
}
