// Quick replies for the team's chat composer. Pure helpers (the saved list lives in the chat view).
export const DEFAULT_QUICK: [string, string][] = [
  ['Still available', 'Hi {name}! Yes, the {phone} is still available. Would you like to come by and see it?'],
  ['Hold it', 'I can hold the {phone} for you for 24 hours. When can you come by?'],
  ['Battery', 'Battery health on the {phone} is {battery}. Everything else was tested and works.'],
  ['Price', 'The {phone} is {price}. Tell me if you would like to reserve it.'],
  ['Sold', 'Sorry {name}, the {phone} has just been sold. I will message you if a similar one comes in.'],
  ['Thanks', 'Thank you {name}! Let us know if you need anything else.'],
];
export const fillQuick = (text: string, v: { name: string; phone: string; price: string; battery: string }) =>
  text.replace(/\{(name|phone|price|battery)\}/g, (_, k: keyof typeof v) => v[k]);
/** "Label | text" per line → quick replies (blank or label-less lines are dropped). */
export const parseQuick = (src: string): [string, string][] => src.split('\n').map((ln) => { const i = ln.indexOf('|'); return i < 0 ? null : ([ln.slice(0, i).trim().slice(0, 24), ln.slice(i + 1).trim().slice(0, 500)] as [string, string]); }).filter((x): x is [string, string] => !!x && !!x[0] && !!x[1]).slice(0, 12);
