/**
 * Production stand-in for seedData.ts, swapped in by next.config.ts for every
 * build except Staging.
 *
 * The real seed data holds staff names, work emails and backlog details. Anything
 * a client bundle contains is readable without signing in, so production must
 * never include it. Keep the exports in step with seedData.ts (enforced by
 * seedData.production.test.ts) and never add personal data here.
 */
import type {
  AiSettings,
  AutomationLogEntry,
  ConnectorPublicConfig,
  DecisionFramework,
  HistoryEntry,
  IntakeLogEntry,
  PortalNotification,
  PrdDocument,
  RequestRecord,
  RoadmapItem,
  RoleInvite,
  UserProfile,
  VisionConfig,
} from './types';
import type { StagingDummyAccount } from './seedData';

export type { StagingDummyAccount };

export const PRIMARY_SUPER_ADMIN_EMAIL: string | null = null;
export const BOOTSTRAP_SUPER_ADMIN_EMAILS: readonly string[] = [];

export const SANDBOX_EMPLOYEE_UID = 'sandbox-ops-user';
export const SANDBOX_EMPLOYEE_NAME = 'Employee';
export const SANDBOX_UNIT_LEAD_UID = 'sandbox-finance-lead';
export const SANDBOX_UNIT_LEAD_NAME = 'Unit Lead';
export const SANDBOX_ADMIN_UID = 'sandbox-product-admin';
export const SANDBOX_ADMIN_NAME = 'Product Lead';
export const SANDBOX_SUPER_ADMIN_UID = 'sandbox-super-admin';
export const SANDBOX_SUPER_ADMIN_NAME = 'Super Admin';
export const SANDBOX_CUSTOM_TESTER_UID = 'sandbox-custom-tester';
export const SANDBOX_CUSTOM_TESTER_NAME = 'Tester';

export const STAGING_DUMMY_PASSWORD: string = '';
export const STAGING_DUMMY_ACCOUNTS: StagingDummyAccount[] = [];

// Shown only until the live vision, framework and AI settings documents load.
export const SEED_VISION: VisionConfig = {
  id: 'active',
  visionStatement: '',
  missionSummary: '',
  quarterLabel: '—',
  topPriorities: [],
  documentTitle: '',
  documentContent: '',
  externalDocUrl: null,
  updatedAt: '2026-12-01T00:00:00Z',
  updatedBy: 'Product Team',
};

export const SEED_FRAMEWORK: DecisionFramework = {
  id: 'active',
  name: 'Sprint & Roadmap Scoring Matrix',
  description:
    'Weighted 100-point rubric used to rank competing requests transparently.',
  sprintCapacityPoints: 40,
  criteria: [
    {
      id: 'crit-vision',
      name: 'Vision & Priority Alignment',
      weight: 35,
      description: 'Direct contribution to quarterly top priorities.',
      scaleGuide: '90+ Core pillar · 60 Supports pillar · 25 Tangential',
    },
    {
      id: 'crit-impact',
      name: 'Operational Impact & Urgency',
      weight: 25,
      description: 'Reduction in manual work, risk, or deadline pressure.',
      scaleGuide: '90+ Hard deadline / blocker · 60 High time savings · 30 Nice-to-have',
    },
    {
      id: 'crit-effort',
      name: 'Implementation Feasibility',
      weight: 15,
      description: 'Inverse complexity: bounded, low-risk changes score higher.',
      scaleGuide: '85 Small / reuses existing module · 50 Moderate · 30 Multi-sprint programme',
    },
    {
      id: 'crit-compliance',
      name: 'Compliance & Data-Handling Safety',
      weight: 15,
      description: 'Adherence to personal-details, audit, and approval controls.',
      scaleGuide: '90 Clean · 50 Needs compliance gate · <20 Violates policy',
    },
    {
      id: 'crit-clarity',
      name: 'Problem Clarity & Readiness',
      weight: 10,
      description: 'Clear problem statement, named owner, and agreed acceptance criteria.',
      scaleGuide: '90 Ready to build · 50 Needs scoping questions answered',
    },
  ],
  updatedAt: '2026-12-01T00:00:00Z',
  updatedBy: 'Product Team',
};

export const SEED_AI_SETTINGS: AiSettings = {
  model: 'gemini-2.5-flash',
  backend: 'firebase_google_ai',
  autoScoreOnSubmit: true,
  autoDetectImpactedUnits: true,
  autoFlagCompliance: true,
  autoWeeklyDigest: true,
  updatedAt: '2026-12-01T00:00:00Z',
  updatedBy: 'Product Team',
};

export const SEED_PRDS: PrdDocument[] = [];
export const SEED_ROADMAP: RoadmapItem[] = [];
export const SEED_REQUESTS: RequestRecord[] = [];
export const SEED_HISTORY: Record<string, HistoryEntry[]> = {};
export const SEED_NOTIFICATIONS: PortalNotification[] = [];
export const SEED_INTAKE_LOGS: IntakeLogEntry[] = [];
export const SEED_USERS: UserProfile[] = [];
export const SEED_ROLE_INVITES: RoleInvite[] = [];
export const SEED_CONNECTORS: ConnectorPublicConfig[] = [];
export const SEED_AUTOMATION_LOGS: AutomationLogEntry[] = [];
