# Backlog (worked through in order; tick when deployed)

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
