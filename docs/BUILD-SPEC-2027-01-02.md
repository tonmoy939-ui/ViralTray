# ViralTray Build Spec — 2027-01-02

Locked feature list and phase plan for ViralTray (`/workspace/repos/ViralTray`).
Work is done locally phase by phase, committed locally after each phase, tested at 390x844 @3x and 1440x900 @2x (light + dark), and NOT pushed or deployed until Tanzim says "make all live".

---

## Locked Feature List (Verbatim)

### NEW FEATURES
1. Scheduler: a new "Scheduler" item in the sidebar (between Today's tray and For later) with a count badge and a "Next in rotation" card. Desktop uses the Rotation queue layout, mobile uses the Calendar week layout. Any signed-in user adds their own text, images (upload) or a saved draft; sets the order (drag), every N days or chosen weekdays, repeat, pause, reword the hook each cycle, and smart timing (weekday 12–6 PM user's local time). Today's item shows at the top of the morning tray as "From your rotation" (copy + Post on X).
2. Inspired / redesign slot (A2 compare slider): slot 1 in Inspirations is always based on a real design. It alternates daily between an "Inspired by" day and a "Before / after" redesign day.

### CHANGES
3. Rename the "UI Ideas" tab to "Inspirations" (everywhere, incl. Bangla).
4. Info (i) button on every slot in Posts, Replies and Inspirations: original source (link, creator handle, platform, thumbnail if any), a rating (viral score/metrics), short credit captions with copy buttons; redesign days also get a before/after caption. The i panel also has like and dislike buttons.
5. Every slot is based on a real source. Inspiration blocks can be any type: social post, blog, book excerpt, code snippet, anything.
6. The AI researches beyond social media: blogs, books, current news (in generate-trays prompts/source gathering; keep free-tier friendly; verify source URLs; never fabricate links — if no verifiable source, mark source as "none" and hide the link).
7. Backend-only feedback tracking (posted, copied, opened in X, skipped, disliked, liked) for the AI to learn; no stats bar on screen. Feed summaries of it into generation.

### ALREADY BUILT
8. Full-screen tips view (a1603d5) — but the bottom tip snackbar must STAY (restore it alongside the overlay).

### BACKEND
9. Scheduler tables (e.g. scheduler_collections, scheduler_items, scheduler_log) + private per-user image storage bucket.
10. generate-trays saves source_url, source_handle, platform, rating, captions[], before_after_caption, mode (inspired|redesign), and alternates slot 1.
11. Bangla for all new labels.

### FROM EARLIER
12. Fix expert review for users still on the old "pro" plan (they should get the Creator Pro allowance; inspect current logic and fix).
13. Homepage "Picking fresh inspiration" AI bar: MOCKUPS ONLY — 5 designs (A–E), B = "draft writing itself"; high-res PNGs in /workspace/viraltray-mockups/ai-bar/. Don't change the homepage.
14. Research ideas for the boards: from /workspace/research/all-bots-research/ make a short approval list (~24 design post ideas, ~18 cheat-sheet image ideas for Inspirations, draft ideas for Tanzim Drafts) in /workspace/notes/board-research-ideas.md. Don't add anything to any board.

### ADDED
15. Tip bulb = smart helper with light-spill glow (concept 6): light spreads from the bulb to the card/area the message is about, animates max once per visit then stays soft static, fades once seen, max 1–2 glows/day, existing tips marked seen as baseline on first visit, respects prefers-reduced-motion. Messages have id, type, priority, publishedAt, optional target. Seen state per user (localStorage keyed by user id is fine).
16. Bulb colours: amber = new tip, coral = important tip, green = feature tip with step-by-step how-to (only lesser-known features, e.g. Scheduler), blue = insights on the user's posts/profile (short line; inside: recent posts breakdown, weekly summary, why a post worked or didn't), purple = AI suggestion (e.g. stronger hook rewrite with one-tap swap), cyan = trend alert in niche with examples + ready draft, white/grey = task reminder, pink = milestone (streak, best week) with shareable card, red = urgent account alert (trial ending, payment failed). Inside the overlay, messages are grouped by colour with labels.
17. Priority when several waiting: red > coral > white > blue > purple > cyan > green > pink > amber, with small count.
18. Scheduled-post reminder: bulb glows and spills light to the Scheduler sidebar item (mobile: menu icon glows, then Scheduler item in drawer).
19. Post/profile insights need real post numbers: add a way (paste post links + numbers, or use existing tracking); don't use X API keys you don't have. Build honestly with what's available and list gaps.
20. Canvas becomes tier-based: free/trial and lower tier see less content, top tier (Creator Pro) sees all. Pick a sensible split, show locked items with an upgrade hint, and document it.

---

## Phase Plan

- **Phase 1 — Quick front-end**: #3 (UI Ideas → Inspirations everywhere incl. Bangla), #8 (restore bottom tip snackbar alongside full-screen tips overlay), #12 (fix expert review for legacy "pro" plan), #15/#16/#17 base bulb glow (light-spill concept 6, amber/coral/green + colour/priority framework), #11 Bangla labels for Phase 1.
- **Phase 2 — Info button + sources + like/dislike**: #4, #5, #6, #7, #10 (code in repo, not deployed), additive DB columns/tables if needed (with DB backup first), #11 Bangla labels for Phase 2.
- **Phase 3 — Scheduler**: #1, #9 (DB backup + additive tables + private per-user storage bucket + RLS), #18 (Scheduler reminder glow), #11 Bangla labels for Phase 3.
- **Phase 4 — Inspired / redesign slot (A2 compare slider)**: #2 + alternation + #11 Bangla labels for Phase 4.
- **Phase 5 — Extras**: #16 remaining bulb colours (blue insights, purple AI suggestion, cyan trend alert, white/grey task reminders, pink milestone, red account alert), #19 (real post numbers input + insights), #20 (tier-based Canvas), #13 (homepage AI bar 5 mockups A–E in `/workspace/viraltray-mockups/ai-bar/`), #14 (board research ideas in `/workspace/notes/board-research-ideas.md`), #11 Bangla labels for Phase 5.
- **Release Prep Commit**: Bump asset `?v=` and `sw.js` cache to `v25`, write `/workspace/notes/viraltray-release-handoff.md`.
