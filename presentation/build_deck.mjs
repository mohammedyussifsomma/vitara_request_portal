import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9347;
const ROOT = path.resolve('.');
const PRES_DIR = path.join(ROOT, 'presentation');
const SHOT_DIR = path.join(PRES_DIR, 'screenshots');
const SLIDE_DIR = path.join(PRES_DIR, 'slides');
const HTML_PATH = path.join(PRES_DIR, 'vitara-stakeholder-deck.html');
const USER_DATA_DIR = `/tmp/vrp_deck_chrome_${Date.now()}`;

fs.mkdirSync(SLIDE_DIR, { recursive: true });
fs.mkdirSync(USER_DATA_DIR, { recursive: true });

function dataUri(filePath) {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).slice(1).toLowerCase() || 'png';
  return `data:image/${ext};base64,${buf.toString('base64')}`;
}

const BRAND = {
  icon: dataUri(path.join(ROOT, 'public/brand/vitara-app-icon.png')),
  wordmarkLight: dataUri(path.join(ROOT, 'public/brand/vitara-wordmark-light.png')),
  wordmarkGreen: dataUri(path.join(ROOT, 'public/brand/vitara-wordmark-green.png')),
  vMint: dataUri(path.join(ROOT, 'public/brand/vitara-v-mint.png')),
  vLight: dataUri(path.join(ROOT, 'public/brand/vitara-v-light.png')),
};

const SHOTS = {
  prodAuth: dataUri(path.join(SHOT_DIR, '01_prod_auth.png')),
  onboarding: dataUri(path.join(SHOT_DIR, '02_onboarding.png')),
  cards: dataUri(path.join(SHOT_DIR, '03_requests_cards.png')),
  charts: dataUri(path.join(SHOT_DIR, '04a_requests_charts.png')),
  table: dataUri(path.join(SHOT_DIR, '04b_requests_table.png')),
  details: dataUri(path.join(SHOT_DIR, '05_request_details.png')),
  submit: dataUri(path.join(SHOT_DIR, '06_submit_modal.png')),
  update: dataUri(path.join(SHOT_DIR, '07_update_modal.png')),
  notifications: dataUri(path.join(SHOT_DIR, '08_notifications.png')),
  chatbot: dataUri(path.join(SHOT_DIR, '09_chatbot.png')),
  vision: dataUri(path.join(SHOT_DIR, '10_vision.png')),
  productHub: dataUri(path.join(SHOT_DIR, '11_product_hub.png')),
  fieldIssues: dataUri(path.join(SHOT_DIR, '12_field_issues.png')),
  googleForms: dataUri(path.join(SHOT_DIR, '13a_google_forms.png')),
  connectors: dataUri(path.join(SHOT_DIR, '13b_connectors.png')),
  adminUsers: dataUri(path.join(SHOT_DIR, '14_admin_users.png')),
  frenchCi: dataUri(path.join(SHOT_DIR, '15a_french_ci.png')),
  darkTheme: dataUri(path.join(SHOT_DIR, '15b_dark_theme.png')),
  mobile: dataUri(path.join(SHOT_DIR, '15c_mobile.png')),
};

function chromeBar(label) {
  return `<div class="browser-bar">
    <div class="dots"><span></span><span></span><span></span></div>
    <div class="url-pill">${label}</div>
  </div>`;
}

function splitSlide({
  num,
  eyebrow,
  title,
  subtitle,
  bullets,
  shotSrc,
  urlLabel,
  flip = false,
  tagChips = [],
}) {
  const copyCol = `
    <div class="copy-col">
      <div class="eyebrow">${String(num).padStart(2, '0')} / 18 &middot; ${eyebrow}</div>
      <h2 class="slide-title">${title}</h2>
      <p class="slide-sub">${subtitle}</p>
      <ul class="bullet-list">
        ${bullets
          .map(
            ([lead, desc]) =>
              `<li><span class="b-dot"></span><div><strong>${lead}:</strong> ${desc}</div></li>`
          )
          .join('')}
      </ul>
      ${
        tagChips.length
          ? `<div class="chip-row">${tagChips
              .map((c) => `<span class="meta-chip">${c}</span>`)
              .join('')}</div>`
          : ''
      }
    </div>`;

  const mediaCol = `
    <div class="media-col">
      <div class="browser-frame">
        ${chromeBar(urlLabel)}
        <div class="shot-wrap">
          <img src="${shotSrc}" alt="${title}" />
        </div>
      </div>
    </div>`;

  return `
    <section class="slide light-slide">
      <div class="slide-topbar">
        <div class="tb-brand">
          <img src="${BRAND.icon}" alt="Vitara" class="tb-icon" />
          <img src="${BRAND.wordmarkGreen}" alt="VITARA" class="tb-wordmark" />
          <span class="tb-divider"></span>
          <span class="tb-portal">VitaraRequestPortal</span>
        </div>
        <div class="tb-right">Stakeholder Product Walkthrough &middot; ${String(num).padStart(2, '0')} / 18</div>
      </div>
      <div class="split-grid ${flip ? 'flipped' : ''}">
        ${flip ? mediaCol + copyCol : copyCol + mediaCol}
      </div>
      <div class="slide-footer">
        <span>vitara.ag &middot; Confidential Executive Briefing</span>
        <span>${eyebrow}</span>
      </div>
    </section>`;
}

const slides = [
  // SLIDE 01: COVER
  `
  <section class="slide hero-slide">
    <div class="hero-glow"></div>
    <div class="hero-watermark"><img src="${BRAND.vMint}" alt="" /></div>
    <div class="hero-top">
      <div class="hero-brand-pill">
        <img src="${BRAND.icon}" alt="Vitara" class="hero-icon" />
        <img src="${BRAND.wordmarkLight}" alt="VITARA" class="hero-wordmark" />
      </div>
      <div class="hero-badge">A–Z Stakeholder Presentation &middot; Production &amp; Staging Live</div>
    </div>
    <div class="hero-center">
      <div class="hero-eyebrow">INTERNAL PRODUCT &amp; OPERATIONS PORTAL</div>
      <h1 class="hero-title">VitaraRequestPortal</h1>
      <p class="hero-subtitle">One honest home for every request across Vitara — uniting employee ideas, Google Form intake, AI alignment scoring, Unit Lead confirmations, and Roadmap delivery.</p>
      <div class="hero-metrics">
        <div class="hm-card"><div class="hm-num">100%</div><div class="hm-lbl">Request Transparency</div></div>
        <div class="hm-card"><div class="hm-num">AI 0–100</div><div class="hm-lbl">Auto Vision Scoring</div></div>
        <div class="hm-card"><div class="hm-num">8 Stages</div><div class="hm-lbl">Honest Timing Tracking</div></div>
        <div class="hm-card"><div class="hm-num">10 Locales</div><div class="hm-lbl">EN &amp; West Africa French</div></div>
      </div>
    </div>
    <div class="hero-bottom">
      <span>Production: <strong>vitararequestportal.web.app</strong></span>
      <span>Staging Sandbox: <strong>vitararequestportal-staging.web.app</strong></span>
    </div>
  </section>`,

  // SLIDE 02: PROBLEM & 4 STRATEGIC PILLARS
  `
  <section class="slide light-slide">
    <div class="slide-topbar">
      <div class="tb-brand">
        <img src="${BRAND.icon}" alt="Vitara" class="tb-icon" />
        <img src="${BRAND.wordmarkGreen}" alt="VITARA" class="tb-wordmark" />
        <span class="tb-divider"></span>
        <span class="tb-portal">VitaraRequestPortal</span>
      </div>
      <div class="tb-right">Stakeholder Product Walkthrough &middot; 02 / 18</div>
    </div>
    <div class="overview-wrap">
      <div class="overview-head">
        <div class="eyebrow">02 / 18 &middot; WHY WE BUILT IT</div>
        <h2 class="slide-title">From Scattered Messages to One Shared Source of Truth</h2>
      </div>
      <div class="ba-row">
        <div class="ba-card ba-before">
          <div class="ba-tag">BEFORE</div>
          <h3>Disconnected Chats &amp; Guesswork</h3>
          <ul>
            <li>Feature requests lost across WhatsApp, Google Chat, spreadsheets, and verbal handoffs</li>
            <li>No shared visibility into whether a request is reviewed, planned, or waiting on another unit</li>
            <li>Silent slips when target quarters pass with zero status updates or owners</li>
          </ul>
        </div>
        <div class="ba-card ba-after">
          <div class="ba-tag tag-green">WITH VITARA REQUEST PORTAL</div>
          <h3>Calm, Honest &amp; Connected Execution</h3>
          <ul>
            <li>Every Google Form, portal, chat, and Excel request receives a permanent tracked ID (<strong>REQ-XXX</strong>)</li>
            <li>Provisional estimates never disguise themselves as firm delivery dates</li>
            <li>AI aligns submissions to Vitara’s Vision, notifies Unit Leads automatically, and syncs live tools</li>
          </ul>
        </div>
      </div>
      <div class="pillars-row">
        <div class="pillar-card"><div class="p-num">01</div><h4>Zero Black Holes</h4><p>Every requester sees exact status, next review date, and audit history.</p></div>
        <div class="pillar-card"><div class="p-num">02</div><h4>Honest Timing Signals</h4><p>Automatic “Needs an update” flags whenever estimates pass unconfirmed.</p></div>
        <div class="pillar-card"><div class="p-num">03</div><h4>AI Strategy Engine</h4><p>Instant alignment scoring, unit detection, and compliance screening.</p></div>
        <div class="pillar-card"><div class="p-num">04</div><h4>Isolated &amp; Safe</h4><p>Dedicated databases leave existing TreeSyt apps completely untouched.</p></div>
      </div>
    </div>
    <div class="slide-footer"><span>vitara.ag &middot; Confidential Executive Briefing</span><span>STRATEGIC PILLARS</span></div>
  </section>`,

  // SLIDE 03: SECURE ACCESS & GOVERNANCE
  splitSlide({
    num: 3,
    eyebrow: 'VERIFIED ACCESS & SECURITY',
    title: 'Enterprise-Grade Sign-In & Role Protection',
    subtitle: 'Strict organization access keeps Vitara requests protected while tailoring every workspace to user roles.',
    bullets: [
      ['Verified Organization Domains', 'Google Sign-In and verified work email login restricted to @vitara.ag and @sommalife.com plus invited external collaborators.'],
      ['Self-Service Recovery', 'Built-in “Forgot password?” reset flow and clean French/English sign-in screens on desktop and mobile.'],
      ['Four Clear Portal Roles', 'Employee, Unit Lead, Product Admin, and protected Primary Super Admin permissions enforced both in UI and server rules.'],
      ['Confidential Isolation', 'Sensitive “Restricted” requests are masked from external webhooks, chat lookups, AI digests, and unauthorized watchers.'],
    ],
    shotSrc: SHOTS.prodAuth,
    urlLabel: 'https://vitararequestportal.web.app',
    tagChips: ['Verified @vitara.ag Auth', 'Zero Client Writes', 'Confidential Mode'],
  }),

  // SLIDE 04: GUIDED ONBOARDING & HOVER HELP
  splitSlide({
    num: 4,
    eyebrow: 'ZERO-JARGON ONBOARDING',
    title: '6-Screen Interactive Tour & Contextual Help',
    subtitle: 'Every colleague can start using the portal in under 60 seconds with zero technical training.',
    bullets: [
      ['Role-Aware Welcome Tour', 'Auto-launches on first visit with keyboard-accessible slides tailored to Employee, Unit Lead, or Admin workflows.'],
      ['Interactive 4-Step Checklist', 'Collapsible progress bar marks steps complete automatically as team members explore Requests, Vision, and Tools.'],
      ['Hover & Tap Explanations', 'Every status pill, AI score, and metric carries a plain-language tooltip explaining what it means for daily work.'],
      ['Zero Technical Jargon', 'Written cleanly for field ops, finance, logistics, and leadership — no developer acronyms anywhere in the UI.'],
    ],
    shotSrc: SHOTS.onboarding,
    urlLabel: 'https://vitararequestportal-staging.web.app — Onboarding Tour',
    flip: true,
    tagChips: ['6-Screen Tour', 'Auto Checklist', 'Plain-Language Tooltips'],
  }),

  // SLIDE 05: REQUESTS WORKSPACE CARDS & FILTERS
  splitSlide({
    num: 5,
    eyebrow: 'REQUESTS WORKSPACE',
    title: 'Instant Search, Team Filters & Pastel Status Cards',
    subtitle: 'Find any request in seconds by team, lifecycle stage, timing promise, compliance flag, or personal watchlist.',
    bullets: [
      ['3-Column Scannable Grid', 'Equal-height pastel cards show Request ID, submission date, team, owner, AI score ring, unit checks, and honest timing.'],
      ['Smart Operational Signals', 'One-click filters for “Needs an update”, “Unit Lead check”, “Compliance flag”, “Watching”, and “My requests”.'],
      ['Cross-Unit Team Filter', 'Filtering by Finance or Logistics shows both owned requests and cross-team requests impacting that unit.'],
      ['AI Score Range Slider', 'Quickly surface top strategic priorities directly from the top command bar.'],
    ],
    shotSrc: SHOTS.cards,
    urlLabel: 'https://vitararequestportal-staging.web.app — Cards Workspace',
    tagChips: ['Real-Time Filters', 'Watchlist Bookmarks', 'AI Score Range'],
  }),

  // SLIDE 06: EXECUTIVE CHARTS, LIFECYCLE & TABLE VIEW
  `
  <section class="slide light-slide">
    <div class="slide-topbar">
      <div class="tb-brand">
        <img src="${BRAND.icon}" alt="Vitara" class="tb-icon" />
        <img src="${BRAND.wordmarkGreen}" alt="VITARA" class="tb-wordmark" />
        <span class="tb-divider"></span>
        <span class="tb-portal">VitaraRequestPortal</span>
      </div>
      <div class="tb-right">Stakeholder Product Walkthrough &middot; 06 / 18</div>
    </div>
    <div class="dual-layout">
      <div class="dual-header">
        <div>
          <div class="eyebrow">06 / 18 &middot; PORTFOLIO ANALYTICS &amp; TABLE VIEW</div>
          <h2 class="slide-title">Interactive Journey Diagrams, Health Charts &amp; Structured Tables</h2>
        </div>
        <div class="dual-sub">Click any stage in the 8-stage Request Journey, hover status donut segments, switch between Cards and Table view, or export filtered CSV / 4-sheet Excel workbooks.</div>
      </div>
      <div class="dual-frames">
        <div class="browser-frame frame-main">
          ${chromeBar('Interactive Charts & 8-Stage Journey Diagram')}
          <div class="shot-wrap"><img src="${SHOTS.charts}" alt="Charts and Journey" /></div>
        </div>
        <div class="browser-frame frame-side">
          ${chromeBar('Structured Table View & Filtered Exports')}
          <div class="shot-wrap"><img src="${SHOTS.table}" alt="Table View" /></div>
        </div>
      </div>
    </div>
    <div class="slide-footer"><span>vitara.ag &middot; Confidential Executive Briefing</span><span>ANALYTICS &amp; REPORTING</span></div>
  </section>`,

  // SLIDE 07: REQUEST DETAILS, AUDIT & DEEP LINKS
  splitSlide({
    num: 7,
    eyebrow: 'TRANSPARENCY & ACCOUNTABILITY',
    title: 'Complete Request History, Deep-Links & Watchers',
    subtitle: 'Every decision, timing shift, linked Product Spec, and unit confirmation lives inside one shareable link.',
    bullets: [
      ['Shareable Permanent Links', 'Open any request directly via URL (?req=REQ-104) from Google Chat alerts, notifications, or emails.'],
      ['4-Criterion AI Breakdown', 'See why a request scored 83/100 across Vision alignment, operational urgency, feasibility, and safety checks.'],
      ['Unit Lead Impact Grid', 'Side-by-side status for every impacted unit — with inline Confirm or Flag controls right inside the modal.'],
      ['Immutable Activity Timeline', 'Logs who changed status, timing, roadmap links, or visibility and exactly why — notify watchers on every change.'],
    ],
    shotSrc: SHOTS.details,
    urlLabel: 'https://vitararequestportal-staging.web.app/?req=REQ-104',
    flip: true,
    tagChips: ['Deep-Linkable', 'Audit History', 'One-Click Watch'],
  }),

  // SLIDE 08: SMART SUBMISSION & AI AUTO-DRAFT
  splitSlide({
    num: 8,
    eyebrow: 'EFFORTLESS SUBMISSION',
    title: 'Submit with Live AI Drafting & Auto-Scoring',
    subtitle: 'Colleagues describe what hurts in plain words; Vitara AI structures, scores, and routes the request instantly.',
    bullets: [
      ['AI Rough-Note Auto-Fill', 'Paste a rough idea or chat message and click Auto-fill to populate a clear title, problem statement, team, and priority.'],
      ['Auto Unit & Safety Detection', 'Automatically recommends impacted units and flags requests touching financial controls or personal details.'],
      ['Visibility Controls', 'Default team-wide transparency or Confidential “Restricted” mode for sensitive approvals.'],
      ['Instant Tracking ID', 'Submits atomically with a permanent REQ number and adds the requester as a watcher automatically.'],
    ],
    shotSrc: SHOTS.submit,
    urlLabel: 'Submit New Request & AI Auto-Draft',
    tagChips: ['Gemini AI Auto-Fill', 'Compliance Guardrails', 'Auto Unit Routing'],
  }),

  // SLIDE 09: HONEST TRIAGE & UPDATE GOVERNANCE
  splitSlide({
    num: 9,
    eyebrow: 'PRODUCT GOVERNANCE',
    title: 'Honest Timing Commitments & Closed-State Rules',
    subtitle: 'Strict server-enforced workflow guarantees honest communication at every stage of delivery.',
    bullets: [
      ['3 Explicit Timing Modes', 'Choose “Not estimated”, “Provisional estimate” (with automatic expiry tracking), or “Committed date” anchored to sprints.'],
      ['Mandatory Explanation Log', 'Admins cannot change status, timing, or roadmap links without writing a plain-language reason sent to watchers.'],
      ['Roadmap & Spec Linking', 'Link any request directly to quarterly Roadmap milestones and Product Specs from the same panel.'],
      ['Clean Terminal Safeguards', 'Declined and Withdrawn requests lock cleanly against re-scoring or stale alerts; Done items clear pending review noise.'],
    ],
    shotSrc: SHOTS.update,
    urlLabel: 'Honest Status, Timing & Roadmap Update Modal',
    flip: true,
    tagChips: ['Provisional vs Committed', 'Mandatory Audit Reason', 'Closed-State Locks'],
  }),

  // SLIDE 10: UNIT LEAD IMPACT CHECKS & NOTIFICATIONS
  splitSlide({
    num: 10,
    eyebrow: 'CROSS-UNIT COLLABORATION',
    title: 'Unit Lead Confirmations & Real-Time Alerts',
    subtitle: 'When Finance, Logistics, Ops, BD, or Engineering are impacted, their leads are alerted immediately — never surprised after launch.',
    bullets: [
      ['Targeted Unit Notifications', 'Impact alerts route strictly to Unit Leads of affected departments — excluding self-notifications.'],
      ['Confirm or Flag Concerns', 'Unit Leads approve impact or raise specific blockers directly from the alert or Request Details panel.'],
      ['Watcher Evolution Feed', 'Any employee watching a request gets real-time updates when timing, status, or roadmap commitment shifts.'],
      ['Smart Unread Filters', 'Filter cleanly by All, Unread, Unit Lead Checks, or Watched Updates with one-click deep navigation.'],
    ],
    shotSrc: SHOTS.notifications,
    urlLabel: 'Unit Lead Checks & Watched Request Alerts',
    tagChips: ['Unit Impact Sign-Off', 'Watcher Feeds', 'Zero Self-Alert Noise'],
  }),

  // SLIDE 11: BUILT-IN AI ASSISTANT CHATBOT
  splitSlide({
    num: 11,
    eyebrow: 'CONVERSATIONAL AI',
    title: 'Built-In Vitara Assistant — 14 Live Portal Actions',
    subtitle: 'Users describe their problem in plain English or French and the assistant drafts, scores, and creates the request right inside chat.',
    bullets: [
      ['Conversational Request Drafting', 'Generates an editable draft card inside chat showing AI score, team, priority, and affected units before creation.'],
      ['Smart Search & Portfolio Insights', 'Ask “Show open requests that need an update”, filter by status or team, or summarize active company priorities.'],
      ['Role-Gated Built-In Tools', 'Product Admins can draft Specs and rank sprint candidates; Super Admins can list or test connected integrations.'],
      ['Full French & English Intelligence', 'Understands bilingual prompts, prevents accidental edits loss, and stops duplicate submissions after creation.'],
    ],
    shotSrc: SHOTS.chatbot,
    urlLabel: 'Vitara AI Assistant — Live Interactive Draft Card',
    flip: true,
    tagChips: ['14 Built-In Actions', 'Editable Chat Drafts', 'EN & FR Fluent'],
  }),

  // SLIDE 12: COMPANY VISION & WEIGHTED PRIORITIES
  splitSlide({
    num: 12,
    eyebrow: 'STRATEGIC ALIGNMENT',
    title: 'Company Vision & Weighted Quarterly Priorities',
    subtitle: 'Leadership publishes the quarterly Vision and weights once — powering every AI alignment score across the company.',
    bullets: [
      ['Published North Star', 'Every employee sees Vitara’s active cycle focus, vision statement, and operational priorities in plain view.'],
      ['100% Weighted Priorities', 'Weighted focus areas (e.g., 35% Inventory Integrity, 30% Finance Reconciliation) enforce balanced scoring totals.'],
      ['Live Demand Telemetry', 'Horizontal alignment bars instantly visualize how many incoming requests support each strategic goal.'],
      ['Live Rescoring Sync', 'Updating company priorities immediately guides subsequent submissions and Admin rescores.'],
    ],
    shotSrc: SHOTS.vision,
    urlLabel: 'Company Vision & Weighted Priorities',
    tagChips: ['100% Weight Rule', 'Demand per Priority', 'Live Strategy Sync'],
  }),

  // SLIDE 13: PRODUCT HUB
  splitSlide({
    num: 13,
    eyebrow: 'PRODUCT HUB',
    title: 'Product Specs, Roadmap Import & Sprint Framework',
    subtitle: 'Bridge everyday team requests straight into structured Specs, multi-quarter Roadmaps, and objective sprint planning.',
    bullets: [
      ['Central Product Specs Bucket', 'Create, edit, link requests, and auto-draft structured specifications with clear ownership and status tags.'],
      ['Existing Roadmap Ingestion', 'Paste notes, Markdown, CSV, or import Google Docs to organize quarterly commitments across product pillars.'],
      ['Weighted Decision Framework', 'Customize sprint capacity points and weighted scoring criteria (must sum to 100%) for transparent planning.'],
      ['Ranked Sprint Candidates', 'Automatically ranks Backlog & Planned items against the active framework so committees focus on highest impact.'],
    ],
    shotSrc: SHOTS.productHub,
    urlLabel: 'Product Hub — Specs, Roadmap & Sprint Ranking',
    flip: true,
    tagChips: ['Product Specs', 'Roadmap Import', 'Sprint Candidate Ranking'],
  }),

  // SLIDE 14: FIELD ISSUES & STORAGE ANALYTICS
  splitSlide({
    num: 14,
    eyebrow: 'FIELD INTELLIGENCE',
    title: 'TreeSyt Mobile Field Issues & Screenshot Analytics',
    subtitle: 'Bring mobile field error reports, connection bottlenecks, and uploaded screenshots together — strictly read-only.',
    bullets: [
      ['Zero Impact Read-Only Bridge', 'Reads TreeSyt mobile report & storage metadata safely without ever modifying mobile app production records.'],
      ['14-Day Velocity & Root-Cause Groups', 'Combines user reports and connection errors into stacked daily charts and plain-language service-area clusters.'],
      ['Media & Screenshot Inspection', 'Preview uploaded field screenshots and logs in an accessible lightbox to accelerate triage.'],
      ['One-Click Promote to Request', 'Turn recurring field pain points directly into scored, tracked Product Requests in one click.'],
    ],
    shotSrc: SHOTS.fieldIssues,
    urlLabel: 'TreeSyt Mobile Field Issues — Read-Only Analytics',
    tagChips: ['Strictly Read-Only', 'Storage Screenshot Viewer', '1-Click Promote'],
  }),

  // SLIDE 15: GOOGLE FORM & CONNECTED TOOLS AUTOMATION
  `
  <section class="slide light-slide">
    <div class="slide-topbar">
      <div class="tb-brand">
        <img src="${BRAND.icon}" alt="Vitara" class="tb-icon" />
        <img src="${BRAND.wordmarkGreen}" alt="VITARA" class="tb-wordmark" />
        <span class="tb-divider"></span>
        <span class="tb-portal">VitaraRequestPortal</span>
      </div>
      <div class="tb-right">Stakeholder Product Walkthrough &middot; 15 / 18</div>
    </div>
    <div class="dual-layout">
      <div class="dual-header">
        <div>
          <div class="eyebrow">15 / 18 &middot; CONNECTED TOOLS &amp; AUTOMATION</div>
          <h2 class="slide-title">Real Google Form Sync, Chat Bots, Sheets, Excel &amp; Weekly Checks</h2>
        </div>
        <div class="dual-sub">Connected to your live TREESYT FEATURE REQUEST form with question-title mapping, historical backfill, Google Chat cards, Google Sheets 302-safe sync, Excel import/export, Google Docs ingestion, and Monday 9:00 AM automated staleness checks.</div>
      </div>
      <div class="dual-frames">
        <div class="browser-frame frame-main">
          ${chromeBar('TREESYT Feature Request Google Form Bridge & 3-Step Script')}
          <div class="shot-wrap"><img src="${SHOTS.googleForms}" alt="Google Forms Integration" /></div>
        </div>
        <div class="browser-frame frame-side">
          ${chromeBar('Connected Tools: Google Chat, Sheets, Slack & Teams')}
          <div class="shot-wrap"><img src="${SHOTS.connectors}" alt="Connected Tools" /></div>
        </div>
      </div>
    </div>
    <div class="slide-footer"><span>vitara.ag &middot; Confidential Executive Briefing</span><span>END-TO-END AUTOMATION</span></div>
  </section>`,

  // SLIDE 16: ADMIN, SUPER ADMINS & PRE-SIGN-IN INVITES
  splitSlide({
    num: 16,
    eyebrow: 'ADMIN & ACCESS CONTROL',
    title: 'Super Admins, Pre-Sign-In Invites & Granular Permissions',
    subtitle: 'Full governance for leadership — assign admins, unit leads, and custom module visibility before users even log in once.',
    bullets: [
      ['Configured Leadership Super Admins', 'Mohammed Yussif (protected Primary Super Admin), Francisca, Benjamin, and Douglas provisioned automatically.'],
      ['Pre-Assign Before First Sign-In', 'Assign any role or unit lead by email ahead of time; access activates automatically on their first verified login.'],
      ['6 Granular Module Permissions', 'Control exactly which non-admins can view Vision, Product Hub, Field Issues, AI Tools, Promote issues, or Export data.'],
      ['Immediate Access Revocation', 'Role demotions or permission removals immediately refresh claims and revoke active sessions server-side.'],
    ],
    shotSrc: SHOTS.adminUsers,
    urlLabel: 'Admin, Roles & Pre-Assigned Invites',
    tagChips: ['4 Super Admins Ready', 'Pre-Sign-In Invites', '6 Module Permissions'],
  }),

  // SLIDE 17: WEST AFRICA FRENCH, THEMES & MOBILE UX
  `
  <section class="slide light-slide">
    <div class="slide-topbar">
      <div class="tb-brand">
        <img src="${BRAND.icon}" alt="Vitara" class="tb-icon" />
        <img src="${BRAND.wordmarkGreen}" alt="VITARA" class="tb-wordmark" />
        <span class="tb-divider"></span>
        <span class="tb-portal">VitaraRequestPortal</span>
      </div>
      <div class="tb-right">Stakeholder Product Walkthrough &middot; 17 / 18</div>
    </div>
    <div class="tri-layout">
      <div class="tri-head">
        <div class="eyebrow">17 / 18 &middot; REGIONAL EXCELLENCE, THEMES &amp; MOBILE</div>
        <h2 class="slide-title">Built for West Africa: 10 Locales, 3 Green Themes &amp; Mobile Ready</h2>
        <p class="tri-sub">Complete French &amp; English localization across Benin, Burkina Faso, C&ocirc;te d&rsquo;Ivoire, Guinea, Mali, Niger, Senegal, Togo &amp; International — with local West African timezones, semicolon (;) French Excel CSV compatibility, 3 WCAG AA green themes, and responsive mobile layouts.</p>
      </div>
      <div class="tri-stage">
        <div class="tri-left">
          <div class="browser-frame tri-card">
            ${chromeBar('Français — Côte d’Ivoire (fr-CI · GMT) Full Localization')}
            <div class="shot-wrap"><img src="${SHOTS.frenchCi}" alt="French Ivory Coast UI" /></div>
          </div>
          <div class="browser-frame tri-card">
            ${chromeBar('Deep Forest Dark Theme (WCAG AA High Contrast)')}
            <div class="shot-wrap"><img src="${SHOTS.darkTheme}" alt="Deep Forest Dark Theme" /></div>
          </div>
        </div>
        <div class="phone-wrap">
          <div class="phone-bezel">
            <div class="phone-notch"></div>
            <img src="${SHOTS.mobile}" alt="Mobile Responsive View" />
          </div>
          <div class="phone-caption">390px Field Mobile Ready</div>
        </div>
      </div>
    </div>
    <div class="slide-footer"><span>vitara.ag &middot; Confidential Executive Briefing</span><span>WEST AFRICA I18N &amp; ACCESSIBILITY</span></div>
  </section>`,

  // SLIDE 18: ARCHITECTURE, STAGING DEMO & LAUNCH READINESS
  `
  <section class="slide hero-slide">
    <div class="hero-glow"></div>
    <div class="hero-watermark"><img src="${BRAND.vMint}" alt="" /></div>
    <div class="hero-top">
      <div class="hero-brand-pill">
        <img src="${BRAND.icon}" alt="Vitara" class="hero-icon" />
        <img src="${BRAND.wordmarkLight}" alt="VITARA" class="hero-wordmark" />
      </div>
      <div class="hero-badge">Verified Ready for Stakeholder UAT &amp; Production Rollout</div>
    </div>
    <div class="closing-wrap">
      <div class="hero-eyebrow">DUAL-ENVIRONMENT ARCHITECTURE &amp; NEXT STEPS</div>
      <h2 class="closing-title">Two Isolated Environments. Zero Risk to Existing Systems.</h2>
      <div class="env-grid">
        <div class="env-card">
          <div class="env-tag">STAGING &amp; TESTER SANDBOX</div>
          <h3>vitararequestportal-staging.web.app</h3>
          <ul>
            <li>Instant 1-click Dummy Test Login across Employee, Unit Lead, Custom Tester, Product Admin &amp; Super Admin</li>
            <li>Complete dummy dataset across all 16 requests, Vision, Specs, Roadmap, Notifications &amp; Field Issues</li>
            <li>Isolated <code>request-tracker-staging</code> database — experiment freely with zero production impact</li>
          </ul>
        </div>
        <div class="env-card env-prod">
          <div class="env-tag tag-bright">LIVE PRODUCTION PORTAL</div>
          <h3>vitararequestportal.web.app</h3>
          <ul>
            <li>Verified @vitara.ag / @sommalife.com login only — all staging test accounts strictly compiled out</li>
            <li>Isolated <code>request-tracker</code> database &amp; <code>request-tracker</code> Cloud Functions (zero changes to TreeSyt apps)</li>
            <li>78/78 automated tests passing, strict CSP/HSTS headers &amp; zero console errors verified live</li>
          </ul>
        </div>
      </div>
      <div class="launch-steps">
        <div class="ls-item"><span>1</span><div class="ls-text">Sign in as Super Admin on Production &amp; open <strong>AI &amp; Tools &rarr; Google Forms</strong></div></div>
        <div class="ls-item"><span>2</span><div class="ls-text">Click <strong>Save Link</strong> &amp; <strong>Generate New Key</strong>, then paste script into TREESYT Google Form</div></div>
        <div class="ls-item"><span>3</span><div class="ls-text">Share <strong>vitararequestportal-staging.web.app</strong> for team UAT &amp; launch Production</div></div>
      </div>
    </div>
    <div class="hero-bottom">
      <span>Thank You &middot; <strong>VitaraRequestPortal</strong></span>
      <span>Primary Super Admin: <strong>mohammedyussif@vitara.ag</strong></span>
    </div>
  </section>`,
];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>VitaraRequestPortal — Stakeholder Presentation (A to Z)</title>
<style>
  :root {
    --pine-deep: #0b241b;
    --pine-rich: #113528;
    --emerald: #16a34a;
    --emerald-deep: #14532d;
    --mint: #86efac;
    --mint-soft: #e6f4ea;
    --ivory: #f6f8f6;
    --surface: #ffffff;
    --ink: #0f241c;
    --muted: #4b6358;
    --border: rgba(15, 36, 28, 0.11);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%;
    background: #071711;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: var(--ink);
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }
  .deck-stage {
    width: 100vw; height: 100vh;
    display: flex; align-items: center; justify-content: center;
    position: relative;
  }
  .slide {
    width: 1920px; height: 1080px;
    position: relative;
    overflow: hidden;
    display: none;
    flex-direction: column;
    justify-content: space-between;
    transform-origin: center center;
  }
  .slide.active { display: flex; }

  /* HERO / CLOSING DARK SLIDES */
  .hero-slide {
    background: radial-gradient(circle at 82% 20%, #1a4d3a 0%, #0d2a20 48%, #071912 100%);
    color: #f4faf5;
    padding: 58px 84px 48px;
  }
  .hero-glow {
    position: absolute; right: -160px; top: -140px;
    width: 760px; height: 760px; border-radius: 50%;
    background: radial-gradient(circle, rgba(74, 222, 128, 0.18), transparent 68%);
    pointer-events: none;
  }
  .hero-watermark {
    position: absolute; right: 70px; bottom: 60px;
    width: 440px; opacity: 0.08; pointer-events: none;
  }
  .hero-watermark img { width: 100%; display: block; }
  .hero-top {
    display: flex; align-items: center; justify-content: space-between;
    position: relative; z-index: 2;
  }
  .hero-brand-pill {
    display: inline-flex; align-items: center; gap: 16px;
  }
  .hero-icon { width: 52px; height: 52px; border-radius: 14px; box-shadow: 0 10px 28px rgba(0,0,0,0.35); }
  .hero-wordmark { height: 28px; object-fit: contain; }
  .hero-badge {
    border: 1px solid rgba(134, 239, 172, 0.35);
    background: rgba(255,255,255,0.06);
    color: #bef7d0;
    padding: 10px 22px; border-radius: 999px;
    font-size: 16px; font-weight: 600; letter-spacing: 0.03em;
  }
  .hero-center {
    position: relative; z-index: 2; max-width: 1420px;
    margin: auto 0;
  }
  .hero-eyebrow {
    font-size: 16px; font-weight: 700; letter-spacing: 0.18em;
    color: #74e39a; margin-bottom: 18px;
  }
  .hero-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 92px; font-weight: 600; line-height: 1.05;
    letter-spacing: -0.02em; color: #ffffff;
    margin-bottom: 24px;
  }
  .hero-subtitle {
    font-size: 29px; line-height: 1.45; color: rgba(236, 249, 240, 0.86);
    max-width: 1180px; margin-bottom: 52px; font-weight: 400;
  }
  .hero-metrics {
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 22px;
  }
  .hm-card {
    background: rgba(255,255,255,0.07);
    border: 1px solid rgba(134, 239, 172, 0.24);
    border-radius: 22px; padding: 26px 28px;
    backdrop-filter: blur(8px);
  }
  .hm-num {
    font-family: Georgia, serif; font-size: 38px; font-weight: 700;
    color: #86efac; margin-bottom: 6px;
  }
  .hm-lbl { font-size: 17px; color: rgba(240, 253, 244, 0.85); font-weight: 500; }
  .hero-bottom {
    position: relative; z-index: 2;
    display: flex; justify-content: space-between; align-items: center;
    padding-top: 24px; border-top: 1px solid rgba(255,255,255,0.12);
    font-size: 16px; color: rgba(236, 249, 240, 0.72);
  }
  .hero-bottom strong { color: #a7f3d0; }

  /* LIGHT EDITORIAL SLIDES */
  .light-slide {
    background: var(--ivory);
    padding: 36px 68px 32px;
  }
  .slide-topbar {
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 18px; border-bottom: 1px solid var(--border);
  }
  .tb-brand { display: flex; align-items: center; gap: 12px; }
  .tb-icon { width: 34px; height: 34px; border-radius: 9px; }
  .tb-wordmark { height: 20px; object-fit: contain; }
  .tb-divider { width: 1px; height: 18px; background: var(--border); margin: 0 4px; }
  .tb-portal { font-size: 15px; font-weight: 600; color: var(--pine-rich); }
  .tb-right { font-size: 14px; font-weight: 600; color: var(--muted); letter-spacing: 0.04em; }

  .slide-footer {
    display: flex; align-items: center; justify-content: space-between;
    padding-top: 14px; border-top: 1px solid var(--border);
    font-size: 13px; color: var(--muted); font-weight: 500; letter-spacing: 0.04em;
  }

  .eyebrow {
    font-size: 14px; font-weight: 700; letter-spacing: 0.14em;
    color: var(--emerald-deep); text-transform: uppercase;
    margin-bottom: 12px;
  }
  .slide-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 42px; font-weight: 600; line-height: 1.15;
    color: var(--ink); margin-bottom: 14px; letter-spacing: -0.015em;
  }
  .slide-sub {
    font-size: 20px; line-height: 1.48; color: var(--muted);
    margin-bottom: 26px;
  }

  /* SPLIT SCREENSHOT LAYOUT */
  .split-grid {
    flex: 1;
    display: grid;
    grid-template-columns: 0.74fr 1.26fr;
    gap: 44px;
    align-items: center;
    padding: 20px 0;
  }
  .split-grid.flipped { grid-template-columns: 1.26fr 0.74fr; }
  .copy-col { display: flex; flex-direction: column; justify-content: center; }
  .bullet-list { list-style: none; display: flex; flex-direction: column; gap: 16px; }
  .bullet-list li {
    display: flex; align-items: flex-start; gap: 14px;
    font-size: 18px; line-height: 1.48; color: #20392e;
    background: #ffffff;
    border: 1px solid rgba(17, 53, 40, 0.08);
    border-radius: 16px;
    padding: 15px 18px;
    box-shadow: 0 4px 14px rgba(13, 40, 31, 0.04);
  }
  .bullet-list li strong { color: var(--pine-deep); }
  .b-dot {
    width: 10px; height: 10px; border-radius: 50%;
    background: #16a34a; flex-shrink: 0; margin-top: 8px;
    box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.15);
  }
  .chip-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
  .meta-chip {
    font-size: 14px; font-weight: 600; color: var(--pine-rich);
    background: var(--mint-soft); border: 1px solid rgba(21, 128, 61, 0.25);
    padding: 7px 15px; border-radius: 999px;
  }

  .media-col {
    display: flex; align-items: center; justify-content: center;
    height: 100%;
  }
  .browser-frame {
    width: 100%;
    background: #ffffff;
    border-radius: 22px;
    border: 1px solid rgba(15, 36, 28, 0.14);
    box-shadow: 0 24px 60px rgba(11, 36, 27, 0.14);
    overflow: hidden;
    display: flex; flex-direction: column;
  }
  .browser-bar {
    height: 40px;
    background: #eef4ef;
    border-bottom: 1px solid rgba(15, 36, 28, 0.09);
    display: flex; align-items: center; justify-content: center;
    position: relative; padding: 0 18px;
  }
  .dots {
    position: absolute; left: 16px; display: flex; gap: 7px;
  }
  .dots span { width: 10px; height: 10px; border-radius: 50%; background: #c2d4c7; }
  .dots span:nth-child(1) { background: #ef4444; opacity: 0.72; }
  .dots span:nth-child(2) { background: #f59e0b; opacity: 0.78; }
  .dots span:nth-child(3) { background: #22c55e; opacity: 0.78; }
  .url-pill {
    font-size: 13px; font-weight: 600; color: #365044;
    background: #ffffff; border: 1px solid rgba(15, 36, 28, 0.08);
    padding: 4px 18px; border-radius: 999px;
    max-width: 72%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .shot-wrap {
    width: 100%;
    background: #ffffff;
    overflow: hidden;
    display: flex; align-items: center; justify-content: center;
  }
  .shot-wrap img {
    width: 100%; height: auto; display: block;
    object-fit: cover; object-position: top center;
  }
  .media-col .shot-wrap { max-height: 760px; }

  /* OVERVIEW SLIDE 02 */
  .overview-wrap {
    flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 26px; padding: 14px 0;
  }
  .overview-head .slide-title { font-size: 46px; margin-bottom: 0; }
  .ba-row { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }
  .ba-card {
    border-radius: 22px; padding: 28px 32px;
    border: 1px solid var(--border); background: #ffffff;
    box-shadow: 0 10px 28px rgba(13, 40, 31, 0.05);
  }
  .ba-after { background: linear-gradient(155deg, #ffffff 0%, #effaf2 100%); border-color: rgba(22, 163, 74, 0.28); }
  .ba-tag {
    display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.12em;
    padding: 5px 12px; border-radius: 999px; margin-bottom: 12px;
    background: #fee2e2; color: #991b1b;
  }
  .tag-green { background: #dcfce7; color: #166534; }
  .ba-card h3 { font-family: Georgia, serif; font-size: 27px; margin-bottom: 14px; color: var(--ink); }
  .ba-card ul { list-style: none; display: flex; flex-direction: column; gap: 11px; }
  .ba-card li { font-size: 18px; line-height: 1.45; color: #2b4539; padding-left: 20px; position: relative; }
  .ba-card li::before { content: "•"; position: absolute; left: 0; color: #16a34a; font-weight: 900; }
  .ba-before li::before { color: #dc2626; }
  .pillars-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 22px; }
  .pillar-card {
    background: #103326; color: #f2fbf4; border-radius: 20px; padding: 24px 24px;
    box-shadow: 0 14px 32px rgba(11, 36, 27, 0.12);
  }
  .p-num { font-size: 14px; font-weight: 700; color: #86efac; letter-spacing: 0.14em; margin-bottom: 8px; }
  .pillar-card h4 { font-family: Georgia, serif; font-size: 23px; margin-bottom: 8px; color: #ffffff; }
  .pillar-card p { font-size: 16px; line-height: 1.45; color: rgba(235, 250, 240, 0.82); }

  /* DUAL SHOWCASE SLIDES 06 & 15 */
  .dual-layout {
    flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 22px; padding: 10px 0;
  }
  .dual-header { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 36px; align-items: end; }
  .dual-header .slide-title { font-size: 38px; margin-bottom: 0; }
  .dual-sub { font-size: 18px; line-height: 1.48; color: var(--muted); padding-bottom: 4px; }
  .dual-frames { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; align-items: stretch; }
  .dual-frames .shot-wrap { height: 590px; align-items: flex-start; }

  /* TRI SHOWCASE SLIDE 17 */
  .tri-layout { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 20px; padding: 8px 0; }
  .tri-head .slide-title { font-size: 38px; margin-bottom: 8px; }
  .tri-sub { font-size: 18px; line-height: 1.45; color: var(--muted); max-width: 1580px; }
  .tri-stage {
    display: grid; grid-template-columns: 1.45fr 0.45fr; gap: 30px; align-items: center;
  }
  .tri-left { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
  .tri-card .shot-wrap { height: 470px; align-items: flex-start; }
  .phone-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; }
  .phone-bezel {
    width: 286px; height: 590px;
    background: #0d261c;
    border-radius: 38px; padding: 14px 12px 12px;
    border: 4px solid #1f4f3c;
    box-shadow: 0 26px 56px rgba(11, 36, 27, 0.25);
    overflow: hidden; position: relative; display: flex; flex-direction: column; align-items: center;
  }
  .phone-notch {
    width: 96px; height: 14px; border-radius: 999px; background: #071711;
    margin-bottom: 8px; flex-shrink: 0;
  }
  .phone-bezel img {
    width: 100%; height: 100%; object-fit: cover; object-position: top center;
    border-radius: 22px;
  }
  .phone-caption { font-size: 14px; font-weight: 700; color: var(--pine-rich); }

  /* CLOSING SLIDE 18 */
  .closing-wrap {
    position: relative; z-index: 2;
    margin: auto 0; display: flex; flex-direction: column; gap: 28px;
  }
  .closing-title {
    font-family: Georgia, serif; font-size: 54px; line-height: 1.1; color: #ffffff;
  }
  .env-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
  .env-card {
    background: rgba(255,255,255,0.07);
    border: 1px solid rgba(134, 239, 172, 0.25);
    border-radius: 24px; padding: 30px 34px;
  }
  .env-prod {
    background: rgba(22, 163, 74, 0.14);
    border-color: rgba(134, 239, 172, 0.55);
  }
  .env-tag {
    display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.14em;
    padding: 5px 14px; border-radius: 999px; margin-bottom: 14px;
    background: rgba(255,255,255,0.12); color: #d1fae5;
  }
  .tag-bright { background: #22c55e; color: #052e16; }
  .env-card h3 { font-family: Georgia, serif; font-size: 28px; color: #ffffff; margin-bottom: 14px; }
  .env-card ul { list-style: none; display: flex; flex-direction: column; gap: 11px; }
  .env-card li { font-size: 18px; line-height: 1.45; color: rgba(236, 249, 240, 0.88); padding-left: 20px; position: relative; }
  .env-card li::before { content: "✓"; position: absolute; left: 0; color: #86efac; font-weight: 800; }
  .env-card code {
    background: rgba(0,0,0,0.28); padding: 2px 8px; border-radius: 6px;
    font-family: ui-monospace, SFMono-Regular, monospace; font-size: 15px; color: #bbf7d0;
  }
  .launch-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
  .ls-item {
    display: flex; align-items: center; gap: 14px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.14);
    border-radius: 18px; padding: 18px 22px; font-size: 17px; line-height: 1.4; color: #ecfdf5;
  }
  .ls-item span {
    width: 34px; height: 34px; border-radius: 50%; flex-shrink: 0;
    background: #4ade80; color: #052e16; font-weight: 800;
    display: inline-flex; align-items: center; justify-content: center;
  }

  /* INTERACTIVE DECK NAV OVERLAY (hidden in exportSlide mode) */
  .deck-nav {
    position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%);
    display: flex; align-items: center; gap: 12px;
    background: rgba(11, 36, 27, 0.88); backdrop-filter: blur(8px);
    border: 1px solid rgba(134, 239, 172, 0.3);
    padding: 8px 16px; border-radius: 999px; z-index: 999; color: #f0fdf4;
  }
  .deck-nav button {
    background: rgba(255,255,255,0.12); color: #ffffff; border: 0;
    border-radius: 999px; padding: 6px 14px; font-size: 13px; font-weight: 600; cursor: pointer;
  }
  .deck-nav button:hover { background: #16a34a; }
  .deck-nav .counter { font-size: 13px; font-weight: 700; min-width: 68px; text-align: center; }
  body.export-mode .deck-nav { display: none !important; }
</style>
</head>
<body>
<div class="deck-stage" id="stage">
  ${slides.join('\n')}
</div>
<div class="deck-nav" id="deckNav">
  <button type="button" id="prevBtn">&larr; Prev</button>
  <span class="counter" id="counter">1 / ${slides.length}</span>
  <button type="button" id="nextBtn">Next &rarr;</button>
</div>
<script>
(function() {
  const slideEls = Array.from(document.querySelectorAll('.slide'));
  const counter = document.getElementById('counter');
  const params = new URLSearchParams(window.location.search);
  const exportIdx = params.get('exportSlide');
  let current = 0;

  if (exportIdx) {
    document.body.classList.add('export-mode');
    const n = Math.max(0, Math.min(slideEls.length - 1, Number(exportIdx) - 1));
    current = n;
  }

  function showSlide(idx) {
    current = Math.max(0, Math.min(slideEls.length - 1, idx));
    slideEls.forEach((el, i) => el.classList.toggle('active', i === current));
    counter.textContent = (current + 1) + ' / ' + slideEls.length;
  }

  function fitToViewport() {
    if (document.body.classList.contains('export-mode')) {
      slideEls.forEach((el) => { el.style.transform = 'none'; });
      return;
    }
    const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    slideEls.forEach((el) => { el.style.transform = 'scale(' + scale + ')'; });
  }

  document.getElementById('prevBtn').addEventListener('click', () => showSlide(current - 1));
  document.getElementById('nextBtn').addEventListener('click', () => showSlide(current + 1));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === ' ') showSlide(current + 1);
    else if (e.key === 'ArrowLeft') showSlide(current - 1);
    else if (e.key === 'Home') showSlide(0);
    else if (e.key === 'End') showSlide(slideEls.length - 1);
  });
  window.addEventListener('resize', fitToViewport);
  window.__setSlide = showSlide;

  showSlide(current);
  fitToViewport();
})();
</script>
</body>
</html>`;

fs.writeFileSync(HTML_PATH, html, 'utf8');
console.log(`Generated ${HTML_PATH} (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB), ${slides.length} slides`);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForDevTools(port) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error('Chrome DevTools failed to start');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function renderSlides() {
  const chromeProc = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1920,1080',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    await waitForDevTools(PORT);
    const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pageTarget = pages.find((p) => p.type === 'page') || pages[0];
    client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await client.send('Page.navigate', {
      url: `file://${HTML_PATH}?exportSlide=1`,
    });
    await sleep(1200);

    for (let i = 1; i <= slides.length; i++) {
      await client.send('Runtime.evaluate', {
        expression: `window.__setSlide(${i - 1})`,
        returnByValue: true,
      });
      await sleep(180);
      const { data } = await client.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
      });
      const out = path.join(SLIDE_DIR, `slide_${String(i).padStart(2, '0')}.png`);
      fs.writeFileSync(out, Buffer.from(data, 'base64'));
      console.log(`Rendered slide_${String(i).padStart(2, '0')}.png`);
    }
  } finally {
    if (client) client.close();
    chromeProc.kill('SIGTERM');
    await sleep(400);
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

await renderSlides();
