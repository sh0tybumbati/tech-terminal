import { COLORS } from '../catalog';
import { openMyPasses } from './pass';
import { openInbox } from './chat';
import { state, myProfile, unreadTotal } from '../state';
import { el, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { avatar } from '../chrome';
import { signOut } from '../session';
import { mfaSection, openSecondStep } from './mfa';
import { alertsSection } from './alerts';

/** Your account: who the store sees when you message them, sign out, and erase your data. */
export function openAccount() {
  const p = myProfile();
  if (!p) { openProfileForm(true); return; }
  const live = state.mode === 'live';
  show([
    el('div', { class: 'phead' }, avatar(p, 56), el('div', {},
      el('h2', { style: 'margin:0' }, p.name),
      el('div', { style: 'color:var(--mut);font-size:13px;margin-top:2px' }, state.isAdmin ? 'Store admin' : 'Customer'),
      p.contact ? el('div', { style: 'color:var(--mut);font-size:13px' }, 'Contact: ' + p.contact) : null)),
    el('p', { class: 'sub' }, state.isAdmin
      ? 'You can manage stock and answer customers. Customers only ever see “Tech Terminal”, never your name.'
      : 'The store sees this name (and contact, if you add one) when you message them about a phone.'),
    el('div', { class: 'acts' },
      live ? el('button', { class: 'btn ghost', onclick: async () => { closeModal(); await signOut(); toast('Signed out.'); } }, 'Sign out') : null,
      el('button', { class: 'btn ghost', onclick: () => openInbox() }, state.isAdmin ? 'Customer messages' : 'My conversations', unreadTotal() ? el('span', { class: 'dot', style: 'margin-left:8px' }, String(unreadTotal())) : null),
      state.isAdmin ? null : el('button', { class: 'btn ghost', onclick: () => { void openMyPasses(); } }, 'My warranty passes'),
      el('button', { class: 'btn ghost', onclick: () => openProfileForm(false) }, 'Edit details'),
      el('button', { class: 'btn', onclick: closeModal }, 'Close')),
    state.mfaPending ? el('div', { class: 'note', style: 'margin-top:14px' }, 'This account uses two-step sign-in and still needs its code. ', el('button', { class: 'btn sm', onclick: openSecondStep }, 'Enter the code')) : null,
    live && !state.isAdmin ? alertsSection() : null,
    live ? mfaSection(openAccount) : null,
    el('div', { style: 'margin-top:22px;padding-top:14px;border-top:1px solid var(--line)' }, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Privacy'),
      el('p', { class: 'sub' }, 'Deletes your profile, your conversations with the store, your saved phones and searches, and your warranty passes (save or print them first if you need them). This can’t be undone.'),
      confirmBtn('Delete my profile & data', 'danger', async () => { await backend.deleteMine(); closeModal(); toast('Your data was deleted.'); })),
  ]);
}

/** First-time setup (or editing): a name the store can call you, and optionally how to reach you. */
export function openProfileForm(first: boolean, next?: () => void) {
  const old = myProfile();
  const agree = el('input', { type: 'checkbox' });
  const agreeBlock = el('label', { class: 'chk', style: 'margin-top:12px' }, agree, el('span', {}, 'I agree to the Terms of use and Privacy notice (full text in the page footer).'));
  let color = old?.color || COLORS[Math.floor(Math.random() * COLORS.length)];
  const f = {
    name: el('input', { maxlength: 30, placeholder: 'What should the store call you?', value: old ? old.name : '', autocomplete: 'nickname' }),
    contact: el('input', { maxlength: 80, placeholder: 'Phone / Viber / Messenger (optional)', value: old ? old.contact || '' : '' }),
  };
  const err = el('div', { class: 'err' }), sw = el('div', { class: 'swatches' });
  const paintSw = () => { sw.textContent = ''; COLORS.forEach((c) => sw.append(el('button', { class: 'sw' + (c === color ? ' on' : ''), style: 'background:' + c, 'aria-label': 'Avatar colour', onclick: () => { color = c; paintSw(); } }))); };
  paintSw();
  const save = el('button', {
    class: 'btn',
    onclick: async () => {
      const name = f.name.value.trim();
      if (name.length < 2) { err.textContent = 'Enter a name (2–30 characters).'; return; }
      if (first && !agree.checked) { err.textContent = 'Please accept the Terms and Privacy notice to continue.'; return; }
      save.disabled = true;
      try {
        await backend.saveProfile({ name, contact: f.contact.value.trim(), color, joined: old?.joined || Date.now() });
        closeModal();
        toast(first ? 'Welcome, ' + name + '!' : 'Saved');
        if (next) setTimeout(next, 200);
      } catch { save.disabled = false; err.textContent = 'Could not save – please try again.'; }
    },
  }, first ? 'Create profile' : 'Save');
  show([el('h2', {}, first ? 'Create your profile' : 'Edit your details'),
    first ? el('div', { class: 'note blue', style: 'margin:8px 0 0' }, state.mode === 'live' ? 'The store sees this when you message them.' : 'This is a demo, so there are no passwords or accounts: your profile and chats stay in this browser only.') : null,
    el('label', {}, 'Your name'), f.name,
    el('label', {}, 'How can the store reach you?'), f.contact,
    el('label', {}, 'Avatar colour'), sw,
    first ? agreeBlock : null, err, el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: closeModal }, first ? 'Maybe later' : 'Cancel'), save),
  ]);
}
