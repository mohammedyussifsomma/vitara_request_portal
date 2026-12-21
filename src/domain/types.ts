export const REQUEST_STATUSES = [
  'Submitted',
  'Under review',
  'Backlog',
  'Planned',
  'In progress',
  'Done',
  'Declined',
  'Withdrawn',
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const OPEN_STATUSES: readonly RequestStatus[] = [
  'Submitted',
  'Under review',
  'Backlog',
  'Planned',
  'In progress',
] as const;

export const TERMINAL_STATUSES: readonly RequestStatus[] = [
  'Done',
  'Declined',
  'Withdrawn',
] as const;

export const TEAMS = [
  'Logistics',
  'Finance',
  'Ops',
  'BD',
  'Conservation',
  'Product Committee',
  'Engineering',
  'Other',
] as const;

export type TeamName = (typeof TEAMS)[number];

export const TIMING_TYPES = [
  'not_estimated',
  'provisional',
  'committed',
] as const;

export type TimingType = (typeof TIMING_TYPES)[number];

export const VISIBILITIES = ['team', 'restricted'] as const;
export type RequestVisibility = (typeof VISIBILITIES)[number];

export const USER_ROLES = [
  'employee',
  'unit_lead',
  'admin',
  'super_admin',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'Employee',
  unit_lead: 'Unit Lead',
  admin: 'Product Admin',
  super_admin: 'Super Admin',
};

export const REQUESTER_PRIORITIES = [
  'Not yet assigned',
  'Requester scored P1',
  'Requester scored P2',
  'Requester scored P3',
] as const;

export type AlignmentTier = 'Strong' | 'Moderate' | 'Low' | 'Misaligned';

export interface FrameworkCriterionScore {
  criterion: string;
  weight: number;
  score: number; // 0-100
}

export interface AiAssessment {
  alignmentScore: number; // 0-100
  alignmentTier: AlignmentTier;
  matchedPriorities: string[];
  suggestedPriority: string;
  impactedUnits: TeamName[];
  complianceRisk: boolean;
  complianceHint: string | null;
  roadmapOverlap: string | null;
  frameworkBreakdown: FrameworkCriterionScore[];
  rationale: string;
  engine: string;
  scoredAt: string; // ISO
}

export type UnitImpactStatus = 'pending' | 'confirmed' | 'flagged';

export interface UnitImpactConfirmation {
  unit: TeamName;
  status: UnitImpactStatus;
  leadName: string | null;
  leadUid: string | null;
  note: string | null;
  updatedAt: string | null;
}

export interface RequestRecord {
  id: string;
  displayId: string;
  title: string;
  problem: string;
  team: string;
  requesterUid: string;
  requesterName: string;
  source: string;
  status: RequestStatus;
  priority: string;
  roadmapLink: string | null;
  timingType: TimingType;
  timingLabel: string | null;
  timingEndDate: string | null; // YYYY-MM-DD
  nextReview: string | null;
  complianceCheck: boolean;
  complianceNote: string | null;
  visibility: RequestVisibility;
  latestUpdate: string;
  latestUpdateAt: string; // ISO
  latestUpdateBy: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  aiAssessment: AiAssessment | null;
  impactedUnits: UnitImpactConfirmation[];
  impactedUnitNames: TeamName[];
  watchers: string[];
  linkedPrdIds: string[];
  linkedRoadmapId: string | null;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export type HistoryEventType =
  | 'created'
  | 'updated'
  | 'declined'
  | 'withdrawn'
  | 'unit_impact'
  | 'ai_rescored';

export interface HistoryEntry {
  id: string;
  type: HistoryEventType;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  changes: FieldChange[];
  createdAt: string; // ISO
}

export interface NeedsUpdateInfo {
  needed: boolean;
  reason: string | null;
}

export interface VisionPriority {
  id: string;
  title: string;
  description: string;
  ownerTeam: TeamName;
  weight: number;
  keywords: string[];
}

export interface VisionConfig {
  id: string;
  visionStatement: string;
  missionSummary: string;
  quarterLabel: string;
  topPriorities: VisionPriority[];
  documentTitle: string;
  documentContent: string;
  externalDocUrl: string | null;
  updatedAt: string;
  updatedBy: string;
}

export type PrdStatus = 'Draft' | 'In Review' | 'Approved' | 'Archived';

export interface PrdDocument {
  id: string;
  code: string;
  title: string;
  ownerTeam: TeamName;
  status: PrdStatus;
  summary: string;
  content: string;
  externalUrl: string | null;
  linkedRequestIds: string[];
  updatedAt: string;
  updatedBy: string;
}

export const ROADMAP_QUARTERS = [
  'Q4 2026',
  'Q1 2027',
  'Q2 2027',
  'Later',
] as const;
export type RoadmapQuarter = (typeof ROADMAP_QUARTERS)[number];

export const ROADMAP_ITEM_STATUSES = [
  'Committed',
  'Planned',
  'In Progress',
  'Shipped',
  'Exploring',
] as const;
export type RoadmapItemStatus = (typeof ROADMAP_ITEM_STATUSES)[number];

export interface RoadmapItem {
  id: string;
  code: string;
  title: string;
  quarter: RoadmapQuarter;
  pillar: string;
  ownerTeam: TeamName;
  status: RoadmapItemStatus;
  description: string;
  sourceDoc: string;
  linkedRequestIds: string[];
  updatedAt: string;
}

export interface DecisionCriterion {
  id: string;
  name: string;
  weight: number; // percentage 1-100; sum across criteria = 100
  description: string;
  scaleGuide: string;
}

export interface DecisionFramework {
  id: string;
  name: string;
  description: string;
  sprintCapacityPoints: number;
  criteria: DecisionCriterion[];
  updatedAt: string;
  updatedBy: string;
}

export type NotificationType =
  | 'unit_lead_review'
  | 'status_evolution'
  | 'timing_changed'
  | 'declined'
  | 'withdrawn'
  | 'unit_confirmed';

export interface PortalNotification {
  id: string;
  recipientUid: string;
  type: NotificationType;
  requestId: string;
  requestDisplayId: string;
  requestTitle: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface IntakeLogEntry {
  id: string;
  source: 'Google Form' | 'Portal';
  displayId: string;
  title: string;
  team: TeamName;
  requesterName: string;
  aiScore: number;
  status: 'accepted' | 'duplicate' | 'rejected';
  createdAt: string;
}

export interface IntakeSettings {
  googleFormUrl: string;
  hasSecret: boolean;
  updatedAt: string | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  unit: TeamName | null;
  updatedAt: string;
}

export const AI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash-lite',
] as const;
export type AiModel = (typeof AI_MODELS)[number];

export const AI_BACKENDS = ['firebase_google_ai', 'firebase_vertex_ai'] as const;
export type AiBackend = (typeof AI_BACKENDS)[number];

export interface AiSettings {
  model: AiModel;
  backend: AiBackend;
  autoScoreOnSubmit: boolean;
  autoDetectImpactedUnits: boolean;
  autoFlagCompliance: boolean;
  autoWeeklyDigest: boolean;
  updatedAt: string;
  updatedBy: string;
}

export const CONNECTOR_PROVIDERS = [
  'google_chat',
  'google_sheets',
  'slack',
  'microsoft_teams',
  'generic_webhook',
] as const;
export type ConnectorProvider = (typeof CONNECTOR_PROVIDERS)[number];

export const CONNECTOR_PROVIDER_LABELS: Record<ConnectorProvider, string> = {
  google_chat: 'Google Chat',
  google_sheets: 'Google Sheets Sync',
  slack: 'Slack',
  microsoft_teams: 'Microsoft Teams',
  generic_webhook: 'Webhook (Zapier / Make / n8n / ClickUp)',
};

export const AUTOMATION_EVENTS = [
  'request.created',
  'request.updated',
  'request.declined',
  'request.withdrawn',
  'unit.impact_requested',
  'unit.impact_responded',
  'digest.stale_requests',
] as const;
export type AutomationEvent = (typeof AUTOMATION_EVENTS)[number];

export interface ConnectorPublicConfig {
  id: string;
  name: string;
  provider: ConnectorProvider;
  enabled: boolean;
  maskedUrl: string;
  events: AutomationEvent[];
  teamFilter: TeamName | 'ALL';
  hasSigningSecret: boolean;
  lastStatus: 'ok' | 'error' | 'never';
  lastDispatchedAt: string | null;
  updatedAt: string;
}

export type AutomationLogProvider =
  | ConnectorProvider
  | 'scheduled_sweep'
  | 'google_chat_inbound'
  | 'excel_import'
  | 'google_docs_import';

export interface AutomationLogEntry {
  id: string;
  connectorId: string;
  connectorName: string;
  provider: AutomationLogProvider;
  event: string;
  status: 'sent' | 'failed' | 'skipped';
  detail: string;
  requestDisplayId: string | null;
  createdAt: string;
}
