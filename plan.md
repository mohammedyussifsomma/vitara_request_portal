# VitaraRequestPortal — Implementation Plan & Progress Tracker

**Live Hostname:** https://vitararequestportal.web.app  
**Webhook Endpoint:** https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook  
**Firebase Project:** `treesyt-3bac7` (isolated database `request-tracker`, Functions codebase `request-tracker`, Hosting site `vitararequestportal`)  
**Stack:** Next.js 15 (App Router, static export) · React 19 · TypeScript · Tailwind CSS v4 · Firebase Auth · Cloud Firestore (`request-tracker`) · Cloud Functions v2 (`vrp*`) · Firebase Hosting (`vitararequestportal`)  
**PRD Deadline:** Wednesday, 23 Dec 2026

---

## Completed
- [x] **Isolated Firestore Database:** Created Standard Firestore database `request-tracker` in `us-central1` on `treesyt-3bac7` (leaving `(default)` untouched).
- [x] **Dedicated Web App & Hosting Hostname:** Registered Web App `Vitara Request Tracker` (`1:834452766199:web:ab8c9bb262f38e315d82f2`) and deployed dedicated Hosting site `vitararequestportal` (`https://vitararequestportal.web.app`).
- [x] **Next.js 15 App Router Migration:** Configured `next.config.ts` (`output: 'export'`), Tailwind CSS v4, TypeScript strict mode, and `firebase.json` security headers (CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`).
- [x] **Expanded Domain, Validation & AI Scoring Engine:**
  - [x] `src/domain/types.ts`: `employee` / `unit_lead` / `admin` / `super_admin` roles, `AiAssessment`, `UnitImpactConfirmation`, `watchers`, `VisionConfig`, `PrdDocument`, `RoadmapItem`, `DecisionFramework`, `PortalNotification`, `IntakeLogEntry`.
  - [x] `src/domain/staleness.ts`: UTC `computeNeedsUpdate` staleness detection.
  - [x] `src/domain/aiScoring.ts`: Deterministic AI Alignment & Auto-Scoring engine (`vitara-alignment-v1`).
  - [x] `src/domain/roadmapParser.ts`: Markdown & CSV roadmap parser.
  - [x] `src/domain/validation.ts`: Strict `.strict()` Zod schemas.
  - [x] `src/domain/seedData.ts`: Vitara / TreeSyt seed dataset across all 8 statuses.
- [x] **Hardened Cloud Functions v2 (`functions/src/`, codebase `request-tracker`, `vrp*` prefix):**
  - [x] Gemini 2.5 Flash + deterministic fallback AI engine (`functions/src/aiEngine.ts`).
  - [x] 16 authenticated `onCall` functions (`vrpSyncUserProfile`, `vrpCreateRequest`, `vrpUpdateRequest`, `vrpDeclineRequest`, `vrpWithdrawRequest`, `vrpToggleWatchRequest`, `vrpRespondUnitImpact`, `vrpRescoreRequest`, `vrpUpdateVisionConfig`, `vrpUpsertPrd`, `vrpIngestRoadmapDoc`, `vrpUpdateDecisionFramework`, `vrpMarkNotificationsRead`, `vrpSetUserRole`, `vrpConfigureIntakeSettings`, `vrpSeedPortalData`).
  - [x] Timing-safe SHA-256 authenticated `vrpGoogleFormWebhook` (`onRequest`) with duplicate protection, AI auto-scoring, and Unit Lead notifications.
  - [x] Verified Super Admin bootstrap for `mohammedyussif@vitara.ag` (`email_verified === true`) + `scripts/set-super-admin.mjs` CLI helper.
- [x] **Strict `firestore.rules` & Composite Indexes (`request-tracker` database):**
  - [x] Authored `firestore.rules` via `firestore-rules-author` subagent (`allow create, update, delete: if false;` on all collections, custom claims RBAC, zero PII exposure).
  - [x] Deployed `firestore.rules` and `firestore.indexes.json` strictly to database `request-tracker`.
- [x] **Modern Themed Next.js Portal UI (`src/app/`, `src/components/`):**
  - [x] 3 switchable themes (`Obsidian Dark`, `Paper Light`, `Vitara Forest`).
  - [x] "Tab Menu -> Objective" shell (`Requests`, `Vision & Priorities`, `Product Hub`, `Intake & Forms`, `Notifications`, `Admin & Users`).
  - [x] Requests Tab with Team Filters, 8 status pills, operational filters (`Needs an update`, `Unit Lead check`, `Compliance`, `Watching`, `My requests`), AI score breakdown, Unit Lead confirmations, Watch button, role-gated actions, and Change History.
  - [x] Vision & Priorities Tab, Product Hub Tab (PRDs Bucket, Roadmap Ingestion, Decision Framework & Sprint Ranking), Intake & Forms Tab (Google Form webhook + Apps Script), Notifications Tab, Admin & Users Tab, and isolated Interactive Sandbox Mode.
- [x] **Testing, Builds & Deployment:**
  - [x] Passed all 11 Vitest unit tests (`npm test`).
  - [x] Passed `npm run typecheck`, `npm run build` (Next.js static export), and `npm --prefix functions run build`.
  - [x] Deployed isolated resources (`firestore:rules`, `firestore:indexes`, `functions:request-tracker`, `hosting:vitararequestportal`) to `treesyt-3bac7`.

## In Progress
- *(None — initial build & deployment complete)*

## Optional Post-Launch Enhancements (Uncompleted)
- [ ] Configure `GEMINI_API_KEY` Cloud Function secret on `treesyt-3bac7` if you want live `gemini-2.5-flash` LLM scoring in addition to the built-in `vitara-alignment-v1` scorer.
- [ ] Sign in at `https://vitararequestportal.web.app` with `mohammedyussif@vitara.ag` (Google Sign-In) and click **Seed Vitara Sample Data** in **Admin & Users** to populate live Firestore `request-tracker` with sample records.
- [ ] Link your live Google Form using the Apps Script snippet and **Rotate Secret** button in **Intake & Forms**.
