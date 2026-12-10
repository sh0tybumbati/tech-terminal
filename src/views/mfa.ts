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
    try { await backend.mfaActivate(e.factorId, code.value); toast('Two-step sign-in is on.'); back(); }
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
      s.enabled
        ? confirmBtn('Turn off', 'ghost', async () => { try { await backend.mfaDisable(); toast('Two-step sign-in is off.'); back(); } catch (e) { toast((e as Error).message); } })
        : el('button', { class: 'btn sec sm', onclick: () => { void openMfaSetup(back); } }, 'Turn on'));
  }).catch(() => box.remove());
  return box;
}
