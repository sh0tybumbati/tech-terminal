// Taglish interface (Filipino mixed with the English words people already use for phones).
// It works on what is on the screen: text that exactly matches an entry below is replaced, and a watcher does the same for
// anything the page adds later. Phone names, notes, chat messages and the legal pages are never touched.
// The words are a first draft: the owner should read them and change whatever sounds wrong for their customers.
import { lsGet, lsSet } from './util';

export type Lang = 'en' | 'tl';
export const getLang = (): Lang => (lsGet<string>('pg-lang', 'en') === 'tl' ? 'tl' : 'en');
export function setLang(l: Lang) { lsSet('pg-lang', l); location.reload(); }

export const TL: Record<string, string> = {
  // header and page
  'Used phones, checked and sold in store': 'Segunda-manong phone, chine-check at ibinebenta sa tindahan',
  'Connecting…': 'Kumokonekta…',
  'Manage store': 'Ayusin ang tindahan', 'Add a phone': 'Magdagdag ng phone', 'Post a phone': 'Mag-post ng phone',
  'Messages': 'Mga mensahe', 'Saved phones': 'Mga naka-save na phone', 'Sign in': 'Mag-sign in', 'Sign up': 'Mag-sign up', 'Sign out': 'Mag-sign out',
  'Tech Terminal home': 'Tech Terminal home',
  'You are offline. The stock shown may be out of date, and messages will not send until you reconnect.': 'Offline ka. Maaaring luma na ang stock na nakikita, at hindi mapapadala ang mga mensahe hangga’t hindi ka nakakakonekta ulit.',
  'Platform': 'Platform', 'Live board': 'Live board', 'Next departures': 'Susunod na aalis',
  'The store’s newest phones, live on the board. Tap a row for photos and details.': 'Ang pinakabagong phone ng tindahan, live sa board. I-tap ang isang hilera para sa mga litrato at detalye.',
  'Tech Terminal is a used-phone store. Prices and availability are shown on the board and confirmed by the store; message us about any phone.': 'Ang Tech Terminal ay tindahan ng segunda-manong phone. Ang presyo at availability ay nasa board at kinukumpirma ng tindahan; mag-message sa amin tungkol sa kahit anong phone.',
  'Visit us': 'Bisitahin kami', 'How we check phones': 'Paano namin chine-check ang phone', 'Buying tips': 'Mga tip sa pagbili', 'Terms of use': 'Mga tuntunin', 'Privacy notice': 'Paunawa sa privacy',
  'Search phones, models, storage…': 'Maghanap ng phone, model, storage…', 'Search phones': 'Maghanap ng phone', 'Search and filter': 'Maghanap at mag-filter', 'Sort order': 'Pagkakasunod-sunod',
  // board and filters
  'Year': 'Taon', 'Model': 'Model', 'Size': 'Laki', 'Auto': 'Auto', 'Filters': 'Mga filter', 'Filtered': 'May filter', 'Clear all': 'Alisin lahat', 'Remove filter': 'Alisin ang filter',
  'Save this search': 'I-save ang paghahanap na ito', 'Hold this brand on the board': 'Panatilihin ang brand na ito sa board',
  'Each platform pages through all of one brand’s posts before handing off to the next. Tap a brand to hold it (up to two); hover the board to pause. Amber year = added today · green price = price drop · dim row = on hold.': 'Bawat platform ay dumadaan sa lahat ng post ng isang brand bago lumipat sa susunod. I-tap ang brand para panatilihin ito (hanggang dalawa); ilagay ang cursor sa board para i-pause. Amber na taon = idinagdag ngayon · berdeng presyo = bumaba ang presyo · malabong hilera = naka-hold.',
  'Showing matches from every brand – clear the search and filters or tap Auto to go back to cycling.': 'Ipinapakita ang tugma mula sa lahat ng brand – alisin ang paghahanap at mga filter o i-tap ang Auto para bumalik sa pag-ikot.',
  'Any brand': 'Kahit anong brand', 'Any': 'Kahit ano', 'Brand': 'Brand', 'Condition': 'Kondisyon', 'Storage': 'Storage', 'Only show': 'Ipakita lang', 'Fully tested': 'Ganap na na-test', 'Unlocked': 'Unlocked', 'With photos': 'May litrato',
  'Price (₱)': 'Presyo (₱)', 'Min': 'Min', 'Max': 'Max', 'Min battery health %': 'Min. battery health %',
  'Newest posted': 'Pinakabagong na-post', 'Oldest posted': 'Pinakamatagal na na-post', 'Price: low to high': 'Presyo: mura hanggang mahal', 'Price: high to low': 'Presyo: mahal hanggang mura',
  'Size: largest': 'Laki: pinakamalaki', 'Size: smallest': 'Laki: pinakamaliit', 'Year: newest model': 'Taon: pinakabagong model', 'Year: oldest model': 'Taon: pinakamatandang model', 'Model: A to Z': 'Model: A hanggang Z', 'Model: Z to A': 'Model: Z hanggang A',
  'Tested': 'Na-test', 'A – Like new': 'A – Parang bago', 'B – Light wear': 'B – Bahagyang gasgas', 'C – Heavy wear / cracked': 'C – Madaming gasgas / basag',
  'You already saved this search.': 'Na-save mo na ang paghahanap na ito.', 'You can keep up to 10 saved searches.': 'Hanggang 10 na naka-save na paghahanap lang.', 'Could not save that search.': 'Hindi ma-save ang paghahanap.',
  'Saved. You’ll get an alert here when a new match is posted while the page is open.': 'Na-save. May alert ka rito kapag may bagong tugma habang bukas ang page.',
  'No phones are on the board right now. New stock appears here the moment the store adds it, so check back soon, or sign in and message us about what you are after.': 'Walang phone sa board ngayon. Lalabas dito ang bagong stock sa sandaling idagdag ng tindahan, kaya bumalik ka agad, o mag-sign in at mag-message sa amin kung ano ang hinahanap mo.',
  'Browse freely. Create a free account to message the store, reserve a phone and save searches.': 'Mag-browse nang libre. Gumawa ng libreng account para mag-message sa tindahan, mag-reserve ng phone at mag-save ng paghahanap.',
  'New phones appear on the board the moment the store adds them.': 'Lalabas sa board ang mga bagong phone sa sandaling idagdag ng tindahan.',
  'Still connecting – try again in a moment.': 'Kumokonekta pa – subukan ulit sandali.', 'Could not save that.': 'Hindi ma-save iyon.', 'Not now': 'Mamaya na', 'Finish profile': 'Tapusin ang profile',
  // phone page
  'Reserve this phone': 'I-reserve ang phone na ito', 'Ask to be next in line': 'Magtanong kung puwedeng sumunod', 'Continue chat': 'Ituloy ang chat', 'Book a visit': 'Mag-book ng bisita',
  'Compare': 'Ikumpara', 'In compare (remove)': 'Nasa paghahambing (alisin)', 'Save': 'I-save', 'Saved': 'Naka-save', 'Share': 'I-share', 'Copy link': 'Kopyahin ang link', 'Link copied.': 'Nakopya ang link.',
  'Battery': 'Baterya', 'Colour': 'Kulay', 'Not given': 'Hindi nakasaad', 'Sold': 'Nabenta', 'Reserved': 'Naka-reserve', 'No warranty': 'Walang warranty', 'Tap to enlarge': 'I-tap para palakihin',
  'On hold for another customer': 'Naka-hold para sa ibang customer', 'Sold by the store': 'Ibinebenta ng tindahan', 'Tech Terminal': 'Tech Terminal',
  'This phone has been sold. Message the store and we will look out for another one.': 'Nabenta na ang phone na ito. Mag-message sa tindahan at hahanapan ka namin ng iba.',
  'Sold. Similar phones still for sale': 'Nabenta na. Katulad na phone na ibinebenta pa', 'View': 'Tingnan',
  'Before you buy – quick checklist': 'Bago ka bumili – mabilis na checklist',
  'Ask the store anything you want to know first: battery health, repairs, what is in the box, how to pay.': 'Magtanong muna sa tindahan ng kahit ano: battery health, naayos na, kung ano ang kasama sa kahon, kung paano magbayad.',
  'Check the IMEI (dial *#06#) matches the box and Settings, and that the phone is signed out of Apple ID / Google.': 'Tiyaking tugma ang IMEI (i-dial ang *#06#) sa kahon at sa Settings, at naka-sign out ang phone sa Apple ID / Google.',
  'Try the touch, both cameras, speakers, charging and the SIM slot before you pay.': 'Subukan ang touch, parehong camera, speaker, charging at SIM slot bago magbayad.',
  'Pay the store directly. We will never ask you to send money to a personal account or share a code.': 'Direktang magbayad sa tindahan. Hindi kami hihingi ng pera sa personal na account o ng code.',
  'No photos yet': 'Wala pang litrato', 'Added': 'Idinagdag', 'Sample phone – not real stock.': 'Sample na phone – hindi tunay na stock.', 'Sample stock is preloaded; anything you change stays in this browser only.': 'May naka-load nang sample na stock; ang anumang babaguhin mo ay mananatili lang sa browser na ito.',
  // compare
  'Compare phones': 'Ikumpara ang mga phone', 'Clear': 'Alisin', 'Clear the compare list': 'Alisin ang listahan ng paghahambing', 'Start again': 'Ulitin', 'Close': 'Isara',
  'Added. Pick one more phone.': 'Naidagdag. Pumili pa ng isang phone.', 'Removed from compare.': 'Inalis sa paghahambing.', 'Each phone is better on the same number of points.': 'Pareho ang dami ng puntos na mas maganda sa bawat phone.',
  '✓ marks the better value. Colour is a matter of taste, so it has no mark.': 'Ang ✓ ay nagmamarka ng mas magandang halaga. Panlasa ang kulay, kaya walang marka.',
  'Price': 'Presyo', 'Tested by the store': 'Na-test ng tindahan', 'Box': 'Kahon', 'Warranty': 'Warranty', 'Yes': 'Oo', 'No': 'Hindi', 'None': 'Wala',
  // visit and booking
  'Address': 'Address', 'Phone': 'Telepono', 'Opening hours (Philippine time)': 'Oras ng bukas (oras sa Pilipinas)', 'How you can pay': 'Paano ka puwedeng magbayad', 'Open in maps': 'Buksan sa mapa',
  'Closed': 'Sarado', 'Monday': 'Lunes', 'Tuesday': 'Martes', 'Wednesday': 'Miyerkules', 'Thursday': 'Huwebes', 'Friday': 'Biyernes', 'Saturday': 'Sabado', 'Sunday': 'Linggo',
  'To come and see a phone, open it on the board and tap “Book a visit”.': 'Para makita ang isang phone, buksan ito sa board at i-tap ang “Mag-book ng bisita”.',
  'The store has not added its address and hours yet. Message the store about any phone and ask.': 'Hindi pa naidaragdag ng tindahan ang address at oras nito. Mag-message sa tindahan tungkol sa kahit anong phone at magtanong.',
  'Day': 'Araw', 'Time': 'Oras', 'Note': 'Paalala', 'Anything to add? (optional)': 'May idadagdag? (opsyonal)', 'Send visit request': 'Ipadala ang hiling na bumisita', 'Pick a time.': 'Pumili ng oras.',
  'Visit request sent. The store will confirm in your messages.': 'Naipadala ang hiling. Kukumpirmahin ng tindahan sa iyong mga mensahe.',
  'No visit times are open in the next week. Message the store to arrange a time.': 'Walang bukas na oras ng bisita sa susunod na linggo. Mag-message sa tindahan para mag-ayos ng oras.', 'Message the store': 'Mag-message sa tindahan', 'Back': 'Bumalik',
  'The store has not set its opening hours yet, so it will tell you if the time does not suit.': 'Hindi pa naitatakda ng tindahan ang oras ng bukas, kaya sasabihan ka nito kung hindi bagay ang oras.',
  // chat
  'Your conversations with the store. Open a phone and tap “Reserve this phone” to ask about it.': 'Ang mga usapan mo sa tindahan. Buksan ang isang phone at i-tap ang “I-reserve ang phone na ito” para magtanong.',
  'No conversations yet.': 'Wala pang usapan.', 'No messages yet.': 'Wala pang mensahe.', 'Send': 'Ipadala', 'Today': 'Ngayon', 'Delete conversation': 'Burahin ang usapan', 'Conversation deleted.': 'Nabura ang usapan.',
  'Ask if it’s still available, the battery health, or when you can come by.': 'Itanong kung available pa, ang battery health, o kung kailan ka puwedeng pumunta.',
  'The store replies here. We will never ask for a card number, an OTP or a code in chat.': 'Dito sasagot ang tindahan. Hindi kami hihingi ng card number, OTP o code sa chat.',
  'That conversation is no longer available.': 'Wala na ang usapang iyon.', 'This phone is no longer listed': 'Wala na sa listahan ang phone na ito', 'Write a message…  (Enter to send, Shift+Enter for a new line)': 'Magsulat ng mensahe…  (Enter para ipadala, Shift+Enter para sa bagong linya)',
  'All messages': 'Lahat ng mensahe',
  // saved
  'Phones': 'Mga phone', 'Searches': 'Mga paghahanap', 'Nothing saved yet. Tap Save on a phone.': 'Wala pang naka-save. I-tap ang I-save sa isang phone.',
  'No saved searches. Search or filter the board, then tap “Save this search”. You’ll get an alert when the store adds a match while the page is open.': 'Walang naka-save na paghahanap. Maghanap o mag-filter sa board, saka i-tap ang “I-save ang paghahanap na ito”. May alert ka kapag may idinagdag na tugma ang tindahan habang bukas ang page.',
  // account and profile
  'Create profile': 'Gumawa ng profile', 'Edit details': 'Baguhin ang detalye', 'Edit your details': 'Baguhin ang iyong detalye', 'Cancel': 'Kanselahin', 'Maybe later': 'Mamaya na', 'Your name': 'Pangalan mo',
  'What should the store call you?': 'Ano ang itatawag sa iyo ng tindahan?', 'How can the store reach you?': 'Paano ka makokontak ng tindahan?', 'Phone / Viber / Messenger (optional)': 'Telepono / Viber / Messenger (opsyonal)',
  'The store sees this name (and contact, if you add one) when you message them about a phone.': 'Nakikita ng tindahan ang pangalang ito (at contact, kung naglagay ka) kapag nag-message ka tungkol sa phone.',
  'The store sees this when you message them.': 'Nakikita ito ng tindahan kapag nag-message ka.', 'Avatar colour': 'Kulay ng avatar', 'Enter a name (2–30 characters).': 'Maglagay ng pangalan (2–30 titik).',
  'Please accept the Terms and Privacy notice to continue.': 'Pakitanggap ang Mga tuntunin at Paunawa sa privacy para magpatuloy.', 'I agree to the Terms of use and Privacy notice (full text in the page footer).': 'Sumasang-ayon ako sa Mga tuntunin at Paunawa sa privacy (buong teksto sa ibaba ng page).',
  'My conversations': 'Mga usapan ko', 'My warranty passes': 'Mga warranty pass ko', 'Delete my profile & data': 'Burahin ang profile at data ko', 'Signed out.': 'Naka-sign out na.', 'Your data was deleted.': 'Nabura ang iyong data.',
  'Could not save – please try again.': 'Hindi ma-save – pakisubukan ulit.', 'Customer': 'Customer',
  // sign in
  'Create account': 'Gumawa ng account', 'Forgot password?': 'Nakalimutan ang password?', 'Email me a code': 'Padalhan ako ng code sa email', 'Code from the email': 'Code mula sa email', 'Verify and sign in': 'I-verify at mag-sign in',
  'Save password': 'I-save ang password', 'Signing in…': 'Nagsa-sign in…', 'Signed in.': 'Naka-sign in na.', 'Account created.': 'Nagawa na ang account.', 'Password updated.': 'Na-update ang password.',
  'Choose a password with at least 8 characters.': 'Pumili ng password na may hindi bababa sa 8 titik.', 'Enter the code from the email.': 'Ilagay ang code mula sa email.', 'Something went wrong. Please try again.': 'May nangyaring mali. Pakisubukan ulit.',
  'If that email has an account, a reset link is on its way.': 'Kung may account ang email na iyon, papunta na ang link para i-reset.', 'Almost there – open the confirmation link we emailed you, then come back and sign in.': 'Malapit na – buksan ang confirmation link na ipinadala namin sa email mo, saka bumalik at mag-sign in.',
  // misc
  'Loading…': 'Naglo-load…', 'Edit': 'Baguhin', 'Undo': 'I-undo', 'Tap again to confirm': 'I-tap ulit para kumpirmahin', 'just now': 'ngayon lang',
  'Close photo': 'Isara ang litrato', 'Next photo': 'Susunod na litrato', 'Previous photo': 'Naunang litrato', 'Phone photo': 'Litrato ng phone',
};

/** Patterns for text that has numbers or names in it. Each returns the new text. */
const PATTERNS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^(\d+) min ago$/, (m) => `${m[1]} min ang nakalipas`], [/^(\d+) h ago$/, (m) => `${m[1]} oras ang nakalipas`], [/^(\d+) d ago$/, (m) => `${m[1]} araw ang nakalipas`],
  [/^(\d+) listed((?: · page \d+ of \d+)?)( · held)?$/, (m) => `${m[1]} nakalista${m[2].replace('page', 'pahina').replace(' of ', ' ng ')}${m[3] ? ' · naka-hold' : ''}`],
  [/^(\d+) match(?:es)?((?: · page \d+ of \d+)?)( · held)?$/, (m) => `${m[1]} tugma${m[2].replace('page', 'pahina').replace(' of ', ' ng ')}${m[3] ? ' · naka-hold' : ''}`],
  [/^Welcome, (.+)$/, (m) => `Maligayang pagdating, ${m[1]}`],
  [/^Search: (.+)$/, (m) => `Hanap: ${m[1]}`],
  [/^Unread \((\d+)\)$/, (m) => `Hindi pa nababasa (${m[1]})`], [/^All \((\d+)\)$/, (m) => `Lahat (${m[1]})`],
  [/^Grade ([ABC])$/, (m) => `Grado ${m[1]}`], [/^Battery (\d+)%$/, (m) => `Baterya ${m[1]}%`], [/^Battery ≥ (\d+)%?$/, (m) => `Baterya ≥ ${m[1]}%`],
  [/^Open now, until (.+)$/, (m) => `Bukas ngayon, hanggang ${m[1]}`],
  [/^Closed now, opens today at (.+)$/, (m) => `Sarado ngayon, bubukas mamaya ng ${m[1]}`], [/^Closed now, opens tomorrow at (.+)$/, (m) => `Sarado ngayon, bubukas bukas ng ${m[1]}`],
  [/^Closed now, opens (\w+day) at (.+)$/, (m) => `Sarado ngayon, bubukas sa ${TL[m[1]] ?? m[1]} ng ${m[2]}`],
  [/^(\d+) results?$/, (m) => `${m[1]} resulta`], [/^Show (\d+)$/, (m) => `Ipakita ang ${m[1]}`],
  [/^(.+) is better on (\d+) points, (.+) on (\d+)\.$/, (m) => `Mas maganda ang ${m[1]} sa ${m[2]} puntos, ang ${m[3]} sa ${m[4]}.`],
  [/^Photo (\d+)$/, (m) => `Litrato ${m[1]}`], [/^(.+) photo (\d+)$/, (m) => `${m[1]} litrato ${m[2]}`],
  [/^(.+) · pick one more$/, (m) => `${m[1]} · pumili pa ng isa`],
  [/^Holding (.+) on both platforms – they fill together, then page on to the next phones\. Tap the brand again or Auto to release\.$/, (m) => `Pinapanatili ang ${m[1]} sa dalawang platform – sabay silang napupuno, saka lilipat sa susunod na phone. I-tap ulit ang brand o ang Auto para bitawan.`],
  [/^Holding (.+) – paging through all their posts\. Tap a brand again or Auto to release\.$/, (m) => `Pinapanatili ang ${m[1]} – dinadaanan ang lahat ng post nila. I-tap ulit ang brand o ang Auto para bitawan.`],
  [/^Held on Platform (\d) – tap to release$/, (m) => `Naka-hold sa Platform ${m[1]} – i-tap para bitawan`],
];

/** The Taglish text for a piece of text, or the same text when there is nothing for it. Leading and trailing spaces are kept. */
export function translate(s: string): string {
  const core = s.trim();
  if (!core) return s;
  const lead = s.slice(0, s.indexOf(core)), tail = s.slice(s.indexOf(core) + core.length);
  if (Object.hasOwn(TL, core)) return lead + TL[core] + tail;
  for (const [re, fn] of PATTERNS) { const m = re.exec(core); if (m) return lead + fn(m) + tail; }
  return s;
}

export const t = (s: string): string => (getLang() === 'tl' ? translate(s) : s);

// ----- applying it to the page -----
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'] as const;
const SKIP = '.bub, .snip, .tile, [translate="no"], .pass, .info';
const SKIP_TEXT = SKIP + ', script, style, textarea';
let watching = false;

function textNode(n: Text) {
  if (n.data.length < 2) return; // the board's split-flap letters change constantly and are never words
  const p = n.parentElement;
  if (!p || p.closest(SKIP_TEXT)) return;
  const out = translate(n.data);
  if (out !== n.data) n.data = out;
}
function attrsOf(e: Element) {
  if (e.closest(SKIP)) return;
  for (const a of ATTRS) { const v = e.getAttribute(a); if (v) { const out = translate(v); if (out !== v) e.setAttribute(a, out); } }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { textNode(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  attrsOf(root as Element);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === Node.TEXT_NODE) textNode(n as Text); else attrsOf(n as Element); }
}

/** Turn the page into Taglish and keep it that way. Nothing happens in English. Call once, after the first render. */
export function startI18n() {
  const lang = getLang();
  document.documentElement.lang = lang === 'tl' ? 'tl' : 'en';
  const btn = document.getElementById('langBtn');
  if (btn) { btn.textContent = lang === 'tl' ? 'English' : 'Taglish'; btn.setAttribute('aria-label', lang === 'tl' ? 'Switch the interface to English' : 'Gawing Taglish ang interface (switch to Taglish)'); btn.onclick = () => setLang(lang === 'tl' ? 'en' : 'tl'); }
  if (lang !== 'tl' || watching) return;
  watching = true;
  walk(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') textNode(m.target as Text);
      else if (m.type === 'attributes') attrsOf(m.target as Element);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}
