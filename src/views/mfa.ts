// Two-step sign-in with an authenticator app (a free app such as Google Authenticator, Microsoft Authenticator or Aegis).
import { state } from '../state';
import { el, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { signOut } from '../session';

const codeInput = () => el('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '6-digit code', 'aria-label': 'Code from your authenticator app', style: 'letter-spacing:.2em;font-size:18px;text-align:center' }) as HTMLInputElement;

/** The second step of signing in: asked when the account has an authenticator and this session has not used it. */
export function openSecondStep() {
  const code = codeInput(), err = el('div', { class: 'err' });
  const go = el('button', { class: 'btn', onclick: async () => {
    if (code.value.replace(/\D/g, '').length !== 6) { err.textContent = 'Enter the 6 digits from your app.'; return; }
    go.disabled = true; err.textContent = '';
    try { await backend.mfaVerify(code.value); closeModal(); toast('Signed in.'); }
    catch (e) { err.textContent = (e as Error).message; go.disabled = false; code.select(); }
  } }, 'Continue');
  code.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
  show([
    el('h2', { style: 'padding-right:34px' }, 'Two-step sign-in'),
    el('p', { class: 'sub' }, 'Open your authenticator app and type the 6-digit code for Tech Terminal. Until you do, this account has customer rights only.'),
    code, err,
    el('div', { class: 'acts', style: 'justify-content:space-between' },
      el('button', { class: 'linkbtn', onclick: async () => { closeModal(); await signOut(); toast('Signed out.'); } }, 'Sign out'),
      go),
    el('div', { style: 'margin-top:14px;text-align:center' }, el('button', { class: 'linkbtn', onclick: () => openRecover() }, 'Lost your phone? Use a recovery code')),
  ]);
  setTimeout(() => code.focus(), 50);
}

/** Turn two-step sign-in on: scan the code, then prove it works with the first 6 digits. */
export async function openMfaSetup(back: () => void) {
  show([el('h2', { style: 'padding-right:34px' }, 'Turn on two-step sign-in'), el('p', { class: 'sub' }, 'Getting your code…')]);
  let e;
  try { e = await backend.mfaEnroll(); } catch (x) { toast((x as Error).message); back(); return; }
  const code = codeInput(), err = el('div', { class: 'err' });
  const qr = el('img', { src: e.qr, alt: 'QR code to scan with your authenticator app', width: 180, height: 180, style: 'display:block;margin:8px auto;background:#fff;padding:6px;border:2px solid var(--navy);border-radius:10px' });
  const go = el('button', { class: 'btn', onclick: async () => {
    if (code.value.replace(/\D/g, '').length !== 6) { err.textContent = 'Enter the 6 digits from your app.'; return; }
    go.disabled = true; err.textContent = '';
    try {
      await backend.mfaActivate(e.factorId, code.value); toast('Two-step sign-in is on.');
      let codes: string[] = [];
      try { codes = await backend.mfaRecoveryCodes(); } catch (x2) { toast((x2 as Error).message); }
      if (codes.length) showRecoveryCodes(codes, back); else back();
    }
    catch (x) { err.textContent = (x as Error).message; go.disabled = false; code.select(); }
  } }, 'Turn on');
  code.onkeydown = (ev) => { if (ev.key === 'Enter') go.click(); };
  show([
    el('h2', { style: 'padding-right:34px' }, 'Turn on two-step sign-in'),
    el('ol', { class: 'sub', style: 'padding-left:20px' },
      el('li', {}, 'Open an authenticator app on your phone.'), el('li', {}, 'Scan this code, or type the key by hand.'), el('li', {}, 'Type the 6-digit code the app shows.')),
    qr,
    el('div', { class: 'hint', style: 'text-align:center;word-break:break-all' }, 'Key: ', el('code', {}, e.secret)),
    code, err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: back }, 'Cancel'), go),
  ]);
}

/** A block for the account dialog (live store only): shows whether two-step sign-in is on, and lets you change it. */
export function mfaSection(back: () => void): HTMLElement {
  const box = el('div', { style: 'margin-top:18px;padding-top:14px;border-top:1px solid var(--line)' });
  void backend.mfaStatus().then((s) => {
    if (!s.supported) { box.remove(); return; }
    box.append(el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Two-step sign-in'),
      el('p', { class: 'sub' }, s.enabled
        ? 'On. Signing in needs a code from your authenticator app, so a stolen password is not enough.'
        : state.isAdmin ? 'Off. Turn it on: team accounts can change stock and see customer messages, so a stolen password would be costly.' : 'Off. Optional: sign-in will also ask for a code from an authenticator app.'),
      ...(s.enabled && !s.stepNeeded ? [recoveryLine(back)] : []),
      s.enabled
        ? confirmBtn('Turn off', 'ghost', async () => { try { await backend.mfaDisable(); toast('Two-step sign-in is off.'); back(); } catch (e) { toast((e as Error).message); } })
        : el('button', { class: 'btn sec sm', onclick: () => { void openMfaSetup(back); } }, 'Turn on'));
  }).catch(() => box.remove());
  return box;
}

/** The one-time recovery codes: shown once, so the person is asked to save them before going on. */
export function showRecoveryCodes(codes: string[], back: () => void) {
  const saved = el('input', { type: 'checkbox' });
  const done = el('button', { class: 'btn', onclick: back }, 'Done');
  done.disabled = true;
  saved.addEventListener('change', () => { done.disabled = !saved.checked; });
  show([
    el('h2', { style: 'padding-right:34px' }, 'Save your recovery codes'),
    el('p', { class: 'sub' }, 'If you lose your phone, one of these codes and your password turn two-step sign-in off so you can set it up again. Each code works once. They are shown only now: keep them somewhere safe, such as a password manager, and not on the same phone.'),
    el('div', { class: 'rcodes', role: 'list', 'aria-label': 'Recovery codes' }, codes.map((c) => el('code', { role: 'listitem' }, c))),
    el('div', { class: 'acts', style: 'justify-content:flex-start' },
      el('button', { class: 'btn sec sm', onclick: async () => { try { await navigator.clipboard.writeText(codes.join('\n')); toast('Codes copied.'); } catch { toast('Could not copy. Write them down instead.'); } } }, 'Copy the codes')),
    el('label', { class: 'chk', style: 'margin-top:12px' }, saved, el('span', {}, 'I saved these codes')),
    el('div', { class: 'acts' }, done),
  ]);
}

/** Lost the phone: a recovery code and the password (this session) turn two-step sign-in off for the account. */
export function openRecover() {
  const code = el('input', { autocomplete: 'off', autocapitalize: 'characters', maxlength: 14, placeholder: 'XXXXX-XXXXX', 'aria-label': 'Recovery code', style: 'letter-spacing:2px;font-size:18px;text-align:center' });
  const err = el('div', { class: 'err' });
  const go = el('button', { class: 'btn', onclick: async () => {
    if (code.value.replace(/[^A-Za-z0-9]/g, '').length !== 10) { err.textContent = 'A recovery code has 10 letters and numbers.'; return; }
    go.disabled = true; err.textContent = '';
    try {
      if (await backend.mfaRecover(code.value)) { closeModal(); toast('Two-step sign-in is off. Turn it on again in your account with your new phone.'); return; }
      err.textContent = 'That code did not work. Check it, or ask an owner to reset it for you.';
    } catch (e) { err.textContent = (e as Error).message; }
    go.disabled = false; code.select();
  } }, 'Use this code');
  code.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
  show([
    el('h2', { style: 'padding-right:34px' }, 'Use a recovery code'),
    el('p', { class: 'sub' }, 'Type one of the codes you saved when you turned on two-step sign-in. It works once, and it turns two-step sign-in off for this account. Another owner can also reset it from Manage store → Team.'),
    code, err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => openSecondStep() }, 'Back'), go),
  ]);
  setTimeout(() => code.focus(), 50);
}

/** "Recovery codes: 8 left" with a button for new ones. Making new codes cancels the old ones. */
function recoveryLine(back: () => void): HTMLElement {
  const line = el('div', { class: 'recline' });
  const make = (label: string, cls: string) => confirmBtn(label, cls, async () => {
    try { showRecoveryCodes(await backend.mfaRecoveryCodes(), back); } catch (e) { toast((e as Error).message); }
  });
  void backend.mfaRecoveryLeft().then((n) => {
    line.append(el('p', { class: 'sub', style: n === 0 ? 'color:var(--bad,#b3261e)' : '' }, n === 0 ? 'You have no recovery codes. If you lose your phone you could not get back in on your own.' : `Recovery codes: ${n} left. They get you back in if you lose your phone.`),
      make(n === 0 ? 'Make recovery codes' : 'Make new codes (the old ones stop working)', n === 0 ? 'sec' : 'ghost'));
  }).catch(() => line.remove());
  return line;
}
