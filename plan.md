# VitaraRequestPortal — Implementation Plan & Progress Tracker

**Live Hostname:** https://vitararequestportal.web.app  
**Webhook Endpoint:** https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook  
**Firebase Project:** `treesyt-3bac7` (isolated database `request-tracker`, Functions codebase `request-tracker`, Hosting site `vitararequestportal`)  
**Stack:** Next.js 15 (App Router, static export) · React 19 · TypeScript · Tailwind CSS v4 · Firebase Auth · Cloud Firestore (`request-tracker`) · Cloud Functions v2 (`vrp*`) · Firebase Hosting (`vitararequestportal`)  
**PRD Deadline:** Wednesday, 23 Dec 2026

---

## Completed
- [x] **Isolated Firestore Database & Hosting:** Standard Firestore database `request-tracker` (`us-central1`), Functions codebase `request-tracker` (`vrp*`), and dedicated Hosting site `vitararequestportal` leaving `(default)` and existing TreeSyt apps untouched.
- [x] **Official Vitara Branding, Dedicated App Icon & Reference UI Redesign (Green & Shades of Green):**
  - [x] Generated crisp recolored Vitara `V` monogram & `VITARA` wordmark assets in `public/brand/` plus a dedicated rounded-squircle Vitara App Icon (`src/app/icon.png`, `src/app/apple-icon.png`, `public/brand/vitara-app-icon.png`).
  - [x] Implemented 3 WCAG AA (≥ 4.5:1) green-family themes: **Vitara Light** (default, deep pine 2-tier header + curated mint/sage/pistachio/celadon/eucalyptus pastel cards), **Deep Forest Dark**, and **Moss Slate Dark** with fully theme-aware semantic status tokens.
  - [x] Redesigned the Portal Shell & Requests Workspace around the uploaded reference layout: two-tier deep pine top header with centered tab nav + integrated search/team/status/timing/AI-alignment range slider bar, left sidebar with dark pine geometric CTA card + checkbox Filters, 3-column pastel-tinted card grid with Date/ID pill + Watch bookmark + circular AI score badge + tags + `Details` pill button, plus Cards/Table view switcher, Sort dropdown, and accessible Request Details modal.
- [x] **Security, RBAC & Backend Hardening (`functions/src/`):**
  - [x] Enforced verified organization membership in `requireAuth` (`email_verified === true` AND `@vitara.ag` / `@sommalife.com` or explicit Super Admin `rtRole` claim) plus email signup domain validation & verification email flow in `AuthModal.tsx`.
  - [x] Hardened `vrpSyncUserProfile` to read authoritative claims via `auth.getUser(caller.uid)` (preventing stale JWT role overwrites) and return `claimUpdated: true` whenever token claims lag behind.
  - [x] Hardened `vrpRespondUnitImpact` against privilege escalation (Unit Leads can only respond to already-impacted open requests; rejects terminal statuses; enforces max 6 units).
  - [x] Blocked resurrecting `Withdrawn` requests in `vrpUpdateRequest`, blocked declining terminal requests in `vrpDeclineRequest`, cleared timing/nextReview when `Declined`, cleared `nextReview` on dated timing, logged all mutated fields in `changes[]`, and notified newly added `impactedUnits`.
  - [x] Restricted `vrpSeedPortalData` to `Super Admin`, made `mode: 'seed'` non-destructive (creates only missing docs), unified all 13 seed requests & rich history across frontend/backend, and started `nextRequestNumber` at `105`.
  - [x] Fixed `vrpConfigureIntakeSettings` `hasSecret` persistence, added refresh-token revocation on role demotion in `vrpSetUserRole`, allowed Product Admins to withdraw Google Form requests, stopped orphan notifications to synthetic UIDs, and respected unwatching.
  - [x] Hardened `functions/src/aiEngine.ts`: `x-goog-api-key` header (no URL query key), `AbortSignal.timeout(12000)`, `<untrusted_request_data>` prompt-injection delimiters, reconciled `frameworkBreakdown` with final score, and eliminated `\bpre\b` false positives on `pre-approval`/`pre-check`.
  - [x] Hardened Zod schemas (`src/domain/validation.ts`, `functions/src/schemas.ts`) with strict `https://` URL validation (blocking `javascript:`/`data:`/`http:`), strict Firestore doc ID regex, CSV formula injection neutralization (`sanitizeCsvCell`), and Google Form `"Operations"` → `"Ops"` mapping.
  - [x] Fixed `roadmapParser.ts` (frontend & backend): ignores plain Markdown prose paragraphs, unescapes CSV `""` quotes, and uses word boundaries (`\bops\b`, `\bbd\b`).
- [x] **Frontend State, UX, Mobile (`390px`) & Accessibility Hardening (`src/`):**
  - [x] Reset all `live*` state on sign-out and cleared admin/super-admin subscriptions on demotion; added `limit()` caps and error callbacks to all Firestore `onSnapshot` listeners.
  - [x] Removed impure `setState` calls inside React state updaters in `usePortalState.ts`, fixed Sandbox Super Admin `Mark all read`, generated Sandbox notifications on decline/withdraw/unit-impact, and averaged AI alignment across scored requests only.
  - [x] Added shared accessible `ModalFrame` (`Escape`, backdrop click, `role="dialog"`, `aria-modal`, `aria-labelledby`, scroll lock) and reset form drafts on modal open/close/target change.
  - [x] Fixed `VisionTab` raw keyword drafting + Remove Priority + max 8 cap + labels + safe external URL link; upgraded `ProductHubTab` with live `selectedPrdId`, Edit PRD, `externalUrl`, `linkedRequestIds`, Roadmap descriptions/links, filtered Sprint Candidates, and full Decision Framework weight total + add/remove criteria; fixed `IntakeTab` mobile `min-w-0` overflow, `useEffect` URL sync, safe Apps Script snippet, and Live vs. Sandbox simulator guard; added two-step confirmation for destructive Reset in `AdminUsersTab`.
  - [x] Updated Team filter to match both `req.team` and `req.impactedUnitNames`, auto-redirected non-admins off `Admin & Users` tab, hid `Update request` on `Withdrawn` items, and added `Clear all filters` empty-state CTA.

- [x] **Hardened `firestore.rules` (`request-tracker` DB):** Authored & verified via `firestore-rules-author` subagent with `isAuthorizedPortalUser()` (requiring verified email + `@vitara.ag`/`@sommalife.com` or explicit `rtRole` claim), strict zero client writes (`if false`), and query-aligned `limit()` compatibility.
- [x] **Firebase AI Logic, Connected Tools & Automation Engine (`AI & Tools` Hub):**
  - [x] Integrated `firebase/ai` (`getAI`, `getGenerativeModel`, `GoogleAIBackend`, `VertexAIBackend`, `Schema` in `src/lib/firebaseAi.ts`) supporting `gemini-2.5-flash`, `gemini-2.5-pro`, and `gemini-2.5-flash-lite`, plus backend Vertex AI (`us-central1`) -> Gemini Developer API -> deterministic `vitara-alignment-v1` fallback chain in `functions/src/aiEngine.ts`.
  - [x] Added interactive Firebase AI workflows across the UI: **Auto-draft Request** from rough idea or pasted Google Chat message (`SubmitRequestModal`), **Draft PRD with AI** (`RequestsTab`), **AI Structure Notes** for roadmap ingestion (`ProductHubTab`), and **Weekly Executive Digest** (`IntakeTab`).
  - [x] Built **Connected Tools** dispatcher (`functions/src/automations.ts`) with SSRF-safe HTTPS URL validation (`validateConnectorWebhookUrl`), masked public config + write-only server secrets, and event formatting for **Google Chat** (Cards v2 outbound + `vrpGoogleChatWebhook` inbound bot), **Google Sheets** Apps Script sync, **Slack**, **Microsoft Teams**, and **HMAC-SHA256 generic webhooks** (Zapier/Make/n8n/ClickUp).
  - [x] Added **Excel (`.xlsx` / `.csv`)** 4-sheet styled workbook export & bulk import (up to 50 rows per import) via lazy-loaded `exceljs` (`src/domain/excelUtils.ts`) with formula-injection protection (`sanitizeSpreadsheetValue`, `sanitizeCsvCell`) and `vrpBulkImportRequests`.
  - [x] Added direct **Google Docs** import (`vrpImportGoogleDoc`) to ingest shared Google Docs into Company Vision, PRDs, or Roadmap lanes, plus **Automation Sweeps** (`vrpRunAutomationSweep` + scheduled weekly Monday 09:00 `vrpScheduledStalenessSweep` via `onSchedule`) and real-time delivery logs (`automation_logs`).
- [x] **Interactive Tutorial Screens & Role-Based Onboarding System:**
  - [x] Added [src/domain/onboarding.ts](src/domain/onboarding.ts) with 6 interactive Vitara tutorial screens (`TUTORIAL_SLIDES`), role-specific tips and 4-step checklists (`getOnboardingChecklist`) for `employee`, `unit_lead`, `admin`, and `super_admin`, plus SSR-safe `localStorage` persistence (`vrp_onboarding_v1`) and progress tracking.
  - [x] Built [OnboardingModal.tsx](src/components/OnboardingModal.tsx) (`6`-screen showcase on `ModalFrame` with deep-pine visual previews, `ArrowLeft`/`ArrowRight` navigation, role tips, one-click workspace action buttons, slide dots, and skip/restore controls) and [OnboardingChecklist.tsx](src/components/OnboardingChecklist.tsx) (collapsible 4-step checklist bar with automatic step completion as users interact).
  - [x] Wired first-visit auto-launch, persistent `?` header launcher, and `Take a 60-sec portal tour` sidebar CTA across [PortalShell.tsx](src/components/PortalShell.tsx) and [RequestsTab.tsx](src/components/RequestsTab.tsx).

## Pending (Post-Deploy Manual Actions)
- [ ] **Enable Firebase AI Logic (`treesyt-3bac7`):** Open [Firebase Console → AI Logic](https://console.firebase.google.com/project/treesyt-3bac7/ailogic) and click **Get started** to enable the Gemini Developer API / Vertex AI Gemini API for client-side `firebase/ai` calls.
- [ ] **Firebase Auth Authorized Domains (CRITICAL for Live Google Sign-In):** In [Firebase Console → Authentication Settings](https://console.firebase.google.com/project/treesyt-3bac7/authentication/settings), add `vitararequestportal.web.app` and `vitararequestportal.firebaseapp.com`.
- [ ] Optional: configure `GEMINI_API_KEY` secret on `treesyt-3bac7` if you prefer Gemini Developer API fallback alongside Vertex AI IAM on Cloud Functions.
