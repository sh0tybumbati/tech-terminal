// Messages between customers and the store. A customer has one conversation per phone with "Tech Terminal";
// every admin sees all of them and answers as the store, so customers never learn which admin replied.
import { state, isMine } from '../state';
import type { Message, Thread } from '../types';
import { ago, el, hhmm, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { avatar, storeAvatar } from '../chrome';
import { openDetail } from './detail';
import { icon } from '../icons';

const drafts: Record<string, string> = {};

const listingOf = (t: Thread) => state.listings.find((l) => l.id === t.listingId);
const title = (t: Thread) => { const l = listingOf(t); return l ? l.brand + ' ' + l.model : 'A phone that is no longer listed'; };
const customerName = (t: Thread) => state.profiles[t.customerId]?.name || 'A customer';

export function openInbox(silent?: boolean) {
  state.viewingThread = null;
  const staff = state.isAdmin;
  const threads = state.threads.filter((t) => t.last); // a conversation nobody has written in yet is not shown
  const rows = threads.map((t) => {
    const who = staff ? customerName(t) : 'Tech Terminal';
    return el('div', { class: 'prow chatrow' + (t.unread ? ' unread' : ''), role: 'button', tabindex: '0', onclick: () => openThread(t.id) },
      staff ? avatar(state.profiles[t.customerId] || { name: '?' }, 38) : storeAvatar(38),
      el('div', { class: 'm' },
        el('b', {}, who),
        el('small', {}, title(t)),
        el('small', { class: 'snip' }, (staff ? (t.lastFromStore ? 'Store: ' : '') : (t.lastFromStore ? '' : 'You: ')) + t.last)),
      el('div', { class: 'a', style: 'flex-direction:column;align-items:flex-end;gap:4px' }, el('small', { style: 'color:var(--mut)' }, ago(t.lastAt)), t.unread ? el('span', { class: 'dot' }, String(t.unread)) : null));
  });
  show([
    el('h2', {}, staff ? 'Customer messages' : 'Messages'),
    el('p', { class: 'sub' }, staff
      ? 'Every customer conversation. Anyone on the team can answer; customers see the store, not who replied.'
      : 'Your conversations with the store. Open a phone and tap “Reserve this phone” to ask about it.'),
    rows.length ? rows : el('div', { style: 'color:var(--mut);padding:18px 0' }, 'No conversations yet.'),
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { live: () => openInbox(true), silent });
}

function bubble(m: Message) {
  return el('div', { class: 'bub' + (isMine(m) ? ' me' : '') }, m.body, el('small', {}, hhmm(new Date(m.ts))));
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
  const staff = state.isAdmin;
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
  let composerMounted = false, firstPaint = true;
  const foot = el('div', {});

  const paint = () => {
    const t = state.threads.find((x) => x.id === id);
    if (!t) { closeModal(); return; }
    const l = listingOf(t), msgs = state.messages[id] ?? [];
    state.viewingThread = id;

    const prof = state.profiles[t.customerId];
    head.textContent = '';
    head.append(staff ? avatar(prof || { name: '?' }, 44) : storeAvatar(44), el('div', { style: 'min-width:0' },
      el('h2', { style: 'margin:0;padding-right:34px' }, staff ? customerName(t) : 'Tech Terminal'),
      l ? el('button', { class: 'linkbtn', style: 'text-align:left', onclick: () => { state.viewingThread = null; openDetail(l.id); } }, l.brand + ' ' + l.model + ' · ' + l.storage + ' · ' + money(l.price) + (l.status === 'sold' ? ' (sold)' : ''))
        : el('small', { style: 'color:var(--mut)' }, 'This phone is no longer listed'),
      staff && prof?.contact ? el('div', { style: 'color:var(--mut);font-size:12.5px' }, 'Contact: ' + prof.contact) : null));

    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.textContent = '';
    let day = '';
    for (const m of msgs) {
      const d = dayLabel(m.ts);
      if (d !== day) { day = d; list.append(el('div', { class: 'day' }, d)); }
      list.append(bubble(m));
    }
    if (!msgs.length) list.append(el('div', { class: 'day' }, staff ? 'No messages yet.' : 'Ask if it’s still available, the battery health, or when you can come by.'));
    if (firstPaint || nearBottom) list.scrollTop = list.scrollHeight;

    // the composer is built once, so typing and focus survive live updates
    if (!composerMounted) { composerMounted = true; foot.append(el('div', { class: 'composer' }, input, sendBtn), err); }

    if (firstPaint) firstPaint = false;
    const theirs = msgs.some((m) => !isMine(m) && !m.read);
    if (theirs) void backend.markRead(id).catch(() => {});
  };

  show([
    head,
    staff ? null : el('div', { class: 'note blue', style: 'margin:6px 0 8px' }, 'The store replies here. We will never ask for a card number, an OTP or a code in chat.'),
    list, foot,
    el('div', { class: 'acts' },
      el('button', { class: 'btn ghost', onclick: () => { state.viewingThread = null; openInbox(); } }, icon('back', 16), 'All messages'),
      staff ? confirmBtn('Delete conversation', 'ghost', async () => { try { await backend.deleteThread(id); state.viewingThread = null; toast('Conversation deleted.'); openInbox(); } catch (e) { toast((e as Error).message); } }) : null,
      el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { live: paint });
  paint();
  void backend.loadMessages(id).then(paint).catch(() => {});
  input.focus({ preventScroll: true });
}

/** Start (or continue) a conversation with the store about a phone. Needs an account and a profile; the caller guards that. */
/** Open the chat with the store about a phone; `prefill` is only used when the conversation has no draft and no messages yet. */
export async function messageStore(listingId: string, prefill?: string) {
  try {
    const id = await backend.openThread(listingId);
    if (prefill && !drafts[id] && !state.threads.find((t) => t.id === id)?.last) drafts[id] = prefill;
    openThread(id);
  }
  catch (e) { toast((e as Error).message); }
}
