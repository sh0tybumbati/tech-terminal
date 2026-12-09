// The warranty boarding pass as an email: table layout and inline styles only, because mail apps ignore most CSS.
// The barcode is a row of narrow table cells (mail apps do not show SVG). Pure functions: unit tested from the app's tests.
import { code39Widths } from './code39.ts';
import { brandCode, passDate, termWords } from './passFormat.ts';

export interface PassEmailData {
  code: string; name: string; brand: string; model: string; storage?: string; color?: string; imei?: string;
  soldAt: number; expiresAt: number; days: number; label: string; siteUrl: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NAVY = '#0d1635', AMBER = '#e8a83a', INK = '#f5f1e6', DIM = '#8f9bd0';

function barcodeRow(code: string) {
  const cells = code39Widths(code, 3).map((w, i) => `<td width="${w}" height="38" style="width:${w}px;height:38px;line-height:38px;font-size:0;background:${i % 2 === 0 ? INK : NAVY}">&nbsp;</td>`).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>${cells}</tr></table>`;
}
const field = (label: string, value: string) =>
  `<td valign="top" style="padding:0 18px 14px 0"><div style="font:600 10px Arial,sans-serif;letter-spacing:1.2px;color:${DIM};text-transform:uppercase">${esc(label)}</div><div style="font:700 15px 'Courier New',monospace;letter-spacing:.6px;color:${INK};padding-top:2px">${esc(value)}</div></td>`;

export const passEmailSubject = (d: PassEmailData) => `Your Tech Terminal warranty pass: ${d.brand} ${d.model} (${d.code})`;

export function passEmailHtml(d: PassEmailData): string {
  const phone = (d.brand + ' ' + d.model + (d.storage ? ' ' + d.storage : '')).toUpperCase();
  const seat = d.imei ? 'IMEI ···' + d.imei.slice(-4) : d.color ? d.color.toUpperCase() : '—';
  return `<!doctype html><html><body style="margin:0;padding:0;background:#e9ecf5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#e9ecf5"><tr><td align="center" style="padding:24px 12px">
<div style="font:14px Arial,sans-serif;color:#2b3350;max-width:560px;margin:0 auto 14px;text-align:left">Hi ${esc(d.name)}, thanks for buying from Tech Terminal. Here is your warranty pass. Keep this email, and show it (or the pass number) if you ever need us to look at the phone.</div>
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:100%;background:${NAVY};border-radius:16px;border-collapse:separate">
<tr><td style="padding:20px 22px 6px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="font:700 14px Arial,sans-serif;letter-spacing:1.6px;color:${INK}">TECH <span style="color:${AMBER}">TERMINAL</span><div style="font:11.5px Arial,sans-serif;letter-spacing:.6px;color:#aab6e6;padding-top:2px">Warranty boarding pass</div></td>
    <td align="right"><span style="display:inline-block;background:${AMBER};color:#2a1d00;font:700 11px Arial,sans-serif;letter-spacing:1.4px;padding:5px 10px;border-radius:99px">WARRANTY</span></td>
  </tr></table>
</td></tr>
<tr><td style="padding:12px 22px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${field('Passenger', d.name.toUpperCase())}${field('Pass no.', d.code)}</tr></table></td></tr>
<tr><td style="padding:0 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #2a3566;border-bottom:1px solid #2a3566"><tr>
  <td style="padding:12px 0"><div style="font:400 34px 'Courier New',monospace;letter-spacing:3px;color:#fff;line-height:1">TT</div><div style="font:11px 'Courier New',monospace;letter-spacing:.8px;color:#aab6e6;padding-top:5px">TECH TERMINAL</div></td>
  <td align="center" style="color:${AMBER};font:22px Arial,sans-serif">&rarr;</td>
  <td align="right" style="padding:12px 0"><div style="font:400 34px 'Courier New',monospace;letter-spacing:3px;color:#fff;line-height:1">${esc(brandCode(d.brand))}</div><div style="font:11px 'Courier New',monospace;letter-spacing:.8px;color:#aab6e6;padding-top:5px">${esc(d.brand.toUpperCase())}</div></td>
</tr></table></td></tr>
<tr><td style="padding:14px 22px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${field('Phone', phone)}</tr></table></td></tr>
<tr><td style="padding:0 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${field('Boarded', passDate(d.soldAt))}${field('Gate', termWords(d.days))}${field('Seat', seat)}${field('Valid until', passDate(d.expiresAt))}</tr></table></td></tr>
<tr><td style="padding:2px 22px 20px">${barcodeRow(d.code)}<div style="font:11px Arial,sans-serif;color:#aab6e6;padding-top:8px">${esc(d.label)}. Pass number ${esc(d.code)}.</div></td></tr>
</table>
<div style="font:12px Arial,sans-serif;color:#6b7391;max-width:560px;margin:14px auto 0;text-align:left">You can also see and print this pass any time: sign in at <a href="${esc(d.siteUrl)}" style="color:#3156c9">${esc(d.siteUrl)}</a> and open your account → My warranty passes.</div>
</td></tr></table></body></html>`;
}

export function passEmailText(d: PassEmailData): string {
  return [
    `Hi ${d.name}, thanks for buying from Tech Terminal. This is your warranty pass.`, '',
    `Pass number: ${d.code}`, `Phone: ${d.brand} ${d.model}${d.storage ? ' ' + d.storage : ''}`, d.imei ? `IMEI: ${d.imei}` : '',
    `Boarded (bought): ${passDate(d.soldAt)}`, `Warranty: ${d.label} (${termWords(d.days).toLowerCase()})`, `Valid until: ${passDate(d.expiresAt)}`, '',
    `See and print it any time: sign in at ${d.siteUrl} and open your account → My warranty passes.`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}
