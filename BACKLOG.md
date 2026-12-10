# Backlog

List 1 and list v2 are finished. **List v3 (below v2) is the next set of work, in suggested order.**

## List v2 (proposed 2026-12-09)

### Safety of the business data (do first)
- [x] V1 Nightly backup: a scheduled GitHub Action exports listings, slips, profiles and chats to a private artifact (the free Supabase plan has no backups). Needs the secret key added as a GitHub Actions secret (owner). (done: .github/workflows/backup.yml, encrypted; see HANDOFF.md)
- [x] V2 Recently removed: removing a phone hides it for 30 days (Undo in the toast, Restore or Delete in Manage store → Removed); chats, hearts and IMEI/cost stay attached. Conversations are not covered (only phones)
- [x] V3 Admin two-factor sign-in (Supabase TOTP) and RLS that requires it for admin writes; plus Dependabot for dependency updates. (done: authenticator app in the account dialog; once on, a password-only session has customer rights; Dependabot weekly)
- [x] V4 Roles: owner vs staff. Staff cannot remove phones, change the team, see cost price/margin or export the CSV. (done: admins.role, cost prices in listing_costs, owner-only remove/restore/team)

### Shop-floor tools for admins
- [x] V5 IMEI checks: Luhn check digit and duplicate warning while typing (camera scanning of the box barcode not done)
- [x] V6 Price/shelf label printing (one phone from its page, or the selection from Stock; QR opens the phone's page): a printable tag per phone (model, storage, price, battery, QR to its link, IMEI), 1 or many (works with bulk select).
- [x] V7 Verify a pass: scan or type a pass number in Manage store to see validity, phone and buyer; Warranty claims: log a claim/repair note against a pass.
- [x] V8 Photos: take from the camera, reorder, crop, and store as WebP at a higher quality (they are small, low-quality JPEGs today). (done: camera button on phones, reorder, crop and turn tool, WebP 1280 px up to 5 photos)
- [x] V9 Shared quick replies for the whole team (database, not per device); a sound/desktop notification when a customer message arrives while the page is open. (shared list in team_settings; sound and desktop alerts, chosen per device in the inbox)
- [x] V10 Sales report: sales and margin per week/month with a chart, from passes and cost prices.

### Customers and shopping
- [x] V11 Share button opens the phone's own share sheet (Viber, Messenger, etc.) on phones; Copy link elsewhere
- [x] V12 Holds that expire: Reserve for 24 h / 48 h / 3 days / until released; customers see the time left; the phone goes back on sale by itself
- [x] V13 Saved searches and price drops by email (Edge Function on a schedule; needs the SMTP/Resend key). (done: opt-in email alerts; sending stays off until the Resend key is set; see HANDOFF.md)
- [x] V14 Visit booking: "Pick a time to come by" request that lands in chat (needs the store's hours and address). (a "Book a visit" button on each phone sends the request into the chat; times come from the store hours)
- [x] V15 Store info page: address, hours, map, payment options (GCash/Maya), how we test, warranty terms (needs the owner's content). (the team fills it in from Visit us > Edit store details; empty until then)
- [x] V16 Taglish/Filipino toggle for the interface text. (draft wording in src/i18n.ts, to be read by the owner)
- [x] V17 Searches live in the address bar (`?q=iphone&brand=Apple&max=40000`) and shared links restore them; compare two phones: Compare button on a phone, tray, side-by-side table with the better value marked
- [x] V18 Board rows on phones get about 40px tap areas

### Needs the owner's input or accounts
- Resend key (pass emails, V13), store details (V14, V15), secret key as a repo secret (V1), clearing the sample stock.

---

## List v3 (proposed 2026-12-11)

Size: S = under an hour, M = a few hours, L = a day or more. "Owner" = needs something from the store owner.

### Security and trust (do first)
- [x] V19 (S) Admin idle sign-out: an admin session that has had no use for 30 minutes goes back to customer rights and asks for the code or password again. Stops a shared or lost phone from running the store. (done: src/idle.ts)
- [x] V20 (M) Lost-phone recovery for two-step sign-in: owner can reset a staff member's authenticator from the Team tab (owner-only function that removes the factor and logs it); one-time recovery codes for owners. Today the fix is a manual SQL step. (done: recovery codes and owner reset; see HANDOFF.md)
- [x] V21 (M) Restore drill: `tools/restore.mjs` that reads a backup archive into an empty Supabase project, plus a monthly CI job that restores the newest backup into a throw-away schema and compares row counts. A backup that was never restored is a hope, not a backup. (done: tools/restore.mjs, tools/drill.sh and the restore-drill workflow)
- [ ] V22 (M) Abuse limits in the database: at most N messages a minute and M new conversations a day per customer, visit requests once per phone per day, profile and search caps. Stops chat floods and storage filling.
- [ ] V23 (S) Retention: chats and visit requests older than 12 months, and passes 3 years after they expire, are deleted or made anonymous by a scheduled job; text in the Privacy notice. (Owner: choose the periods.)
- [ ] V24 (S) Security headers that GitHub Pages cannot send are covered by the page's CSP meta tag today; add Subresource Integrity-style checks to CI (fail if a new external host appears in the built page) and a weekly `npm audit` + Dependabot grouping report in the Actions summary.

### Customers: finding and choosing a phone
- [ ] V25 (M) Installable app: service worker that caches the app shell and the last board, an "Add to home screen" prompt after the second visit, and a calm offline screen. Most customers are on phones with weak data.
- [ ] V26 (M) Real specs on each phone (screen, camera, RAM, 5G, SIM type, charger) filled from the catalog by model; shown on the phone's page and in Compare. Today Compare only has what the store typed.
- [ ] V27 (M) Better filters: a price slider with the cheapest and dearest on it, "battery 85%+" quick chips, storage and condition counts next to each choice ("Grade A (12)"), and sort by battery health.
- [ ] V28 (S) Recently viewed and "Similar phones" (same model family or price band) under each phone's page; the last 6 viewed on the home board.
- [ ] V29 (M) "Notify me" for a wanted model without a saved search: a customer taps "Tell me when a 128 GB iPhone 13 comes in" on an empty search result. Uses the V13 alert job.
- [ ] V30 (M) Reserve request button: a customer asks to reserve a phone (name, time to come); the team approves in one tap, which puts the hold on and answers in the chat. Replaces typing back and forth.
- [ ] V31 (M) Photos in chat: a customer can send a picture (their old phone for a trade-in, a problem with a phone they bought); the team can send extra photos of a phone. Uses the same WebP step as V8; storage bucket with private access.
- [ ] V32 (L) Trade-in request: "Sell us your phone" form (model, condition, photos) that arrives as a chat with an offer button. (Owner: what the store buys and how it prices it.)
- [ ] V33 (S) Warranty pass as a file: "Save as PDF" and "Add to home screen" on a pass, with its QR, so the pass still opens with no signal.
- [ ] V34 (M) Verified-buyer reviews: after a pass has existed 14 days the buyer can leave a short rating; the store page shows the average and a few comments. Only pass holders can write one. (Owner: yes or no, and moderation.)

### Admins: running the shop
- [ ] V48 (M) **ON HOLD (owner decision, 2026-12-11): QR on the warranty pass.** The QR holds only the pass link or number (for example `…/#pass=TT-8K2M-4Q7`), never the warranty text: printed text cannot show a void, a claim or a changed date, and anyone can print a fake. A scan opens the live record from the back end. Steps: (1) QR on the pass, in the app and in the email; (2) a scan by a signed-in admin opens the verdict card, a customer sees only their own pass; (3) "Scan with camera" button in Manage store → Passes using the browser BarcodeDetector, typing as fallback (a USB scanner already works); (4) optional public check page that shows only "valid until [date]" and the model, with no name, email or IMEI (owner to choose: yes or no). Fits with V37 (void a pass) and V33 (pass as a file). Do not start until the owner says so.
- [ ] V35 (M) Home screen for admins: today's numbers on one page: unread messages, holds that end today, visits booked today, passes that end in 30 days, phones with no photo, phones that have not moved in 60 days (with a "lower the price" shortcut).
- [ ] V36 (S) Quick price change in Stock: tap a price, type, Enter. Plus "lower the selected by 5% / 10% / ₱500" for bulk. Both log who changed what and offer Undo.
- [x] V37 (M) Void or return a pass: a sale can be cancelled or refunded with a reason; the pass shows as void on its page and in verification, the phone goes back on sale, and the sales report subtracts it. Today a mistaken sale cannot be undone cleanly. (done: void_warranty_slip, VOID stamp; staff within 24 h, owner any time)
- [ ] V38 (M) Chat tools: assign a conversation to a team member, private team notes in a thread, fill-in words in quick replies (`{name}`, `{model}`, `{price}`), search across all messages, and "snooze until tomorrow".
- [ ] V39 (M) Customer card in chat: who they are, phones they saved, passes they hold and any open claim, next to the thread. Answers "did this person buy from us before?" at a glance.
- [ ] V40 (M) Fast intake: scan the box barcode or IMEI with the camera (BarcodeDetector where the browser has it) to fill IMEI and look up the model; a CSV import for stock that is already in a spreadsheet.
- [ ] V41 (M) Stock count mode: scan each shelf label's QR to tick the phone as present; the end of the count lists what is missing or not on the board.
- [ ] V42 (S) Keyboard shortcuts for desktop use (`/` search, `n` new phone, `m` messages, `?` help) and a first-run checklist for a new owner: store details, first phone, email key, second-step sign-in, backup secret.
- [ ] V43 (M) Receipt or sales invoice from a sale, as a printable page with the store's name, address, item, IMEI and price. (Owner: what the tax rules need; legal review.)

### Look and feel
- [ ] V44 (S) Respect `prefers-reduced-motion` everywhere (the split-flap board has one rule today; check every animation, the lightbox and the compare tray) and add a plain-list view toggle for people who find the flap board hard to read.
- [ ] V45 (M) Dark and high-contrast themes that follow the system setting, with the tile colours checked for contrast in each.
- [ ] V46 (S) Loading and empty states: skeleton rows while the board loads, a friendly message when a search finds nothing (with "save this search" and "notify me" buttons), and clear offline and "store is paused" messages.
- [ ] V47 (S) Taglish check by a native speaker of every new string since V16 (alerts, photos, roles, two-step) and a language choice that is remembered per account.

### Needs the owner (carried over)
- Resend key and a sending domain (pass and alert emails), store details, clear the sample stock, read the Taglish wording, legal review of Terms and Privacy, save the backup passphrase in a password manager, choose retention periods (V23).

---

## Needs the owner (cannot be done by Claude)
- [ ] Clear the 42 sample phones (Manage store → Stock → Remove all samples) once real stock is in
- [ ] Real store details: name, address, hours, payment and warranty terms; legal review of Terms/Privacy
- [ ] Custom SMTP (Resend etc.) so sign-in codes and message emails are not capped at ~2/hour

## Done (first list)
- [x] Manage store: stays on screen, wide, two columns
- [x] Stock search + sort in Manage store
- [x] Reserve (hold), public warranty, private IMEI / cost / note with margin (95 RLS checks)
- [x] Keep-alive for the free Supabase project

## Warranty boarding pass (requested by the owner) — built; email waits for the provider key
The warranty slip a customer gets is themed as a boarding pass and is emailed to them like one.
Design (defaults chosen, change if wrong):
- Issued when an admin sells a phone to a named customer ("Mark sold" asks who bought it: pick a customer who has chatted, or type name + email). The warranty term comes from the phone's warranty field.
- Pass layout: FROM = Tech Terminal, TO = customer; FLIGHT = slip number; GATE = warranty length; SEAT = phone model; BOARDING = sale date; VALID UNTIL = expiry; IMEI shown; a barcode of the slip code; tear-off stub. Matches the departures-board look (dark navy, amber, split-flap type).
- Stored in a `warranty_slips` table (customer reads their own, admins read all; unforgeable). Customers see it in the app ("My warranty passes"), can print it or save it as PDF; admins can re-send.
- Email: an Edge Function sends the pass as HTML email. Needs the owner's email provider key (same as the SMTP item above); until it is set the slip is still created and viewable in the app, and the email shows as "not sent yet" with a Send button.
- [x] W1 Migration: `warranty_slips` + RLS tests; issue on sale
- [x] W2 Boarding-pass component (screen + print CSS) and the customer's "My warranty passes" view
- [x] W3 "Mark sold" asks who bought it; admin Slips list with Resend
- [x] W4 Email template (table-based HTML) + Edge Function `send-slip` (admin-only; deploys without a key, reports "email not configured")

## Security
- [x] S1 Photo bucket limits: 2 MB, JPEG/PNG/WebP only, enforced by Storage
- [x] S2 Content-Security-Policy meta tag (Pages cannot set headers) + `npm audit` in CI
- [x] S3 Never zero admins (serialised); admin activity log (Manage store → Activity), written by database triggers, unforgeable
- [x] S4 Reviewed: admins are trusted staff and customer chat already has spam limits, so no extra caps; revisit if staff grows

## Shopping experience
- [x] P1 Deep links: `#phone=<id>` opens a phone; "Copy link" button in the detail
- [x] P2 "Reserve this phone" button for customers: opens the chat with a prefilled request ("Ask to be next in line" when on hold)
- [x] P3 Photo lightbox (tap to enlarge, swipe / arrow keys, Esc)
- [x] P4 Sold phones show similar phones still for sale; board rows: amber year = added today, green price = price drop, dim = on hold
- [x] P5 Tab title names the open phone (static host, so no per-phone link previews; would need prerendering)

## Admin ease
- [x] A1 Quick-reply chips in the chat composer (editable, saved per device; fills in name, phone, price, battery); inbox All / Unread tabs
- [x] A2 "Add similar" in the phone's manage panel; stats strip (for sale, on hold, sold, potential margin, 30-day sales)
- [x] A3 CSV export of the stock (admins; includes private fields; formulas defused)
- [x] A4 Bulk select in Manage store (hold, release, mark sold without a pass, remove)

## Customer ease & accessibility
- [x] C1 Account dialog has My conversations (with the unread count); first-visit "New here?" note for signed-out visitors (dismissable)
- [x] C2 Friendly empty-shop note (different for admins), offline bar; the board already shows a loading state
- [x] C3 Accessibility pass: axe scans of 20 screens in CI (0 serious), labels tied to fields, darker muted text, focus trap and dialog naming, reduced-motion parallax
- [x] C4 Manifest, favicon and icons (add to home screen). No service worker on purpose (stale-cache risk), so no offline shell
