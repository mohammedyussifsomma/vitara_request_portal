import type { UserRole } from './types';

export const ONBOARDING_STORAGE_KEY = 'vrp_onboarding_v1';

export type OnboardingTabKey =
  | 'requests'
  | 'vision'
  | 'product'
  | 'issues'
  | 'intake'
  | 'notifications'
  | 'admin';

export type OnboardingVisualKind =
  | 'welcome'
  | 'submit_ai'
  | 'tracking'
  | 'unit_leads'
  | 'product_hub'
  | 'ai_tools';

export interface TutorialSlide {
  id: string;
  stepNumber: number;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  targetTab: OnboardingTabKey;
  action?: 'open_submit';
  actionLabel: string;
  visualKind: OnboardingVisualKind;
  roleTips: Record<UserRole, string>;
}

export const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    id: 'welcome',
    stepNumber: 1,
    badge: 'Overview',
    title: 'Welcome to VitaraRequestPortal',
    subtitle: 'One honest home for every request across Vitara',
    description:
      'Replace scattered chats and spreadsheets with a live tracker where employees, unit leads, and product admins share the same priority signals and delivery commitments.',
    highlights: [
      'Explore freely in Sandbox Preview or sign in with your @vitara.ag / @sommalife.com account for live Firestore sync.',
      'Filter across teams, statuses, timing confidence, and AI alignment scores in real time.',
      'Switch anytime between Light, Forest Dark, and Moss Dark themes in the top header.',
    ],
    targetTab: 'requests',
    actionLabel: 'Explore Requests Workspace',
    visualKind: 'welcome',
    roleTips: {
      employee:
        'Start by browsing open requests or filtering by your team to see what is already planned.',
      unit_lead:
        'Use the "Needs my unit check" sidebar filter to immediately spot requests awaiting your sign-off.',
      admin:
        'Keep the tracker credible by checking "Needs an update" items during weekly product triage.',
      super_admin:
        'You have full control across requests, Firebase AI settings, connected tools, and user roles.',
    },
  },
  {
    id: 'submit',
    stepNumber: 2,
    badge: 'Intake & AI',
    title: 'Submit with Firebase AI Auto-Draft',
    subtitle: 'Turn rough notes or chat messages into structured requests',
    description:
      'Describe a problem in plain English or paste a Google Chat thread. Firebase AI structures the request, scores strategic alignment (0–100), flags compliance risks, and detects impacted units.',
    highlights: [
      'AI Auto-Draft converts quick ideas into concise titles, clear problem statements, and team assignments.',
      'Instant Alignment Scoring checks every submission against Company Vision & Top Priorities.',
      'External Google Forms and inbound Google Chat bot messages land directly in the same queue.',
    ],
    targetTab: 'requests',
    action: 'open_submit',
    actionLabel: 'Try AI Auto-Draft',
    visualKind: 'submit_ai',
    roleTips: {
      employee:
        'You do not need a formal spec — paste rough notes into AI Auto-Draft and refine before submitting.',
      unit_lead:
        'Submit cross-unit operational needs directly so downstream Logistics or Finance impacts are tracked early.',
      admin:
        'Even admin-created items get auto-scored and compliance-checked so sprint candidates stay comparable.',
      super_admin:
        'Choose between gemini-2.5-flash, gemini-2.5-pro, or flash-lite inside the AI & Tools hub.',
    },
  },
  {
    id: 'tracking',
    stepNumber: 3,
    badge: 'Honesty Rules',
    title: 'Honest Timing & Watch Alerts',
    subtitle: 'Clear dates, staleness flags, and real-time status alerts',
    description:
      'Vitara never fakes certainty: every dated item distinguishes a provisional Estimate from a Committed sprint date, automatically surfaces missed estimates, and notifies watchers on evolution.',
    highlights: [
      'Estimate vs. Committed pills make it obvious which dates are tentative versus locked.',
      'Requests past their estimate automatically raise an amber "Update needed" badge.',
      'Click the bookmark icon on any card or open Details to Watch status and timing changes.',
    ],
    targetTab: 'requests',
    actionLabel: 'View Statuses & Watchlist',
    visualKind: 'tracking',
    roleTips: {
      employee:
        'Bookmark any request that affects your daily work so status shifts appear in your Notifications inbox.',
      unit_lead:
        'Watch requests affecting your unit even after you confirm so you see when timing moves into Committed.',
      admin:
        'Updating timing to Committed clears the staleness flag and automatically alerts all watchers.',
      super_admin:
        'Weekly scheduled sweeps also notify connected channels when stale or unconfirmed items pile up.',
    },
  },
  {
    id: 'unit_leads',
    stepNumber: 4,
    badge: 'Cross-Unit Sign-Off',
    title: 'Unit Lead Impact Confirmations',
    subtitle: 'Spot cross-team dependencies before work begins',
    description:
      'When AI alignment or a requester detects impact on Logistics, Finance, Ops, BD, or Conservation, those Unit Leads receive a targeted alert to Confirm or Flag concerns.',
    highlights: [
      'Impacted units appear as explicit chips on every request card and details modal.',
      'Unit Leads can approve with one click (Confirm) or Flag a policy/compliance concern with a required note.',
      'Every confirmation or concern is permanently recorded in the request Audit History.',
    ],
    targetTab: 'notifications',
    actionLabel: 'Open Notifications Inbox',
    visualKind: 'unit_leads',
    roleTips: {
      employee:
        'Check the Unit Checks section in Details to see which departments have already signed off on your request.',
      unit_lead:
        'Open Notifications or filter by "Needs my unit check" to Confirm or Flag items with context.',
      admin:
        'Review flagged unit concerns before moving a request from Under review into Planned.',
      super_admin:
        'Unit impact events automatically dispatch Cards v2 notifications to Google Chat or Slack when connected.',
    },
  },
  {
    id: 'product_hub',
    stepNumber: 5,
    badge: 'Strategy & PRDs',
    title: 'Vision, PRDs & Sprint Decision Matrix',
    subtitle: 'Connect company north star directly to sprint selection',
    description:
      'Product Hub stores Vitara’s active Company Vision, central PRD repository, ingested quarterly roadmap lanes, and weighted Sprint Candidates scoring inside one workspace.',
    highlights: [
      'Draft full PRDs from any approved request in one click using "Draft PRD with AI".',
      'Ingest Markdown, CSV exports, or raw meeting notes using "AI Structure Notes" into clean Roadmap items.',
      'Decision Matrix ranks candidates against Vision Alignment, Urgency, Effort Fit, and Cross-Unit Risk.',
    ],
    targetTab: 'product',
    actionLabel: 'Explore Product Hub',
    visualKind: 'product_hub',
    roleTips: {
      employee:
        'Read Company Vision and approved PRDs to understand how requests translate into quarterly engineering sprints.',
      unit_lead:
        'Check linked PRDs on cross-unit features to verify operational constraints are documented cleanly.',
      admin:
        'Use the Sprint Candidates ranker and "Draft PRD with AI" to speed up sprint planning.',
      super_admin:
        'Adjust priority weights in Vision & Priorities to recalibrate portal-wide AI alignment scoring.',
    },
  },
  {
    id: 'ai_tools',
    stepNumber: 6,
    badge: 'Automations',
    title: 'Firebase AI, Excel, Docs & Chat Tools',
    subtitle: 'Keep existing Vitara tools synchronized automatically',
    description:
      'Connect VitaraRequestPortal to Google Chat, Excel (.xlsx), Google Docs, Google Sheets, Slack, Microsoft Teams, Google Forms, and automated Monday staleness sweeps.',
    highlights: [
      'Export styled 4-sheet Excel (.xlsx) workbooks or bulk-import up to 50 requests from .xlsx/.csv files.',
      'Pull shared Google Docs directly into Company Vision, PRDs, or Roadmap lanes in one paste.',
      'Run AI Executive Digests and automatic Monday 09:00 UTC staleness sweeps to Google Chat or Slack.',
    ],
    targetTab: 'intake',
    actionLabel: 'Open AI & Tools Hub',
    visualKind: 'ai_tools',
    roleTips: {
      employee:
        'Download an Excel (.xlsx) snapshot anytime from Requests or submit via Google Forms & Google Chat.',
      unit_lead:
        'Export unit-filtered workbooks or read AI Executive Digests ahead of weekly operational syncs.',
      admin:
        'Import Google Docs into PRDs/Roadmap, bulk-load spreadsheet backlogs, and run manual sweeps.',
      super_admin:
        'Configure Firebase AI models, SSRF-validated outbound webhooks, and Google Chat/Form secrets here.',
    },
  },
];

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetTab: OnboardingTabKey;
  action?: 'open_submit' | 'filter_needs_update' | 'filter_unit_check';
}

export function getOnboardingChecklist(role: UserRole): OnboardingStep[] {
  switch (role) {
    case 'unit_lead':
      return [
        {
          id: 'ul_check',
          title: 'Spot requests needing unit check',
          description:
            'Filter the queue for open items waiting on your department.',
          ctaLabel: 'Show checks',
          targetTab: 'requests',
          action: 'filter_unit_check',
        },
        {
          id: 'ul_respond',
          title: 'Confirm or flag a cross-unit impact',
          description:
            'Open Details on a request and record your unit’s decision.',
          ctaLabel: 'Open inbox',
          targetTab: 'notifications',
        },
        {
          id: 'ul_watch',
          title: 'Watch a key request',
          description:
            'Click the bookmark icon on any card to follow timing updates.',
          ctaLabel: 'Go to requests',
          targetTab: 'requests',
        },
        {
          id: 'ul_notifs',
          title: 'Review unit alerts & digests',
          description:
            'Check your Notifications tab for automated unit review pings.',
          ctaLabel: 'View alerts',
          targetTab: 'notifications',
        },
      ];
    case 'admin':
      return [
        {
          id: 'adm_stale',
          title: 'Triage "Update needed" items',
          description:
            'Review requests whose provisional estimate has passed.',
          ctaLabel: 'Filter stale',
          targetTab: 'requests',
          action: 'filter_needs_update',
        },
        {
          id: 'adm_product',
          title: 'Inspect PRDs & Sprint Candidates',
          description:
            'Review decision matrix rankings and draft a PRD with AI.',
          ctaLabel: 'Product Hub',
          targetTab: 'product',
        },
        {
          id: 'adm_tools',
          title: 'Try Excel export or Google Doc import',
          description:
            'Download a 4-sheet workbook or ingest a shared Google Doc.',
          ctaLabel: 'AI & Tools',
          targetTab: 'intake',
        },
        {
          id: 'adm_vision',
          title: 'Verify Vision & Priority weights',
          description:
            'Confirm top quarterly priorities used for AI alignment scores.',
          ctaLabel: 'Open Vision',
          targetTab: 'vision',
        },
      ];
    case 'super_admin':
      return [
        {
          id: 'sa_ai',
          title: 'Configure Firebase AI model',
          description:
            'Select Gemini 2.5 Flash/Pro and toggle automatic triage.',
          ctaLabel: 'AI Studio',
          targetTab: 'intake',
        },
        {
          id: 'sa_connectors',
          title: 'Connect Google Chat or Slack',
          description:
            'Register an HTTPS webhook for Cards v2 status dispatches.',
          ctaLabel: 'Connected Tools',
          targetTab: 'intake',
        },
        {
          id: 'sa_sweep',
          title: 'Run an Automation Sweep',
          description:
            'Trigger staleness & unit-check alerts and inspect delivery logs.',
          ctaLabel: 'Sweeps & Logs',
          targetTab: 'intake',
        },
        {
          id: 'sa_users',
          title: 'Manage team roles & access',
          description:
            'Assign Employee, Unit Lead, Product Admin, or Super Admin.',
          ctaLabel: 'Admin & Users',
          targetTab: 'admin',
        },
      ];
    case 'employee':
    default:
      return [
        {
          id: 'emp_explore',
          title: 'Explore team requests',
          description:
            'Filter by team, status, or AI score to find ongoing work.',
          ctaLabel: 'Browse',
          targetTab: 'requests',
        },
        {
          id: 'emp_watch',
          title: 'Watch a request for updates',
          description:
            'Click the bookmark icon on any request card to subscribe.',
          ctaLabel: 'Pick one',
          targetTab: 'requests',
        },
        {
          id: 'emp_submit',
          title: 'Try AI Auto-Draft submission',
          description:
            'Turn a rough idea or chat snippet into a scored request.',
          ctaLabel: 'Auto-Draft',
          targetTab: 'requests',
          action: 'open_submit',
        },
        {
          id: 'emp_vision',
          title: 'Check Company Vision & Priorities',
          description:
            'See which quarterly priorities drive AI alignment scores.',
          ctaLabel: 'View Vision',
          targetTab: 'vision',
        },
      ];
  }
}

export interface OnboardingState {
  hasSeenTutorial: boolean;
  tutorialCompleted: boolean;
  checklistDismissed: boolean;
  checklistCollapsed: boolean;
  completedStepIds: string[];
}

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  hasSeenTutorial: false,
  tutorialCompleted: false,
  checklistDismissed: false,
  checklistCollapsed: false,
  completedStepIds: [],
};

export function loadOnboardingState(): OnboardingState {
  if (typeof window === 'undefined') return DEFAULT_ONBOARDING_STATE;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return DEFAULT_ONBOARDING_STATE;
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    return {
      hasSeenTutorial: Boolean(parsed.hasSeenTutorial),
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      checklistDismissed: Boolean(parsed.checklistDismissed),
      checklistCollapsed: Boolean(parsed.checklistCollapsed),
      completedStepIds: Array.isArray(parsed.completedStepIds)
        ? parsed.completedStepIds.filter((s): s is string => typeof s === 'string')
        : [],
    };
  } catch {
    return DEFAULT_ONBOARDING_STATE;
  }
}

export function saveOnboardingState(state: OnboardingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function markChecklistStepDone(
  state: OnboardingState,
  stepId: string
): OnboardingState {
  if (state.completedStepIds.includes(stepId)) return state;
  return {
    ...state,
    completedStepIds: [...state.completedStepIds, stepId],
  };
}

export function toggleChecklistStep(
  state: OnboardingState,
  stepId: string
): OnboardingState {
  const exists = state.completedStepIds.includes(stepId);
  return {
    ...state,
    completedStepIds: exists
      ? state.completedStepIds.filter((id) => id !== stepId)
      : [...state.completedStepIds, stepId],
  };
}

export function computeOnboardingProgress(
  role: UserRole,
  completedStepIds: string[]
): { completed: number; total: number; percent: number; allDone: boolean } {
  const steps = getOnboardingChecklist(role);
  const completedSet = new Set(completedStepIds);
  const completed = steps.filter((s) => completedSet.has(s.id)).length;
  const total = steps.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return {
    completed,
    total,
    percent,
    allDone: total > 0 && completed === total,
  };
}
