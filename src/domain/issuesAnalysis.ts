import type {
  IssueCluster,
  IssuesAnalysisReport,
  IssuesEnvironment,
  IssueStorageAttachment,
  ReportIssueStatus,
  TeamName,
  TreeSytNetworkError,
  TreeSytUserReport,
} from './types';

export function normalizeEndpointPath(raw: string): string {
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

const PRE_TERM_REGEX = /(?<![a-z0-9-])pres?(?![a-z0-9-])/i;

export function formatPlainServiceArea(
  endpoint: string,
  lang: 'en' | 'fr' = 'en'
): string {
  const lower = (endpoint || '').toLowerCase();
  if (
    lower.includes('login') ||
    lower.includes('auth') ||
    lower.includes('token') ||
    lower.includes('refresh')
  ) {
    return lang === 'fr' ? 'Connexion au compte' : 'Account Sign-In';
  }
  if (
    lower.includes('inventory') ||
    lower.includes('bag') ||
    lower.includes('warehouse')
  ) {
    return lang === 'fr'
      ? 'Synchronisation entrepôt et sacs'
      : 'Warehouse & Bag Sync';
  }
  if (
    PRE_TERM_REGEX.test(lower) ||
    lower.includes('purchase') ||
    lower.includes('payment')
  ) {
    return lang === 'fr'
      ? 'Synchronisation achats et paiements'
      : 'Purchase & Payment Sync';
  }
  if (
    lower.includes('farmer') ||
    lower.includes('member') ||
    lower.includes('kyc')
  ) {
    return lang === 'fr'
      ? 'Synchronisation profils producteurs'
      : 'Farmer Profile Sync';
  }
  if (
    lower.includes('polygon') ||
    lower.includes('plot') ||
    lower.includes('gps') ||
    lower.includes('map')
  ) {
    return lang === 'fr'
      ? 'Cartographie GPS et parcelles'
      : 'Farm Map & GPS Sync';
  }
  if (
    lower.includes('sync') ||
    lower.includes('upload') ||
    lower.includes('media') ||
    lower.includes('photo')
  ) {
    return lang === 'fr'
      ? 'Données hors ligne et envoi de photos'
      : 'Offline Data & Photo Upload';
  }
  const lastSegment = (endpoint || '')
    .split('/')
    .filter((s) => s && !s.startsWith(':') && s !== 'api' && !/^v\d+$/i.test(s))
    .slice(-1)[0];
  if (lastSegment) {
    const clean = lastSegment.replace(/[-_]+/g, ' ');
    const titled = `${clean.charAt(0).toUpperCase()}${clean.slice(1)}`;
    return lang === 'fr' ? `Synchronisation ${titled}` : `${titled} Sync`;
  }
  return lang === 'fr' ? 'Synchronisation mobile' : 'Mobile App Sync';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

interface SemanticClusterRule {
  id: string;
  title: string;
  category: string;
  keywords: RegExp[];
  suggestedTeam: TeamName;
}

const SEMANTIC_RULES: SemanticClusterRule[] = [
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

function classifyUserReport(desc: string): SemanticClusterRule {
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

export function buildIssuesAnalysis(params: {
  env: IssuesEnvironment;
  days: number;
  sourceMode: 'live' | 'sandbox';
  collectionsRead: {
    userReports: string;
    networkErrors: string;
    storageBucket: string;
  };
  userReports: TreeSytUserReport[];
  networkErrors: TreeSytNetworkError[];
  bucketPrefixFileCount?: number | null;
}): IssuesAnalysisReport {
  const {
    env,
    days,
    sourceMode,
    collectionsRead,
    userReports,
    networkErrors,
    bucketPrefixFileCount = null,
  } = params;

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
    if (r.status === 'resolved') {
      resolvedCount += 1;
    } else if (!r.isArchived && r.status !== 'archived') {
      openUserReports += 1;
    }

    const userKey = r.userId || r.userName;
    if (userKey && userKey !== 'Anonymous') uniqueUsers.add(userKey);

    const org = r.organisationName || 'Unassigned';
    uniqueOrgs.add(org);
    const orgRec = orgMap.get(org) ?? { name: org, userReports: 0, networkErrors: 0 };
    orgRec.userReports += 1;
    orgMap.set(org, orgRec);

    const plat = r.platform || 'Unknown';
    platformMap.set(plat, (platformMap.get(plat) ?? 0) + 1);

    const devKey = `${plat}::${r.model || 'Unknown'}`;
    const devRec = deviceMap.get(devKey) ?? {
      model: r.model || 'Unknown',
      platform: plat,
      count: 0,
    };
    devRec.count += 1;
    deviceMap.set(devKey, devRec);

    if (r.appVersion) {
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
    else if (n.errorCode === 401 || n.errorCode === 403) {
      authFailures4xx += 1;
    }

    const userKey = n.userId || n.userName;
    if (userKey && userKey !== 'Anonymous') uniqueUsers.add(userKey);

    const org = n.organisationName || 'Unassigned';
    uniqueOrgs.add(org);
    const orgRec = orgMap.get(org) ?? { name: org, userReports: 0, networkErrors: 0 };
    orgRec.networkErrors += 1;
    orgMap.set(org, orgRec);

    const plat = n.platform || 'Unknown';
    platformMap.set(plat, (platformMap.get(plat) ?? 0) + 1);

    const normalized = n.normalizedEndpoint || normalizeEndpointPath(n.endpoint);
    const key = `${n.method} ${normalized}`;
    const existing = endpointMap.get(key) ?? {
      key,
      method: n.method,
      endpoint: normalized,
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
    existing.orgs.add(org);
    existing.ids.push(n.id);
    if (n.responseMessage && existing.sampleMessage.startsWith('HTTP ')) {
      existing.sampleMessage = n.responseMessage;
    }
    endpointMap.set(key, existing);
  }

  // 14-day daily trend anchored to latest report timestamp (or today)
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
    const key = r.timestamp.slice(0, 10);
    const slot = dailyMap.get(key);
    if (slot) slot.userReports += 1;
  }
  for (const n of networkErrors) {
    const key = n.timestamp.slice(0, 10);
    const slot = dailyMap.get(key);
    if (slot) slot.networkErrors += 1;
  }

  // Semantic clustering of user reports
  const userClusterMap = new Map<
    string,
    {
      rule: SemanticClusterRule;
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
    if (r.appVersion) bucket.versions.add(r.appVersion);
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
      .map((r) => `- "${r.description.slice(0, 140)}" (${r.organisationName}, v${r.appVersion || 'unknown'})`)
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
      summary: `${occurrences} open field report(s) from ${affectedUsers} user(s) across ${orgs.join(', ') || 'multiple teams'} with ${bucket.attachments} attached screenshot/log file(s).`,
      suggestedTeam: bucket.rule.suggestedTeam,
      suggestedPriority:
        severity === 'Critical'
          ? 'Requester scored P1'
          : severity === 'High'
            ? 'Requester scored P1'
            : 'Requester scored P2',
      draftRequestTitle: `Fix TreeSyt ${bucket.rule.title}`,
      draftRequestProblem: `Field issue review (last ${days} days) surfaced ${occurrences} open reports affecting ${affectedUsers} user(s) across ${orgs.join(', ') || 'TreeSyt field teams'} (${bucket.attachments} attached file(s)).\n\nTop reported symptoms:\n${sampleQuotes}\n\nReference IDs: ${sampleIds.join(', ')}.`,
    });
  }

  // Endpoint failure clusters
  for (const ep of endpointMap.values()) {
    const has5xx = Array.from(ep.errorCodes).some((c) => c >= 500);
    if (ep.count < 2 && !has5xx) continue;
    const severity = severityFromMetrics(ep.count, ep.users.size, has5xx);
    const codes = Array.from(ep.errorCodes).sort((a, b) => a - b);
    const orgs = Array.from(ep.orgs).slice(0, 4);
    const plainServiceArea = formatPlainServiceArea(ep.endpoint);
    const suggestedTeam: TeamName = PRE_TERM_REGEX.test(ep.endpoint) || ep.endpoint.toLowerCase().includes('payment')
      ? 'Finance'
      : ep.endpoint.toLowerCase().includes('inventory') || ep.endpoint.toLowerCase().includes('bag')
        ? 'Logistics'
        : 'Engineering';

    clusters.push({
      id: `cluster-net-${ep.key.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`,
      title: `Connection Failure: ${plainServiceArea}`,
      category: 'Connection Errors',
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
      draftRequestProblem: `Mobile connection summary recorded ${ep.count} failure(s) during ${plainServiceArea} (error code ${codes.join(', ')}), affecting ${ep.users.size} field user(s) across ${orgs.join(', ') || 'TreeSyt teams'}.\n\nRepresentative error message: ${ep.sampleMessage}\nSample report IDs: ${ep.ids.slice(0, 4).join(', ')}.`,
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
    env,
    days,
    generatedAt: new Date().toISOString(),
    sourceMode,
    collectionsRead,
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
