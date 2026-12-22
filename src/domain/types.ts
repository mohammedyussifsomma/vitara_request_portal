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

export type AttachmentMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface RequestAttachmentMeta {
  fileName: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
}

export interface RequestAttachmentImage extends RequestAttachmentMeta {
  dataUrl: string;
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
  nextReviewDate?: string | null; // YYYY-MM-DD; absent on records created before it existed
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
  attachment?: RequestAttachmentMeta | null;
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
  source: 'Google Form' | 'Google Chat' | 'Portal';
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
  email?: string | null;
  role: UserRole;
  unit: TeamName | null;
  permissions?: PortalPermission[];
  updatedAt: string;
}

export interface RoleInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  unit: TeamName | null;
  permissions: PortalPermission[];
  invitedBy: string;
  updatedAt: string;
}

export const PORTAL_PERMISSIONS = [
  'view_vision',
  'view_product_hub',
  'view_field_issues',
  'view_ai_tools',
  'promote_field_issues',
  'export_data',
] as const;
export type PortalPermission = (typeof PORTAL_PERMISSIONS)[number];

export const PORTAL_PERMISSION_META: Record<
  PortalPermission,
  { label: string; description: string }
> = {
  view_vision: {
    label: 'Vision & Priorities',
    description: 'View Company Vision and quarterly priority weights.',
  },
  view_product_hub: {
    label: 'Product Hub',
    description: 'View Product Specs, Roadmap plans, and Sprint priorities.',
  },
  view_field_issues: {
    label: 'Field Issues',
    description:
      'View TreeSyt mobile issue reports, connection errors, and attached screenshots.',
  },
  view_ai_tools: {
    label: 'AI & Tools',
    description:
      'Manage AI assistant settings, connected tools, Excel/Docs imports, Forms & activity logs.',
  },
  promote_field_issues: {
    label: 'Promote Field Issues',
    description:
      'Turn TreeSyt mobile issue groups into tracked Product Requests.',
  },
  export_data: {
    label: 'Export CSV / Excel',
    description:
      'Download spreadsheet reports and 4-sheet Excel workbooks from Requests.',
  },
};

export const PORTAL_PERMISSION_META_FR: Record<
  PortalPermission,
  { label: string; description: string }
> = {
  view_vision: {
    label: 'Vision & Priorités',
    description:
      'Consulter la vision de l’entreprise et les poids des priorités trimestrielles.',
  },
  view_product_hub: {
    label: 'Espace Produit',
    description:
      'Consulter les spécifications produit, la feuille de route et les priorités de cycle.',
  },
  view_field_issues: {
    label: 'Incidents Terrain',
    description:
      'Consulter les signalements mobiles TreeSyt, erreurs de connexion et captures jointes.',
  },
  view_ai_tools: {
    label: 'IA & Outils',
    description:
      'Gérer les paramètres IA, outils connectés, imports Excel/Docs, formulaires et journaux.',
  },
  promote_field_issues: {
    label: 'Transformer en demandes',
    description:
      'Convertir des groupes d’incidents mobiles TreeSyt en demandes produit suivies.',
  },
  export_data: {
    label: 'Exporter CSV / Excel',
    description:
      'Télécharger les exports CSV et classeurs Excel à 4 feuilles depuis Demandes.',
  },
};

export function getPermissionMeta(
  perm: PortalPermission,
  lang: 'en' | 'fr' = 'en'
): { label: string; description: string } {
  return lang === 'fr'
    ? PORTAL_PERMISSION_META_FR[perm]
    : PORTAL_PERMISSION_META[perm];
}

export function hasPortalPermission(
  role: UserRole,
  permissions: readonly PortalPermission[] | undefined,
  perm: PortalPermission
): boolean {
  if (role === 'admin' || role === 'super_admin') return true;
  return Boolean(permissions && permissions.includes(perm));
}

export const AI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash-lite',
] as const;
export type AiModel = (typeof AI_MODELS)[number];

export const AI_MODEL_LABELS: Record<AiModel, string> = {
  'gemini-2.5-flash': 'Balanced (Fast)',
  'gemini-2.5-pro': 'Deep Analysis',
  'gemini-2.5-flash-lite': 'Lightweight',
};

export const AI_MODEL_LABELS_FR: Record<AiModel, string> = {
  'gemini-2.5-flash': 'Équilibré (Rapide)',
  'gemini-2.5-pro': 'Analyse approfondie',
  'gemini-2.5-flash-lite': 'Léger',
};

export function getAiModelLabel(
  model: AiModel,
  lang: 'en' | 'fr' = 'en'
): string {
  return lang === 'fr' ? AI_MODEL_LABELS_FR[model] : AI_MODEL_LABELS[model];
}

export const AI_BACKENDS = ['firebase_google_ai', 'firebase_vertex_ai'] as const;
export type AiBackend = (typeof AI_BACKENDS)[number];

export const AI_BACKEND_LABELS: Record<AiBackend, string> = {
  firebase_google_ai: 'Standard Cloud',
  firebase_vertex_ai: 'Enterprise Cloud',
};

export const AI_BACKEND_LABELS_FR: Record<AiBackend, string> = {
  firebase_google_ai: 'Cloud standard',
  firebase_vertex_ai: 'Cloud entreprise',
};

export function getAiBackendLabel(
  backend: AiBackend,
  lang: 'en' | 'fr' = 'en'
): string {
  return lang === 'fr'
    ? AI_BACKEND_LABELS_FR[backend]
    : AI_BACKEND_LABELS[backend];
}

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
  'google_email',
  'google_chat',
  'google_sheets',
  'slack',
  'microsoft_teams',
  'generic_webhook',
] as const;
export type ConnectorProvider = (typeof CONNECTOR_PROVIDERS)[number];

export const CONNECTOR_PROVIDER_LABELS: Record<ConnectorProvider, string> = {
  google_email: 'Email Notifications (Google Apps Script)',
  google_chat: 'Google Chat',
  google_sheets: 'Google Sheets',
  slack: 'Slack',
  microsoft_teams: 'Microsoft Teams',
  generic_webhook: 'Other Tools (Zapier / Make / ClickUp)',
};

export const CONNECTOR_PROVIDER_LABELS_FR: Record<ConnectorProvider, string> = {
  google_email: 'Notifications e-mail (Google Apps Script)',
  google_chat: 'Google Chat',
  google_sheets: 'Google Sheets',
  slack: 'Slack',
  microsoft_teams: 'Microsoft Teams',
  generic_webhook: 'Autres outils (Zapier / Make / ClickUp)',
};

export function getConnectorProviderLabel(
  provider: ConnectorProvider,
  lang: 'en' | 'fr' = 'en'
): string {
  return lang === 'fr'
    ? CONNECTOR_PROVIDER_LABELS_FR[provider]
    : CONNECTOR_PROVIDER_LABELS[provider];
}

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

export const AUTOMATION_EVENT_LABELS: Record<AutomationEvent, string> = {
  'request.created': 'New request submitted',
  'request.updated': 'Request updated',
  'request.declined': 'Request declined',
  'request.withdrawn': 'Request withdrawn',
  'unit.impact_requested': 'Unit Lead check requested',
  'unit.impact_responded': 'Unit Lead check recorded',
  'digest.stale_requests': 'Weekly needs-update summary',
};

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

export type RequesterPriority = (typeof REQUESTER_PRIORITIES)[number];

export const ISSUES_ENVIRONMENTS = ['default', 'production', 'dev'] as const;
export type IssuesEnvironment = (typeof ISSUES_ENVIRONMENTS)[number];

export const REPORT_ISSUE_STATUSES = [
  'pending',
  'acknowledged',
  'in_progress',
  'resolved',
  'archived',
] as const;
export type ReportIssueStatus = (typeof REPORT_ISSUE_STATUSES)[number];

export interface IssueStorageAttachment {
  path: string;
  url: string | null;
  kind: 'image' | 'log' | 'media' | 'other';
  contentType: string | null;
  sizeBytes: number | null;
  exists: boolean;
  updatedAt: string | null;
  reportId: string;
}

export interface TreeSytUserReport {
  id: string;
  description: string;
  userName: string;
  userId: string | null;
  organisationName: string;
  timestamp: string;
  mediaAttachments: string[];
  storageReference: string | null;
  resolvedAttachments: IssueStorageAttachment[];
  platform: string;
  model: string;
  osVersion: string;
  appVersion: string;
  appBuildNumber: string | null;
  status: ReportIssueStatus;
  isArchived: boolean;
}

export interface TreeSytNetworkError {
  id: string;
  timestamp: string;
  endpoint: string;
  normalizedEndpoint: string;
  method: string;
  errorCode: number;
  responseMessage: string;
  userName: string;
  userId: string | null;
  organisationName: string;
  platform: string;
  model: string;
  osVersion: string;
  status: ReportIssueStatus;
  isArchived: boolean;
  downloadUrl: string | null;
  agentName: string | null;
}

export interface IssueCluster {
  id: string;
  title: string;
  category: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  source: 'user_reports' | 'network_errors' | 'mixed';
  occurrences: number;
  affectedUsers: number;
  affectedOrgs: string[];
  topVersions: string[];
  sampleReportIds: string[];
  attachmentCount: number;
  summary: string;
  suggestedTeam: TeamName;
  suggestedPriority: RequesterPriority;
  draftRequestTitle: string;
  draftRequestProblem: string;
}

export interface IssuesAnalysisReport {
  env: IssuesEnvironment;
  days: number;
  generatedAt: string;
  sourceMode: 'live' | 'sandbox';
  collectionsRead: {
    userReports: string;
    networkErrors: string;
    storageBucket: string;
  };
  kpis: {
    totalUserReports: number;
    totalNetworkErrors: number;
    openUserReports: number;
    resolvedRatePercent: number;
    uniqueAffectedUsers: number;
    uniqueOrganisations: number;
    criticalNetwork5xx: number;
    authFailures4xx: number;
    totalStorageFiles: number;
    totalStorageBytes: number;
    missingStorageRefs: number;
  };
  statusBreakdown: Record<ReportIssueStatus, number>;
  dailyTrend: Array<{
    date: string;
    userReports: number;
    networkErrors: number;
  }>;
  topEndpoints: Array<{
    key: string;
    method: string;
    endpoint: string;
    count: number;
    errorCodes: number[];
    affectedUsers: number;
    sampleMessage: string;
  }>;
  topOrganisations: Array<{
    name: string;
    userReports: number;
    networkErrors: number;
    total: number;
  }>;
  platformBreakdown: Array<{ platform: string; count: number }>;
  topDevices: Array<{ model: string; platform: string; count: number }>;
  topAppVersions: Array<{ version: string; count: number }>;
  storageBreakdown: {
    images: { count: number; bytes: number };
    logs: { count: number; bytes: number };
    media: { count: number; bytes: number };
    other: { count: number; bytes: number };
    missingRefs: number;
    bucketPrefixFileCount: number | null;
  };
  clusters: IssueCluster[];
  userReports: TreeSytUserReport[];
  networkErrors: TreeSytNetworkError[];
  storageGallery: IssueStorageAttachment[];
}

export interface IssuesAiSynthesis {
  headline: string;
  executiveSummary: string;
  rootCauseHypotheses: string[];
  recommendedSprintActions: string[];
  engine: string;
}
