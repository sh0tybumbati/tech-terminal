// The email alerts switch in the account dialog: new phones that match a saved search, and price drops on saved phones.
import { backend } from '../backend';
import { el, toast } from '../util';

export function alertsSection(): HTMLElement {
  const box = el('div', { style: 'margin-top:18px;padding-top:14px;border-top:1px solid var(--line)' });
  void backend.alertsStatus().then((s) => {
    if (!s.supported) { box.remove(); return; }
    const on = el('input', { type: 'checkbox' });
    on.checked = s.on;
    on.addEventListener('change', async () => {
      on.disabled = true;
      try { await backend.setAlerts(on.checked); toast(on.checked ? 'Email alerts are on.' : 'Email alerts are off.'); }
      catch (e) { on.checked = !on.checked; toast((e as Error).message); }
      on.disabled = false;
    });
    box.append(el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Email alerts'),
      el('p', { class: 'sub' }, 'Get an email when a new phone matches one of your saved searches, or when a phone you saved drops in price. We send at most one email a day, and only about things that are new after you turn this on.'),
      el('label', { class: 'chk' }, on, el('span', {}, 'Email me about new matches and price drops')));
  }).catch(() => box.remove());
  return box;
}
