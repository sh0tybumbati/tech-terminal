// Email alerts: which new phones match a person's saved searches, which saved phones dropped in price, and the email itself.
// Pure functions (no network, no clock): the Edge Function feeds them data, and the app's tests check them.
// `passes` is also what the app's own search box and filters use, so an alert matches exactly what the board shows.

export interface AlertFilters {
  brand?: string; min?: string; max?: string; conds?: string[]; batt?: string;
  unlocked?: boolean; tested?: boolean; photos?: boolean; storage?: string;
}
export interface MatchListing {
  brand: string; model: string; storage: string; year: number; color?: string; price: number; condition: string;
  battery: number | null; unlocked: boolean; tested: boolean; np?: number;
}
export interface AlertListing extends MatchListing { id: string; prevPrice?: number; createdAt: number; droppedAt?: number; status: string }
export interface AlertSearch { name: string; q: string; f: AlertFilters }

/** Does a listing match the search text and filters? */
export function passes(l: MatchListing, qq: string, f: AlertFilters) {
  const q = qq.toLowerCase();
  if (q && !(l.brand + ' ' + l.model + ' ' + l.storage + ' ' + l.year + ' ' + (l.color || '')).toLowerCase().includes(q)) return false;
  if (f.brand && l.brand !== f.brand) return false;
  if (f.min && l.price < +f.min) return false;
  if (f.max && l.price > +f.max) return false;
  if (f.conds?.length && !f.conds.includes(l.condition)) return false;
  if (f.batt && !((l.battery ?? 0) >= +f.batt)) return false;
  if (f.unlocked && !l.unlocked) return false;
  if (f.tested && !l.tested) return false;
  if (f.photos && !((l.np ?? 0) > 0)) return false;
  if (f.storage && l.storage !== f.storage) return false;
  return true;
}

export interface AlertPlan { matches: { search: string; listing: AlertListing }[]; drops: AlertListing[]; canSend: boolean }

/**
 * What to tell one person. `checkedAt` is the last moment everything was looked at: only phones added, and drops made,
 * after it are news. `canSend` is false inside the quiet period after the last email (the news then waits for the next one).
 */
export function planAlert(o: { now: number; checkedAt: number; sentAt?: number; minGapMs: number; searches: AlertSearch[]; favs: Set<string>; listings: AlertListing[] }): AlertPlan {
  const live = o.listings.filter((l) => l.status === 'active');
  const matches: AlertPlan['matches'] = [];
  const seen = new Set<string>();
  for (const l of live) {
    if (l.createdAt <= o.checkedAt || l.createdAt > o.now) continue;
    const s = o.searches.find((x) => passes(l, x.q ?? '', x.f ?? {}));
    if (s) { matches.push({ search: s.name, listing: l }); seen.add(l.id); }
  }
  const drops = live.filter((l) => o.favs.has(l.id) && !seen.has(l.id) && l.droppedAt && l.droppedAt > o.checkedAt && l.prevPrice && l.price < l.prevPrice)
    .sort((a, b) => (b.prevPrice! - b.price) - (a.prevPrice! - a.price));
  matches.sort((a, b) => b.listing.createdAt - a.listing.createdAt);
  return { matches, drops, canSend: !o.sentAt || o.now - o.sentAt >= o.minGapMs };
}

// ----- the email -----
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const peso = (n: number) => '₱' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const name = (l: AlertListing) => `${l.brand} ${l.model} ${l.storage}`.trim();
const MAX_SHOWN = 8;

export function alertSubject(p: AlertPlan): string {
  const m = p.matches.length, d = p.drops.length;
  if (m && d) return `${m} new phone${m === 1 ? '' : 's'} for you and ${d} price drop${d === 1 ? '' : 's'}`;
  if (m) return m === 1 ? `New at Tech Terminal: ${name(p.matches[0].listing)}` : `${m} new phones match your saved searches`;
  return d === 1 ? `Price drop: ${name(p.drops[0])} is now ${peso(p.drops[0].price)}` : `${d} of your saved phones dropped in price`;
}

export function alertText(p: AlertPlan, siteUrl: string): string {
  const link = (l: AlertListing) => `${siteUrl}#phone=${l.id}`;
  const lines: string[] = ['Hi! News from Tech Terminal.', ''];
  if (p.matches.length) {
    lines.push('New phones that match your saved searches:');
    for (const x of p.matches.slice(0, MAX_SHOWN)) lines.push(`- ${name(x.listing)}, ${peso(x.listing.price)} (${x.search})`, `  ${link(x.listing)}`);
    if (p.matches.length > MAX_SHOWN) lines.push(`  …and ${p.matches.length - MAX_SHOWN} more on the board.`);
    lines.push('');
  }
  if (p.drops.length) {
    lines.push('Phones you saved that dropped in price:');
    for (const l of p.drops.slice(0, MAX_SHOWN)) lines.push(`- ${name(l)}: ${peso(l.prevPrice!)} → ${peso(l.price)}`, `  ${link(l)}`);
    lines.push('');
  }
  lines.push(`Open the board: ${siteUrl}`, '', 'You get this because you turned on email alerts in your Tech Terminal account. To stop, open your account on the site and turn them off.');
  return lines.join('\n');
}

const NAVY = '#003152', AMBER = '#FF9505';
export function alertHtml(p: AlertPlan, siteUrl: string): string {
  const row = (l: AlertListing, sub: string, price: string) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #d3deea"><a href="${esc(siteUrl)}#phone=${esc(l.id)}" style="font:700 15px Arial,sans-serif;color:${NAVY};text-decoration:none">${esc(name(l))}</a>` +
    `<div style="font:12px Arial,sans-serif;color:#336699;margin-top:2px">${esc(sub)}</div></td><td align="right" style="padding:10px 0;border-bottom:1px solid #d3deea;font:700 15px Arial,sans-serif;color:${NAVY};white-space:nowrap">${price}</td></tr>`;
  const block = (title: string, rows: string[], more: number) =>
    `<div style="font:700 12px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#336699;margin:18px 0 4px">${title}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join('')}</table>` +
    (more > 0 ? `<div style="font:12px Arial,sans-serif;color:#336699;padding-top:8px">…and ${more} more on the board.</div>` : '');
  const parts: string[] = [];
  if (p.matches.length) parts.push(block('New phones that match your saved searches', p.matches.slice(0, MAX_SHOWN).map((x) => row(x.listing, 'Matches “' + x.search + '”', peso(x.listing.price))), p.matches.length - MAX_SHOWN));
  if (p.drops.length) parts.push(block('Saved phones that dropped in price', p.drops.slice(0, MAX_SHOWN).map((l) => row(l, 'Was ' + peso(l.prevPrice!), `<span style="color:#b25f00">${peso(l.price)}</span>`)), p.drops.length - MAX_SHOWN));
  return `<!doctype html><html><body style="margin:0;padding:0;background:#e9eff6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#e9eff6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:100%;background:#ffffff;border:2px solid ${NAVY};border-radius:14px"><tr><td style="padding:22px 24px">
<div style="font:800 13px Arial,sans-serif;letter-spacing:1.5px;color:${NAVY}">TECH TERMINAL</div>
<div style="height:3px;width:48px;background:${AMBER};margin:8px 0 6px"></div>
<div style="font:15px Arial,sans-serif;color:#2b3350">News from the board.</div>
${parts.join('')}
<div style="margin-top:22px"><a href="${esc(siteUrl)}" style="display:inline-block;background:${AMBER};color:#000;font:700 14px Arial,sans-serif;text-decoration:none;padding:11px 18px;border-radius:10px;border:2px solid ${NAVY}">Open the board</a></div>
<div style="font:11.5px Arial,sans-serif;color:#6b7a90;margin-top:22px;line-height:1.5">You get this because you turned on email alerts in your Tech Terminal account. To stop, open your account on the site and turn them off. We send at most one email a day.</div>
</td></tr></table></td></tr></table></body></html>`;
}
