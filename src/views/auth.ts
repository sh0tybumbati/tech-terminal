// Sign in / create an account (live backend). Browsing never needs this; posting, saving and contacting do.
import { el, toast } from '../util';
import { closeModal, show, isModalOpen } from '../modal';
import {
  enabledProviders, oauthSignIn, passwordSignIn, passwordSignUp, sendEmailCode, sendPasswordReset, setNewPassword, setPending, verifyEmailCode,
  type Providers,
} from '../session';

type Tab = 'code' | 'password';

export function openSignIn(next?: () => void) {
  setPending(next);
  let tab: Tab = 'code';
  let sentTo: string | null = null; // set once a code has been emailed
  let note = '';
  let providers: Providers = { google: false, facebook: false };

  const err = el('div', { class: 'err' });
  const fail = (e: unknown) => { err.textContent = e instanceof Error ? e.message : 'Something went wrong. Please try again.'; };
  /** A button that disables itself and shows a busy label while its async action runs; failures land in `err`. */
  const actionBtn = (cls: string, text: string, busyLabel: string, fn: () => Promise<void>) => {
    const b = el('button', { class: cls }, text);
    b.onclick = async () => {
      err.textContent = '';
      b.disabled = true;
      b.textContent = busyLabel;
      try { await fn(); } catch (e) { fail(e); } finally { b.disabled = false; b.textContent = text; }
    };
    return b;
  };

  // The social buttons live in one container that is filled in when the provider lookup resolves. That must not
  // redraw the dialog, or it would wipe an email or password the person has already started typing.
  const social = el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin:12px 0 4px' });
  const socialWrap = el('div', { style: 'display:none' }, social, el('div', { class: 'hint', style: 'text-align:center;margin:8px 0 0;color:var(--mut)' }, 'or use your email'));
  const addProvider = (on: boolean, key: 'google' | 'facebook', label: string) => {
    if (!on) return;
    social.append(actionBtn('btn ghost', 'Continue with ' + label, 'Opening…', async () => { await oauthSignIn(key); }));
  };
  void enabledProviders().then((p) => {
    providers = p;
    social.textContent = '';
    addProvider(providers.google, 'google', 'Google');
    addProvider(providers.facebook, 'facebook', 'Facebook');
    socialWrap.style.display = social.childElementCount ? '' : 'none';
  });

  let first = true;
  function draw() {
    // late async redraws (provider list) must not resurrect a dialog the person already closed or replaced
    if (!first && (!isModalOpen() || !document.querySelector('#modal h2[data-signin]'))) return; // a closed dialog keeps its old content, so also check it is open
    first = false;
    const email = el('input', { type: 'email', placeholder: 'you@example.com', autocomplete: 'email', value: sentTo ?? '' });
    const tabs = el('div', { class: 'tabs' },
      el('button', { class: 'tab' + (tab === 'code' ? ' on' : ''), onclick: () => { tab = 'code'; note = ''; draw(); } }, 'Email code'),
      el('button', { class: 'tab' + (tab === 'password' ? ' on' : ''), onclick: () => { tab = 'password'; note = ''; draw(); } }, 'Password'));

    let body: HTMLElement;
    if (tab === 'code' && !sentTo) {
      const go = actionBtn('btn', 'Email me a code', 'Sending…', async () => {
        const v = email.value.trim();
        if (!v.includes('@')) throw new Error('Enter your email address.');
        await sendEmailCode(v);
        sentTo = v;
        note = '';
        draw();
      });
      body = el('div', {}, el('label', {}, 'Email'), email, el('p', { class: 'sub', style: 'margin:8px 0 0' }, 'No password needed – we’ll email you a one-time code. New here? This also creates your account.'), el('div', { class: 'acts' }, go));
    } else if (tab === 'code') {
      const code = el('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 10, placeholder: 'Code from the email', style: 'letter-spacing:3px;font-size:18px' });
      const go = actionBtn('btn', 'Verify and sign in', 'Checking…', async () => {
        if (code.value.trim().length < 6) throw new Error('Enter the code from the email.');
        await verifyEmailCode(sentTo!, code.value);
        closeModal();
        toast('Signed in.');
      });
      body = el('div', {}, el('p', { class: 'sub' }, 'We emailed a code to ', el('b', {}, sentTo!), '. It can take a minute; check spam too.'), el('label', {}, 'Code'), code,
        el('div', { class: 'acts', style: 'justify-content:space-between;align-items:center' },
          el('button', { class: 'linkbtn', onclick: () => { sentTo = null; err.textContent = ''; draw(); } }, 'Use a different email'), go));
    } else {
      const pw = el('input', { type: 'password', placeholder: 'At least 8 characters', autocomplete: 'current-password', minlength: 8 });
      const signIn = actionBtn('btn', 'Sign in', 'Signing in…', async () => {
        if (!email.value.includes('@') || !pw.value) throw new Error('Enter your email and password.');
        await passwordSignIn(email.value.trim(), pw.value);
        closeModal();
        toast('Signed in.');
      });
      const create = actionBtn('btn ghost', 'Create account', 'Creating…', async () => {
        if (!email.value.includes('@')) throw new Error('Enter your email address.');
        if (pw.value.length < 8) throw new Error('Choose a password with at least 8 characters.');
        const r = await passwordSignUp(email.value.trim(), pw.value);
        if (r.data.session) { closeModal(); toast('Account created.'); }
        else { note = 'Almost there – open the confirmation link we emailed you, then come back and sign in.'; draw(); }
      });
      const forgot = actionBtn('linkbtn', 'Forgot password?', 'Sending…', async () => {
        if (!email.value.includes('@')) throw new Error('Type your email above first.');
        await sendPasswordReset(email.value.trim());
        note = 'If that email has an account, a reset link is on its way.';
        draw();
      });
      body = el('div', {}, el('label', {}, 'Email'), email, el('label', {}, 'Password'), pw,
        el('div', { class: 'acts', style: 'justify-content:space-between;align-items:center' }, forgot, el('div', { style: 'display:flex;gap:8px' }, create, signIn)));
    }
    show([el('h2', { 'data-signin': '1' }, 'Sign in or create an account'), el('p', { class: 'sub' }, 'Browsing is open to everyone. You only need an account to message the store or save phones.'),
      socialWrap,
      tabs, note ? el('div', { class: 'note blue' }, note) : null, body, err], { silent: true });
  }
  draw();
}

/** Shown after someone follows a password-reset link. */
export function openNewPassword() {
  const pw = el('input', { type: 'password', placeholder: 'At least 8 characters', autocomplete: 'new-password', minlength: 8 });
  const err = el('div', { class: 'err' });
  const go = el('button', {
    class: 'btn',
    onclick: async () => {
      if (pw.value.length < 8) { err.textContent = 'Choose a password with at least 8 characters.'; return; }
      go.disabled = true;
      try { await setNewPassword(pw.value); closeModal(); toast('Password updated.'); }
      catch (e) { go.disabled = false; err.textContent = e instanceof Error ? e.message : 'Could not update the password.'; }
    },
  }, 'Save password');
  show([el('h2', {}, 'Choose a new password'), el('label', {}, 'New password'), pw, err, el('div', { class: 'acts' }, go)]);
}
