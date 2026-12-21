# VitaraRequestPortal

**Live Hostname:** `https://vitararequestportal.web.app`  
**Firebase Project:** `treesyt-3bac7` (100% isolated database `request-tracker`, Functions codebase `request-tracker`, Hosting site `vitararequestportal`)

## Key Capabilities
- **Honest Request Lifecycle & Timing:** 8 statuses (`Submitted`, `Under review`, `Backlog`, `Planned`, `In progress`, `Done`, `Declined`, `Withdrawn`), distinct **Committed** vs **Provisional Estimate** vs **Not estimated + Next review** badges, automatic `Update needed` staleness detection, and chronological audit history.
- **Tab Menu -> Objective UI & Themes:** Switch between **Obsidian (Dark)**, **Paper (Light)**, and **Vitara Forest** themes; filter across teams (`Logistics`, `Finance`, `Ops`, `BD`, `Conservation`, `Product Committee`, `Engineering`, `Other`).
- **AI Alignment & Auto-Scoring Engine:** Automatically scores incoming requests against Vitara's Vision Charter, Top Priorities, Existing Roadmap, and Decision Matrix (`gemini-2.5-flash` when `GEMINI_API_KEY` is configured, with deterministic scoring fallback).
- **Unit Lead Impact Confirmations & Watchers:** Cross-unit requests notify impacted Unit Leads to confirm or flag concerns; any user can watch a request to receive notifications when status or timing evolves.
- **Product Hub:** PRDs Bucket, Markdown/CSV Roadmap Ingestion, and editable Decision-Making Framework + Sprint Planning Ranking Board.
- **Google Forms Authenticated Webhook (`vrpGoogleFormWebhook`):** Accepts Google Form submissions via timing-safe SHA-256 secret verification (`X-Vitara-Intake-Secret`) with duplicate protection.

## Security & Isolation Architecture
- **Zero direct client writes:** Every collection in `firestore.rules` sets `allow create, update, delete: if false;`.
- **Namespaced RBAC Custom Claims:** `rtRole` (`employee`, `unit_lead`, `admin`, `super_admin`) and `rtUnit`, preserving all claims from existing `treesyt-3bac7` apps.
- **Zero resource collisions:** All 17 Cloud Functions use the `vrp*` prefix inside codebase `request-tracker` and target `getFirestore(adminApp, 'request-tracker')`.

## Local Development
```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
npm run dev
```

## Bootstrap Super Admin (`mohammedyussif@vitara.ag`)
`mohammedyussif@vitara.ag` is automatically promoted to `super_admin` upon verified Google Sign-In (`vrpSyncUserProfile`). You can also assign roles via CLI:
```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node scripts/set-super-admin.mjs mohammedyussif@vitara.ag super_admin
```
