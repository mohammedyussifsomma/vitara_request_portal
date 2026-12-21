import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const STORAGE_BUCKET = 'treesyt-3bac7.appspot.com';

export type IssuesEnvironment = 'default' | 'production' | 'dev';
export type ReportIssueStatus =
  | 'pending'
  | 'acknowledged'
  | 'in_progress'
  | 'resolved'
  | 'archived';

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
  suggestedTeam: string;
  suggestedPriority: string;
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

function safeStr(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }
  return String(val).trim() || null;
}

function parseIssueStatus(val: unknown): ReportIssueStatus {
  const s = (safeStr(val) || 'pending').toLowerCase();
  if (
    s === 'pending' ||
    s === 'acknowledged' ||
    s === 'in_progress' ||
    s === 'resolved' ||
    s === 'archived'
  ) {
    return s;
  }
  return 'pending';
}

function parseTimestampIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

function normalizeEndpointPath(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '/unknown';

  let pathname = trimmed;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      pathname = new URL(trimmed).pathname;
    } else {
      pathname = trimmed.split('?')[0] ?? trimmed;
    }
  } catch {
    pathname = trimmed.split('?')[0] ?? trimmed;
  }

  return (
    pathname
      .replace(
        /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
        '/:id'
      )
      .replace(/\/\d+(?=\/|$)/g, '/:id')
      .replace(/\/[A-Za-z0-9_-]{20,}(?=\/|$)/g, '/:id') || '/unknown'
  );
}

function inferAttachmentKind(
  pathOrUrl: string,
  contentType: string | null
): IssueStorageAttachment['kind'] {
  const ct = (contentType || '').toLowerCase();
  const lower = pathOrUrl.toLowerCase();
  if (
    ct.startsWith('image/') ||
    /\.(png|jpg|jpeg|webp|gif|heic)(\?|$)/i.test(lower)
  ) {
    return 'image';
  }
  if (
    ct.startsWith('text/') ||
    ct.includes('json') ||
    /\.(txt|log|json|csv)(\?|$)/i.test(lower)
  ) {
    return 'log';
  }
  if (ct.startsWith('video/') || ct.startsWith('audio/')) {
    return 'media';
  }
  return 'other';
}

function extractCleanStoragePath(raw: string): {
  storagePath: string | null;
  directUrl: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..') || /[\r\n\t]/.test(trimmed)) {
    return { storagePath: null, directUrl: null };
  }

  if (trimmed.startsWith('https://firebasestorage.googleapis.com/')) {
    try {
      const u = new URL(trimmed);
      const match = u.pathname.match(/\/o\/(.+)$/);
      const decoded = match ? decodeURIComponent(match[1]) : null;
      return {
        storagePath:
          decoded && !decoded.includes('..') ? decoded : null,
        directUrl: trimmed,
      };
    } catch {
      return { storagePath: null, directUrl: trimmed };
    }
  }

  if (trimmed.startsWith('https://storage.googleapis.com/')) {
    return { storagePath: null, directUrl: trimmed };
  }

  if (trimmed.startsWith('gs://')) {
    const withoutScheme = trimmed.slice(5);
    const slashIdx = withoutScheme.indexOf('/');
    const objectPath = slashIdx >= 0 ? withoutScheme.slice(slashIdx + 1) : '';
    return {
      storagePath: objectPath ? objectPath.replace(/^\/+/, '') : null,
      directUrl: null,
    };
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return { storagePath: null, directUrl: null };
  }

  return {
    storagePath: trimmed.replace(/^\/+/, ''),
    directUrl: null,
  };
}

interface ResolvedMetadataResult {
  url: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  exists: boolean;
  updatedAt: string | null;
}

async function resolveStorageAttachment(
  rawPath: string
): Promise<ResolvedMetadataResult> {
  const { storagePath, directUrl } = extractCleanStoragePath(rawPath);
  if (!storagePath) {
    return {
      url: directUrl,
      contentType: null,
      sizeBytes: null,
      exists: Boolean(directUrl),
      updatedAt: null,
    };
  }

  try {
    const bucket = getStorage().bucket(STORAGE_BUCKET);
    const [meta] = await bucket.file(storagePath).getMetadata();
    const rawTokens = safeStr(
      (meta.metadata as Record<string, unknown> | undefined)
        ?.firebaseStorageDownloadTokens
    );
    const firstToken = rawTokens ? rawTokens.split(',')[0]?.trim() : null;
    const tokenizedUrl =
      directUrl ||
      (firstToken
        ? `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o/${encodeURIComponent(storagePath)}?alt=media&token=${encodeURIComponent(firstToken)}`
        : null);

    const parsedSize =
      typeof meta.size === 'number'
        ? meta.size
        : typeof meta.size === 'string'
          ? Number.parseInt(meta.size, 10)
          : null;

    return {
      url: tokenizedUrl,
      contentType: safeStr(meta.contentType),
      sizeBytes: Number.isFinite(parsedSize) ? parsedSize : null,
      exists: true,
      updatedAt: safeStr(meta.updated) || safeStr(meta.timeCreated),
    };
  } catch {
    return {
      url: directUrl,
      contentType: null,
      sizeBytes: null,
      exists: Boolean(directUrl),
      updatedAt: null,
    };
  }
}

async function safeReadCollection(
  collectionName: string,
  limitCount: number
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  // Strictly read from the project's (default) Firestore database used by TreeSyt mobile dashboard
  const defaultDb = getFirestore();
  try {
    const snap = await defaultDb
      .collection(collectionName)
      .orderBy('timestamp', 'desc')
      .limit(limitCount)
      .get();
    return snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as Record<string, unknown>,
    }));
  } catch {
    // Fallback if documents lack `timestamp` or index isn't present
    try {
      const snap = await defaultDb.collection(collectionName).limit(limitCount).get();
      return snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    } catch {
      return [];
    }
  }
}

interface SemanticRule {
  id: string;
  title: string;
  category: string;
  keywords: RegExp[];
  suggestedTeam: string;
}

const SEMANTIC_RULES: SemanticRule[] = [
  {
    id: 'offline-sync',
    title: 'Offline Queue & Background Sync Failures',
    category: 'Offline & Sync',
    keywords: [/\boffline\b/i, /\bsync\b/i, /\bqueue\b/i, /\btimeout\b/i, /\bconnection\b/i, /\bnetwork\b/i],
    suggestedTeam: 'Engineering',
  },
  {
    id: 'inventory-qr',
    title: 'Bag-Level QR Scanning & Inventory Reconciliation',
    category: 'Inventory & Logistics',
    keywords: [/\bqr\b/i, /\bscan/i, /\bwarehouse\b/i, /\bbag\b/i, /\bstock\b/i, /\binventory\b/i, /\binbound\b/i],
    suggestedTeam: 'Logistics',
  },
  {
    id: 'finance-pre',
    title: 'PRE Approvals, Payments & Commission Exports',
    category: 'Finance & PRE',
    keywords: [/(?<![a-z0-9-])pres?(?![a-z0-9-])/i, /\bpayment\b/i, /\bcommission\b/i, /\breconcil/i, /\baggregator\b/i],
    suggestedTeam: 'Finance',
  },
  {
    id: 'auth-session',
    title: 'Login, Token Expiry & Session Drops',
    category: 'Auth & Security',
    keywords: [/\blogin\b/i, /\btoken\b/i, /\bauth/i, /\b401\b/i, /\b403\b/i, /\bpermission\b/i, /\bsession\b/i],
    suggestedTeam: 'Engineering',
  },
  {
    id: 'media-storage',
    title: 'Field Photo, Camera & Storage Upload Failures',
    category: 'Media & Storage',
    keywords: [/\bphoto\b/i, /\bcamera\b/i, /\bimage\b/i, /\bupload\b/i, /\bstorage\b/i, /\battachment\b/i],
    suggestedTeam: 'Ops',
  },
  {
    id: 'gps-mapping',
    title: 'Farm Polygon GPS & Location Capture Issues',
    category: 'GPS & Mapping',
    keywords: [/\bgps\b/i, /\bpolygon\b/i, /\blocation\b/i, /\bmap\b/i, /\bcoordinate/i, /\bfarm/i],
    suggestedTeam: 'Conservation',
  },
  {
    id: 'crash-freeze',
    title: 'App Crash, Freeze & Blank Screen Reports',
    category: 'App Stability',
    keywords: [/\bcrash\b/i, /\bfreeze\b/i, /\bfrozen\b/i, /\bblank\b/i, /\bexception\b/i, /\bstuck\b/i],
    suggestedTeam: 'Engineering',
  },
];

function classifyUserReport(desc: string): SemanticRule {
  for (const rule of SEMANTIC_RULES) {
    if (rule.keywords.some((re) => re.test(desc))) {
      return rule;
    }
  }
  return {
    id: 'general-ux',
    title: 'Field Workflow & Usability Reports',
    category: 'General Field UX',
    keywords: [],
    suggestedTeam: 'Ops',
  };
}

const PRE_TERM_REGEX = /(?<![a-z0-9-])pres?(?![a-z0-9-])/i;

export function formatPlainServiceArea(endpoint: string): string {
  const lower = endpoint.toLowerCase();
  if (
    lower.includes('login') ||
    lower.includes('auth') ||
    lower.includes('token') ||
    lower.includes('refresh')
  ) {
    return 'Account Sign-In';
  }
  if (lower.includes('inventory') || lower.includes('bag') || lower.includes('warehouse')) {
    return 'Warehouse & Bag Sync';
  }
  if (PRE_TERM_REGEX.test(lower) || lower.includes('purchase') || lower.includes('payment')) {
    return 'Purchase & Payment Sync';
  }
  if (lower.includes('farmer') || lower.includes('member') || lower.includes('kyc')) {
    return 'Farmer Profile Sync';
  }
  if (
    lower.includes('polygon') ||
    lower.includes('plot') ||
    lower.includes('gps') ||
    lower.includes('map')
  ) {
    return 'Farm Map & GPS Sync';
  }
  if (
    lower.includes('sync') ||
    lower.includes('upload') ||
    lower.includes('media') ||
    lower.includes('photo')
  ) {
    return 'Offline Data & Photo Upload';
  }
  const lastSegment = endpoint
    .split('/')
    .filter((s) => s && !s.startsWith(':') && s !== 'api' && !/^v\d+$/i.test(s))
    .slice(-1)[0];
  if (lastSegment) {
    const clean = lastSegment.replace(/[-_]+/g, ' ');
    return `${clean.charAt(0).toUpperCase()}${clean.slice(1)} Sync`;
  }
  return 'Mobile App Sync';
}

export function inferEndpointSuggestedTeam(endpoint: string): string {
  const lower = endpoint.toLowerCase();
  if (PRE_TERM_REGEX.test(lower) || lower.includes('payment')) return 'Finance';
  if (lower.includes('inventory') || lower.includes('bag')) return 'Logistics';
  return 'Engineering';
}

function severityFromMetrics(
  occurrences: number,
  affectedUsers: number,
  has5xx: boolean
): IssueCluster['severity'] {
  if ((has5xx && occurrences >= 3) || occurrences >= 6 || affectedUsers >= 4) {
    return 'Critical';
  }
  if (occurrences >= 3 || affectedUsers >= 2 || has5xx) return 'High';
  if (occurrences >= 2) return 'Medium';
  return 'Low';
}

export async function runReportedIssuesAnalysis(input: {
  env: IssuesEnvironment;
  days: number;
  limit: number;
  includeStorageAudit: boolean;
}): Promise<IssuesAnalysisReport> {
  const userReportsCollection =
    input.env === 'production'
      ? 'user_error_reports_production'
      : input.env === 'dev'
        ? 'user_error_reports_dev'
        : 'user_error_reports';
  const networkErrorsCollection =
    input.env === 'production'
      ? 'network_errors_production'
      : input.env === 'dev'
        ? 'network_errors_dev'
        : 'network_errors';

  const cutoffMs = Date.now() - input.days * 86400000;

  const [rawUserDocs, rawNetDocs] = await Promise.all([
    safeReadCollection(userReportsCollection, input.limit),
    safeReadCollection(networkErrorsCollection, input.limit),
  ]);

  const parsedUserDrafts = rawUserDocs
    .map(({ id, data }) => {
      const timestamp = parseTimestampIso(data.timestamp);
      const mediaAttachments = Array.isArray(data.media_attachments)
        ? data.media_attachments
            .map((m) => safeStr(m))
            .filter((m): m is string => Boolean(m))
        : [];
      const storageReference = safeStr(data.storage_reference);

      return {
        id,
        description: safeStr(data.description) || 'No description provided',
        userName: safeStr(data.user_name) || 'Anonymous',
        userId: safeStr(data.user_id),
        organisationName: safeStr(data.organisation_name) || 'Unassigned',
        timestamp,
        mediaAttachments,
        storageReference,
        platform: safeStr(data.platform) || 'Unknown',
        model: safeStr(data.model) || 'Unknown',
        osVersion: safeStr(data.os_version) || 'Unknown',
        appVersion: safeStr(data.app_version) || 'Unknown',
        appBuildNumber: safeStr(data.app_build_number),
        status: parseIssueStatus(data.status),
        isArchived: Boolean(data.is_archived),
      };
    })
    .filter((r) => Date.parse(r.timestamp) >= cutoffMs);

  const networkErrors: TreeSytNetworkError[] = rawNetDocs
    .map(({ id, data }) => {
      const timestamp = parseTimestampIso(data.timestamp);
      const endpoint = safeStr(data.endpoint) || '/unknown';
      return {
        id,
        timestamp,
        endpoint,
        normalizedEndpoint: normalizeEndpointPath(endpoint),
        method: (safeStr(data.method) || 'UNKNOWN').toUpperCase(),
        errorCode:
          typeof data.error_code === 'number'
            ? data.error_code
            : Number.parseInt(String(data.error_code ?? '0'), 10) || 0,
        responseMessage: safeStr(data.response_message) || '',
        userName: safeStr(data.user_name) || 'Anonymous',
        userId: safeStr(data.user_id),
        organisationName: safeStr(data.organisation_name) || 'Unassigned',
        platform: safeStr(data.platform) || 'Unknown',
        model: safeStr(data.model) || 'Unknown',
        osVersion: safeStr(data.os_version) || 'Unknown',
        status: parseIssueStatus(data.status),
        isArchived: Boolean(data.is_archived),
        downloadUrl: safeStr(data.download_url),
        agentName: safeStr(data.agent_name),
      };
    })
    .filter((n) => Date.parse(n.timestamp) >= cutoffMs);

  // Resolve up to 30 unique Storage references in parallel
  const storageMetaCache = new Map<string, ResolvedMetadataResult>();
  if (input.includeStorageAudit) {
    const uniquePaths: string[] = [];
    const seen = new Set<string>();
    for (const r of parsedUserDrafts) {
      for (const p of [...r.mediaAttachments, r.storageReference]) {
        if (!p || seen.has(p)) continue;
        seen.add(p);
        uniquePaths.push(p);
        if (uniquePaths.length >= 30) break;
      }
      if (uniquePaths.length >= 30) break;
    }

    const resolvedList = await Promise.allSettled(
      uniquePaths.map(async (p) => ({
        rawPath: p,
        result: await resolveStorageAttachment(p),
      }))
    );
    for (const item of resolvedList) {
      if (item.status === 'fulfilled') {
        storageMetaCache.set(item.value.rawPath, item.value.result);
      }
    }
  }

  let bucketPrefixFileCount: number | null = null;
  if (input.includeStorageAudit) {
    try {
      const [files] = await getStorage()
        .bucket(STORAGE_BUCKET)
        .getFiles({ maxResults: 150, autoPaginate: false });
      bucketPrefixFileCount = files.length;
    } catch {
      bucketPrefixFileCount = null;
    }
  }

  const userReports: TreeSytUserReport[] = parsedUserDrafts.map((r) => {
    const allRefs = Array.from(
      new Set([
        ...r.mediaAttachments,
        ...(r.storageReference ? [r.storageReference] : []),
      ])
    );
    const resolvedAttachments: IssueStorageAttachment[] = allRefs.map((rawPath) => {
      const cached = storageMetaCache.get(rawPath);
      const { directUrl } = extractCleanStoragePath(rawPath);
      const url = cached?.url ?? directUrl;
      const contentType = cached?.contentType ?? null;
      const exists = cached ? cached.exists : Boolean(url);
      return {
        path: rawPath,
        url,
        kind: inferAttachmentKind(rawPath, contentType),
        contentType,
        sizeBytes: cached?.sizeBytes ?? null,
        exists,
        updatedAt: cached?.updatedAt ?? r.timestamp,
        reportId: r.id,
      };
    });
    return {
      ...r,
      resolvedAttachments,
    };
  });

  // Aggregate metrics & clusters identically to domain analyzer
  const statusBreakdown: Record<ReportIssueStatus, number> = {
    pending: 0,
    acknowledged: 0,
    in_progress: 0,
    resolved: 0,
    archived: 0,
  };

  const uniqueUsers = new Set<string>();
  const uniqueOrgs = new Set<string>();
  const orgMap = new Map<
    string,
    { name: string; userReports: number; networkErrors: number }
  >();
  const platformMap = new Map<string, number>();
  const deviceMap = new Map<string, { model: string; platform: string; count: number }>();
  const versionMap = new Map<string, number>();
  let openUserReports = 0;
  let resolvedCount = 0;

  const storageGallery: IssueStorageAttachment[] = [];
  const storageBreakdown = {
    images: { count: 0, bytes: 0 },
    logs: { count: 0, bytes: 0 },
    media: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
    missingRefs: 0,
    bucketPrefixFileCount,
  };

  for (const r of userReports) {
    statusBreakdown[r.status] = (statusBreakdown[r.status] ?? 0) + 1;
    if (r.status === 'resolved') resolvedCount += 1;
    else if (!r.isArchived && r.status !== 'archived') openUserReports += 1;

    const userKey = r.userId || r.userName;
    if (userKey && userKey !== 'Anonymous') uniqueUsers.add(userKey);

    uniqueOrgs.add(r.organisationName);
    const orgRec = orgMap.get(r.organisationName) ?? {
      name: r.organisationName,
      userReports: 0,
      networkErrors: 0,
    };
    orgRec.userReports += 1;
    orgMap.set(r.organisationName, orgRec);

    platformMap.set(r.platform, (platformMap.get(r.platform) ?? 0) + 1);
    const devKey = `${r.platform}::${r.model}`;
    const devRec = deviceMap.get(devKey) ?? {
      model: r.model,
      platform: r.platform,
      count: 0,
    };
    devRec.count += 1;
    deviceMap.set(devKey, devRec);

    if (r.appVersion && r.appVersion !== 'Unknown') {
      versionMap.set(r.appVersion, (versionMap.get(r.appVersion) ?? 0) + 1);
    }

    for (const att of r.resolvedAttachments) {
      storageGallery.push(att);
      if (!att.exists) {
        storageBreakdown.missingRefs += 1;
        continue;
      }
      const bytes = att.sizeBytes ?? 0;
      if (att.kind === 'image') {
        storageBreakdown.images.count += 1;
        storageBreakdown.images.bytes += bytes;
      } else if (att.kind === 'log') {
        storageBreakdown.logs.count += 1;
        storageBreakdown.logs.bytes += bytes;
      } else if (att.kind === 'media') {
        storageBreakdown.media.count += 1;
        storageBreakdown.media.bytes += bytes;
      } else {
        storageBreakdown.other.count += 1;
        storageBreakdown.other.bytes += bytes;
      }
    }
  }

  let criticalNetwork5xx = 0;
  let authFailures4xx = 0;
  const endpointMap = new Map<
    string,
    {
      key: string;
      method: string;
      endpoint: string;
      count: number;
      errorCodes: Set<number>;
      users: Set<string>;
      orgs: Set<string>;
      ids: string[];
      sampleMessage: string;
    }
  >();

  for (const n of networkErrors) {
    if (n.errorCode >= 500) criticalNetwork5xx += 1;
    else if (n.errorCode === 401 || n.errorCode === 403) authFailures4xx += 1;

    const userKey = n.userId || n.userName;
    if (userKey && userKey !== 'Anonymous') uniqueUsers.add(userKey);

    uniqueOrgs.add(n.organisationName);
    const orgRec = orgMap.get(n.organisationName) ?? {
      name: n.organisationName,
      userReports: 0,
      networkErrors: 0,
    };
    orgRec.networkErrors += 1;
    orgMap.set(n.organisationName, orgRec);

    platformMap.set(n.platform, (platformMap.get(n.platform) ?? 0) + 1);

    const key = `${n.method} ${n.normalizedEndpoint}`;
    const existing = endpointMap.get(key) ?? {
      key,
      method: n.method,
      endpoint: n.normalizedEndpoint,
      count: 0,
      errorCodes: new Set<number>(),
      users: new Set<string>(),
      orgs: new Set<string>(),
      ids: [],
      sampleMessage: n.responseMessage || `HTTP ${n.errorCode}`,
    };
    existing.count += 1;
    existing.errorCodes.add(n.errorCode);
    if (userKey) existing.users.add(userKey);
    existing.orgs.add(n.organisationName);
    existing.ids.push(n.id);
    if (n.responseMessage && existing.sampleMessage.startsWith('HTTP ')) {
      existing.sampleMessage = n.responseMessage;
    }
    endpointMap.set(key, existing);
  }

  const allDates = [
    ...userReports.map((r) => Date.parse(r.timestamp)),
    ...networkErrors.map((n) => Date.parse(n.timestamp)),
  ].filter((t) => Number.isFinite(t));
  const anchorMs = allDates.length > 0 ? Math.max(...allDates) : Date.now();
  const dailyMap = new Map<string, { userReports: number; networkErrors: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(anchorMs - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, { userReports: 0, networkErrors: 0 });
  }
  for (const r of userReports) {
    const slot = dailyMap.get(r.timestamp.slice(0, 10));
    if (slot) slot.userReports += 1;
  }
  for (const n of networkErrors) {
    const slot = dailyMap.get(n.timestamp.slice(0, 10));
    if (slot) slot.networkErrors += 1;
  }

  const userClusterMap = new Map<
    string,
    {
      rule: SemanticRule;
      reports: TreeSytUserReport[];
      users: Set<string>;
      orgs: Set<string>;
      versions: Set<string>;
      attachments: number;
    }
  >();
  for (const r of userReports) {
    if (r.status === 'resolved' || r.isArchived) continue;
    const rule = classifyUserReport(r.description);
    const bucket = userClusterMap.get(rule.id) ?? {
      rule,
      reports: [],
      users: new Set<string>(),
      orgs: new Set<string>(),
      versions: new Set<string>(),
      attachments: 0,
    };
    bucket.reports.push(r);
    if (r.userId || r.userName) bucket.users.add(r.userId || r.userName);
    if (r.organisationName) bucket.orgs.add(r.organisationName);
    if (r.appVersion && r.appVersion !== 'Unknown') bucket.versions.add(r.appVersion);
    bucket.attachments += r.resolvedAttachments.filter((a) => a.exists).length;
    userClusterMap.set(rule.id, bucket);
  }

  const clusters: IssueCluster[] = [];
  for (const bucket of userClusterMap.values()) {
    const occurrences = bucket.reports.length;
    const affectedUsers = bucket.users.size;
    const severity = severityFromMetrics(occurrences, affectedUsers, false);
    const sampleIds = bucket.reports.slice(0, 4).map((r) => r.id);
    const orgs = Array.from(bucket.orgs).slice(0, 4);
    const versions = Array.from(bucket.versions).slice(0, 3);
    const sampleQuotes = bucket.reports
      .slice(0, 2)
      .map(
        (r) =>
          `- "${r.description.slice(0, 140)}" (${r.organisationName}, v${r.appVersion})`
      )
      .join('\n');

    clusters.push({
      id: `cluster-user-${bucket.rule.id}`,
      title: bucket.rule.title,
      category: bucket.rule.category,
      severity,
      source: 'user_reports',
      occurrences,
      affectedUsers,
      affectedOrgs: orgs,
      topVersions: versions,
      sampleReportIds: sampleIds,
      attachmentCount: bucket.attachments,
      summary: `${occurrences} open field report(s) from ${affectedUsers} user(s) across ${orgs.join(', ') || 'multiple orgs'} with ${bucket.attachments} uploaded screenshot(s) & attachment(s).`,
      suggestedTeam: bucket.rule.suggestedTeam,
      suggestedPriority:
        severity === 'Critical' || severity === 'High'
          ? 'Requester scored P1'
          : 'Requester scored P2',
      draftRequestTitle: `Fix TreeSyt ${bucket.rule.title}`,
      draftRequestProblem: `Field issue analysis (${input.env} workspace, last ${input.days} days) surfaced ${occurrences} open user reports affecting ${affectedUsers} user(s) across ${orgs.join(', ') || 'TreeSyt field orgs'} (${bucket.attachments} uploaded attachment(s)).\n\nTop reported symptoms:\n${sampleQuotes}\n\nSample report IDs: ${sampleIds.join(', ')}.`,
    });
  }

  for (const ep of endpointMap.values()) {
    const has5xx = Array.from(ep.errorCodes).some((c) => c >= 500);
    if (ep.count < 2 && !has5xx) continue;
    const severity = severityFromMetrics(ep.count, ep.users.size, has5xx);
    const codes = Array.from(ep.errorCodes).sort((a, b) => a - b);
    const orgs = Array.from(ep.orgs).slice(0, 4);
    const plainServiceArea = formatPlainServiceArea(ep.endpoint);
    const suggestedTeam = inferEndpointSuggestedTeam(ep.endpoint);

    clusters.push({
      id: `cluster-net-${ep.key.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`,
      title: `Connection Failure: ${plainServiceArea}`,
      category: 'Connection & Sync Errors',
      severity,
      source: 'network_errors',
      occurrences: ep.count,
      affectedUsers: ep.users.size,
      affectedOrgs: orgs,
      topVersions: [],
      sampleReportIds: ep.ids.slice(0, 4),
      attachmentCount: 0,
      summary: `${ep.count} failure(s) (error code ${codes.join(', ')}) impacting ${ep.users.size} user(s). Sample: ${ep.sampleMessage}`,
      suggestedTeam,
      suggestedPriority:
        severity === 'Critical' || severity === 'High'
          ? 'Requester scored P1'
          : 'Requester scored P2',
      draftRequestTitle: `Fix TreeSyt ${plainServiceArea} (${codes.join('/')})`,
      draftRequestProblem: `Field connection summary (${input.env} workspace, last ${input.days} days) logged ${ep.count} failure(s) during ${plainServiceArea} (error code ${codes.join(', ')}), affecting ${ep.users.size} field user(s) across ${orgs.join(', ') || 'TreeSyt orgs'}.\n\nRepresentative error message: ${ep.sampleMessage}\nSample report IDs: ${ep.ids.slice(0, 4).join(', ')}.`,
    });
  }

  const severityRank: Record<IssueCluster['severity'], number> = {
    Critical: 4,
    High: 3,
    Medium: 2,
    Low: 1,
  };
  clusters.sort(
    (a, b) =>
      severityRank[b.severity] - severityRank[a.severity] ||
      b.occurrences - a.occurrences
  );

  const totalStorageFiles =
    storageBreakdown.images.count +
    storageBreakdown.logs.count +
    storageBreakdown.media.count +
    storageBreakdown.other.count;
  const totalStorageBytes =
    storageBreakdown.images.bytes +
    storageBreakdown.logs.bytes +
    storageBreakdown.media.bytes +
    storageBreakdown.other.bytes;

  return {
    env: input.env,
    days: input.days,
    generatedAt: new Date().toISOString(),
    sourceMode: 'live',
    collectionsRead: {
      userReports: userReportsCollection,
      networkErrors: networkErrorsCollection,
      storageBucket: STORAGE_BUCKET,
    },
    kpis: {
      totalUserReports: userReports.length,
      totalNetworkErrors: networkErrors.length,
      openUserReports,
      resolvedRatePercent:
        userReports.length > 0
          ? Math.round((resolvedCount / userReports.length) * 100)
          : 0,
      uniqueAffectedUsers: uniqueUsers.size,
      uniqueOrganisations: uniqueOrgs.size,
      criticalNetwork5xx,
      authFailures4xx,
      totalStorageFiles,
      totalStorageBytes,
      missingStorageRefs: storageBreakdown.missingRefs,
    },
    statusBreakdown,
    dailyTrend: Array.from(dailyMap.entries()).map(([date, counts]) => ({
      date,
      ...counts,
    })),
    topEndpoints: Array.from(endpointMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
      .map((ep) => ({
        key: ep.key,
        method: ep.method,
        endpoint: ep.endpoint,
        count: ep.count,
        errorCodes: Array.from(ep.errorCodes).sort((a, b) => a - b),
        affectedUsers: ep.users.size,
        sampleMessage: ep.sampleMessage,
      })),
    topOrganisations: Array.from(orgMap.values())
      .map((o) => ({ ...o, total: o.userReports + o.networkErrors }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8),
    platformBreakdown: Array.from(platformMap.entries())
      .map(([platform, count]) => ({ platform, count }))
      .sort((a, b) => b.count - a.count),
    topDevices: Array.from(deviceMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    topAppVersions: Array.from(versionMap.entries())
      .map(([version, count]) => ({ version, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    storageBreakdown,
    clusters,
    userReports,
    networkErrors,
    storageGallery: storageGallery.sort((a, b) =>
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    ),
  };
}
