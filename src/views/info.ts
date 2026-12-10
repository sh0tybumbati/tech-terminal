import { CHECKS, explodedPhone } from '../iso';
import { el, type Kid } from '../util';
import { closeModal, show } from '../modal';

const base = import.meta.env.BASE_URL;
const legalLinks = () => el('p', {},
  el('a', { href: base + 'privacy.html', target: '_blank', rel: 'noopener' }, 'Read the full privacy policy'), ' · ',
  el('a', { href: base + 'data-deletion.html', target: '_blank', rel: 'noopener' }, 'How to delete your data'));

export function openInfo(kind: string) {
  const P = (t: string) => el('p', {}, t), H = (t: string) => el('h3', {}, t), L = (...a: string[]) => el('ul', {}, a.map((x) => el('li', {}, x)));
  const pages: Record<string, [string, Kid[]]> = {
    checks: ['How we check a phone', [P('A phone carrying the “Tested” tag has been through every layer below before it goes on the board.'),
      (() => { const d = el('div', { class: 'explode' }); d.innerHTML = explodedPhone(); return d; })(),
      H('What each check covers'), L(...CHECKS.map((c) => c.part + ': ' + c.sub.toLowerCase() + '.')),
      P('The grade (A, B, C) describes how the phone looks. The battery figure on its page is the health reading from the phone itself. Anything we find that you should know about is written in the phone’s notes.')]],
    safety: ['Buying tips', [P('A few habits make buying a used phone safer, from any shop.'), H('Before you pay'), L('Ask the store about battery health, any repairs, what is in the box and how to pay. Message us from any phone on the board.', 'Check the IMEI (dial *#06#) and make sure it matches the box and Settings > About.', 'Make sure the phone is signed out of Apple ID / Google and has no activation lock.', 'Try the screen, cameras, speakers, charging and SIM slot.'), H('Paying'), L('Pay the store directly.', 'We will never ask you to send money to a personal account, share a one-time code or move the deal to another app.')]],
    terms: ['Terms of use', [el('div', { class: 'note' }, 'Starting-point terms for a small shop, not legal advice. Have a lawyer review them before you launch publicly.'), H('1. What Tech Terminal is'), P('A shop that sells used phones. The board shows the phones the store has in stock. Showing a phone on the board is not a binding offer: availability and price are confirmed by the store.'), H('2. Accounts'), P('You can browse without an account. You need an account to message the store and to save phones. You must be 18 or older to buy.'), H('3. Messages'), P('Use messages to ask about phones and arrange a purchase. Do not send abusive, unlawful or misleading messages; the store may delete conversations that break this rule.'), H('4. Buying'), P('Prices, payment, collection and any warranty or return terms are agreed with the store when you buy. Check the phone before you pay.'), H('5. Liability'), P('The board is provided as is. To the extent allowed by law, the operators are not liable for losses from using it.'), H('6. Changes'), P('These terms may change; continuing to use the site means you accept the updated terms.')]],
    privacy: ['Privacy notice', [el('div', { class: 'note' }, 'Starting-point notice, not legal advice. Review it against the Data Privacy Act and any other laws that apply to you before launch.'), H('What we store'), L('Your sign-in email (or your Google account email) – used only to sign you in.', 'Your profile: the name you choose, an avatar colour and, if you add one, a contact such as a phone number or Viber.', 'Your messages with the store.', 'Your warranty passes (name, email, phone, IMEI, dates), if you buy a phone from us.', 'Saved phones and saved searches, private to you.'), H('Who can see it'), L('The store’s team can see your name, contact and messages so they can answer you. Every admin can see every conversation; replies are shown to you as coming from “Tech Terminal”, not from an individual.', 'No other customer can see your profile, messages or saved items.', 'The stock itself (phones, prices and photos) is public.'), H('How it’s used'), P('Only to run the store. No ads, no selling of data, no tracking beyond what the hosting platform itself records.'), H('Your choices'), P('Edit your details any time. “Delete my profile & data” in your account removes your profile, conversations, saved phones and searches.'), H('Where it is kept'), P('Data is stored with our hosting provider, Supabase, in Singapore. Phones tagged “Sample” are placeholders, not real stock. “Delete my profile & data” erases your profile and everything attached to it; the sign-in account itself can be removed on request.'), legalLinks()]],
  };
  const page = pages[kind];
  if (!page) return;
  const [title, body] = page;
  show([el('div', { class: 'info' }, el('h2', {}, title), body, el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')))], { wide: kind === 'checks' });
}
