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

## Security
- [x] S1 Photo bucket limits: 2 MB, JPEG/PNG/WebP only, enforced by Storage
- [x] S2 Content-Security-Policy meta tag (Pages cannot set headers) + `npm audit` in CI
- [x] S3 Never zero admins (serialised); admin activity log (Manage store → Activity), written by database triggers, unforgeable
- [x] S4 Reviewed: admins are trusted staff and customer chat already has spam limits, so no extra caps; revisit if staff grows

## Shopping experience
- [ ] P1 Deep links: `#phone=<id>` opens a phone; "Copy link" button in the detail (admins can paste links into chats)
- [ ] P2 "Reserve this phone" button for customers: opens the chat with a prefilled request
- [ ] P3 Photo lightbox (tap to enlarge, swipe / arrow keys)
- [ ] P4 Sold phones: "Similar phones" row under a sold detail; price-drop and NEW markers on the board rows
- [ ] P5 Share-friendly page title / description per phone

## Admin ease
- [ ] A1 Quick-reply templates in the chat composer; inbox filter "Unread only"
- [ ] A2 "Add similar" (duplicate a phone into the form) and a small stats strip (for sale / reserved / sold, stock value, margin)
- [ ] A3 CSV export of the stock (admins; includes private fields)
- [ ] A4 Bulk select in Manage store (mark sold / remove)

## Customer ease & accessibility
- [ ] C1 Account menu shows "My conversations" shortcut; clearer first-visit prompt to sign in
- [ ] C2 Loading skeleton + friendly empty states; offline banner
- [ ] C3 Accessibility pass (focus rings, contrast on the dark glass, board row labels, reduced-motion for bokeh drift)
- [ ] C4 Installable PWA (manifest + icons), lazy-load photos
