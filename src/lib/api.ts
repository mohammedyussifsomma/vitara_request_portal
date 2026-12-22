import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import type {
  AiAssessment,
  AiSettings,
  AttachmentMimeType,
  AutomationLogEntry,
  ConnectorPublicConfig,
  DecisionFramework,
  HistoryEntry,
  IntakeLogEntry,
  IntakeSettings,
  IssuesAnalysisReport,
  IssuesEnvironment,
  PortalNotification,
  PortalPermission,
  PrdDocument,
  RequestAttachmentImage,
  RequestAttachmentMeta,
  RequestRecord,
  RoadmapItem,
  RoleInvite,
  TeamName,
  UserProfile,
  UserRole,
  VisionConfig,
} from '@/domain/types';
import { firebaseFunctions, firestoreDb, IS_STAGING } from './firebase';

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function extractErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; code?: string };
    if (typeof e.message === 'string' && e.message.length > 0) {
      return e.message.replace(/^FirebaseError:\s*/i, '');
    }
  }
  return 'An unexpected error occurred.';
}

function mapAttachmentMeta(raw: unknown): RequestAttachmentMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const mime = obj.mimeType;
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    return null;
  }
  const fileName = typeof obj.fileName === 'string' ? obj.fileName : '';
  const sizeBytes = typeof obj.sizeBytes === 'number' ? obj.sizeBytes : 0;
  if (!fileName || sizeBytes <= 0) return null;
  return { fileName, mimeType: mime, sizeBytes };
}

function mapRequestDoc(id: string, data: Record<string, unknown>): RequestRecord {
  return {
    id,
    displayId: String(data.displayId ?? id),
    title: String(data.title ?? ''),
    problem: String(data.problem ?? ''),
    team: String(data.team ?? 'Ops'),
    requesterUid: String(data.requesterUid ?? ''),
    requesterName: String(data.requesterName ?? 'Vitara User'),
    source: String(data.source ?? 'VitaraRequestPortal'),
    status: (data.status as RequestRecord['status']) ?? 'Submitted',
    priority: String(data.priority ?? 'Not yet assigned'),
    roadmapLink: (data.roadmapLink as string | null) ?? null,
    timingType: (data.timingType as RequestRecord['timingType']) ?? 'not_estimated',
    timingLabel: (data.timingLabel as string | null) ?? null,
    timingEndDate: (data.timingEndDate as string | null) ?? null,
    nextReview: (data.nextReview as string | null) ?? null,
    nextReviewDate: (data.nextReviewDate as string | null) ?? null,
    complianceCheck: Boolean(data.complianceCheck),
    complianceNote: (data.complianceNote as string | null) ?? null,
    visibility: (data.visibility as RequestRecord['visibility']) ?? 'team',
    latestUpdate: String(data.latestUpdate ?? ''),
    latestUpdateAt: toIso(data.latestUpdateAt),
    latestUpdateBy: String(data.latestUpdateBy ?? 'Product Team'),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    aiAssessment: (data.aiAssessment as AiAssessment | null) ?? null,
    impactedUnits: Array.isArray(data.impactedUnits)
      ? (data.impactedUnits as RequestRecord['impactedUnits'])
      : [],
    impactedUnitNames: Array.isArray(data.impactedUnitNames)
      ? (data.impactedUnitNames as TeamName[])
      : [],
    watchers: Array.isArray(data.watchers) ? (data.watchers as string[]) : [],
    linkedPrdIds: Array.isArray(data.linkedPrdIds)
      ? (data.linkedPrdIds as string[])
      : [],
    linkedRoadmapId: (data.linkedRoadmapId as string | null) ?? null,
    attachment: mapAttachmentMeta(data.attachment),
  };
}

export function subscribeToRequests(
  uid: string,
  role: UserRole,
  unit: TeamName | null,
  onData: (items: RequestRecord[], allBucketsLoaded?: boolean) => void,
  onError: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => {};

  const reqCol = collection(firestoreDb, 'requests');

  if (role === 'admin' || role === 'super_admin') {
    const q = query(reqCol, orderBy('updatedAt', 'desc'), limit(200));
    let settled = false;
    return onSnapshot(
      q,
      (snap) => {
        settled = true;
        onData(
          snap.docs.map((d) => mapRequestDoc(d.id, d.data())),
          true
        );
      },
      (err) => {
        if (!settled) {
          settled = true;
          onData([], true);
        }
        onError(extractErrorMessage(err));
      }
    );
  }

  const expectedKeys = new Set<string>(['team', 'mine']);
  if (role === 'unit_lead' && unit) {
    expectedKeys.add('unit');
  }
  const loadedKeys = new Set<string>();
  const buckets = new Map<string, Map<string, RequestRecord>>();
  const emitMerged = () => {
    const merged = new Map<string, RequestRecord>();
    for (const m of buckets.values()) {
      for (const [id, rec] of m.entries()) {
        merged.set(id, rec);
      }
    }
    const sorted = Array.from(merged.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    onData(sorted, loadedKeys.size >= expectedKeys.size);
  };

  const unsubs: Unsubscribe[] = [];

  const listen = (key: string, q: ReturnType<typeof query>) => {
    buckets.set(key, new Map());
    const unsub = onSnapshot(
      q,
      (snap) => {
        const m = new Map<string, RequestRecord>();
        for (const d of snap.docs) {
          m.set(d.id, mapRequestDoc(d.id, d.data() as Record<string, unknown>));
        }
        buckets.set(key, m);
        loadedKeys.add(key);
        emitMerged();
      },
      (err) => {
        buckets.set(key, new Map());
        loadedKeys.add(key);
        emitMerged();
        onError(extractErrorMessage(err));
      }
    );
    unsubs.push(unsub);
  };

  listen(
    'team',
    query(
      reqCol,
      where('visibility', '==', 'team'),
      orderBy('updatedAt', 'desc'),
      limit(200)
    )
  );
  listen(
    'mine',
    query(
      reqCol,
      where('requesterUid', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(200)
    )
  );

  if (role === 'unit_lead' && unit) {
    listen(
      'unit',
      query(
        reqCol,
        where('impactedUnitNames', 'array-contains', unit),
        orderBy('updatedAt', 'desc'),
        limit(200)
      )
    );
  }

  return () => {
    for (const u of unsubs) u();
  };
}

export function subscribeToHistory(
  requestId: string,
  onData: (entries: HistoryEntry[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => {};
  const q = query(
    collection(firestoreDb, 'requests', requestId, 'history'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            type: (data.type as HistoryEntry['type']) ?? 'updated',
            actorUid: String(data.actorUid ?? ''),
            actorName: String(data.actorName ?? 'Vitara User'),
            actorRole: (data.actorRole as UserRole) ?? 'employee',
            reason: String(data.reason ?? ''),
            changes: Array.isArray(data.changes)
              ? (data.changes as HistoryEntry['changes'])
              : [],
            createdAt: toIso(data.createdAt),
          };
        })
      );
    },
    (err) => onError(extractErrorMessage(err))
  );
}

export async function fetchRequestAttachment(
  requestId: string
): Promise<RequestAttachmentImage | null> {
  if (!firestoreDb) return null;
  const snap = await getDoc(
    doc(firestoreDb, 'requests', requestId, 'attachments', 'primary')
  );
  if (!snap.exists()) return null;
  const data = snap.data();
  const mime = data.mimeType as AttachmentMimeType;
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    return null;
  }
  const dataUrl = typeof data.dataUrl === 'string' ? data.dataUrl : '';
  if (!dataUrl.startsWith(`data:${mime};base64,`)) return null;
  return {
    fileName: String(data.fileName ?? 'image'),
    mimeType: mime,
    sizeBytes: Number(data.sizeBytes ?? 0),
    dataUrl,
  };
}

export function subscribeToVision(
  canViewVision: boolean,
  canViewAiTools: boolean,
  onData: (v: VisionConfig | null) => void,
  onIntake: (s: IntakeSettings | null) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => {};
  const u1 = canViewVision
    ? onSnapshot(
        doc(firestoreDb, 'vision_config', 'active'),
        (snap) => {
          if (!snap.exists()) {
            onData(null);
            return;
          }
          const d = snap.data();
          onData({
            id: snap.id,
            visionStatement: String(d.visionStatement ?? ''),
            missionSummary: String(d.missionSummary ?? ''),
            quarterLabel: String(d.quarterLabel ?? ''),
            topPriorities: Array.isArray(d.topPriorities)
              ? d.topPriorities
              : [],
            documentTitle: String(d.documentTitle ?? 'Vision Charter.md'),
            documentContent: String(d.documentContent ?? ''),
            externalDocUrl: (d.externalDocUrl as string | null) ?? null,
            updatedAt: toIso(d.updatedAt),
            updatedBy: String(d.updatedBy ?? ''),
          });
        },
        (err) => {
          onData(null);
          onError?.(extractErrorMessage(err));
        }
      )
    : (() => {
        onData(null);
        return () => {};
      })();
  const u2 = canViewAiTools
    ? onSnapshot(
        doc(firestoreDb, 'vision_config', 'intake_public'),
        (snap) => {
          if (!snap.exists()) {
            onIntake(null);
            return;
          }
          const d = snap.data();
          onIntake({
            googleFormUrl: String(d.googleFormUrl ?? ''),
            hasSecret: Boolean(d.hasSecret),
            updatedAt: d.updatedAt ? toIso(d.updatedAt) : null,
          });
        },
        (err) => {
          onIntake(null);
          onError?.(extractErrorMessage(err));
        }
      )
    : (() => {
        onIntake(null);
        return () => {};
      })();
  return () => {
    u1();
    u2();
  };
}

export function subscribeToPrds(
  enabled: boolean,
  onData: (items: PrdDocument[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !enabled) {
    onData([]);
    return () => {};
  }
  const q = query(collection(firestoreDb, 'product_prds'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            code: String(x.code ?? ''),
            title: String(x.title ?? ''),
            ownerTeam: (x.ownerTeam as TeamName) ?? 'Product Committee',
            status: (x.status as PrdDocument['status']) ?? 'Draft',
            summary: String(x.summary ?? ''),
            content: String(x.content ?? ''),
            externalUrl: (x.externalUrl as string | null) ?? null,
            linkedRequestIds: Array.isArray(x.linkedRequestIds)
              ? (x.linkedRequestIds as string[])
              : [],
            updatedAt: toIso(x.updatedAt),
            updatedBy: String(x.updatedBy ?? ''),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToRoadmap(
  enabled: boolean,
  onData: (items: RoadmapItem[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !enabled) {
    onData([]);
    return () => {};
  }
  const q = query(collection(firestoreDb, 'roadmap_items'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            code: String(x.code ?? ''),
            title: String(x.title ?? ''),
            quarter: (x.quarter as RoadmapItem['quarter']) ?? 'Q1 2027',
            pillar: String(x.pillar ?? ''),
            ownerTeam: (x.ownerTeam as TeamName) ?? 'Engineering',
            status: (x.status as RoadmapItem['status']) ?? 'Planned',
            description: String(x.description ?? ''),
            sourceDoc: String(x.sourceDoc ?? ''),
            linkedRequestIds: Array.isArray(x.linkedRequestIds)
              ? (x.linkedRequestIds as string[])
              : [],
            updatedAt: toIso(x.updatedAt),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToFramework(
  enabled: boolean,
  onData: (fw: DecisionFramework | null) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !enabled) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(firestoreDb, 'decision_framework', 'active'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        id: snap.id,
        name: String(d.name ?? ''),
        description: String(d.description ?? ''),
        sprintCapacityPoints: Number(d.sprintCapacityPoints ?? 40),
        criteria: Array.isArray(d.criteria) ? d.criteria : [],
        updatedAt: toIso(d.updatedAt),
        updatedBy: String(d.updatedBy ?? ''),
      });
    },
    (err) => {
      onData(null);
      onError?.(extractErrorMessage(err));
    }
  );
}

export function subscribeToNotifications(
  uid: string,
  onData: (items: PortalNotification[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => {};
  const q = query(
    collection(firestoreDb, 'notifications'),
    where('recipientUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            recipientUid: String(x.recipientUid ?? ''),
            type: (x.type as PortalNotification['type']) ?? 'status_evolution',
            requestId: String(x.requestId ?? ''),
            requestDisplayId: String(x.requestDisplayId ?? ''),
            requestTitle: String(x.requestTitle ?? ''),
            message: String(x.message ?? ''),
            read: Boolean(x.read),
            createdAt: toIso(x.createdAt),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToIntakeLogs(
  isAdmin: boolean,
  onData: (items: IntakeLogEntry[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !isAdmin) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(firestoreDb, 'intake_logs'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            source: (x.source as IntakeLogEntry['source']) ?? 'Portal',
            displayId: String(x.displayId ?? ''),
            title: String(x.title ?? ''),
            team: (x.team as TeamName) ?? 'Ops',
            requesterName: String(x.requesterName ?? ''),
            aiScore: Number(x.aiScore ?? 0),
            status: (x.status as IntakeLogEntry['status']) ?? 'accepted',
            createdAt: toIso(x.createdAt),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToAiSettings(
  onData: (settings: AiSettings | null) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => {};
  return onSnapshot(
    doc(firestoreDb, 'integrations_public', 'ai_settings'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        model: (d.model as AiSettings['model']) ?? 'gemini-2.5-flash',
        backend: (d.backend as AiSettings['backend']) ?? 'firebase_google_ai',
        autoScoreOnSubmit: d.autoScoreOnSubmit !== false,
        autoDetectImpactedUnits: d.autoDetectImpactedUnits !== false,
        autoFlagCompliance: d.autoFlagCompliance !== false,
        autoWeeklyDigest: d.autoWeeklyDigest !== false,
        updatedAt: toIso(d.updatedAt),
        updatedBy: String(d.updatedBy ?? ''),
      });
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToConnectors(
  isAdmin: boolean,
  onData: (items: ConnectorPublicConfig[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !isAdmin) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    doc(firestoreDb, 'integrations_public', 'connectors'),
    (snap) => {
      if (!snap.exists()) {
        onData([]);
        return;
      }
      const items = Array.isArray(snap.data()?.items)
        ? (snap.data()?.items as ConnectorPublicConfig[])
        : [];
      onData(items);
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToAutomationLogs(
  isAdmin: boolean,
  onData: (items: AutomationLogEntry[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !isAdmin) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(firestoreDb, 'automation_logs'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            connectorId: String(x.connectorId ?? ''),
            connectorName: String(x.connectorName ?? ''),
            provider: (x.provider as AutomationLogEntry['provider']) ?? 'generic_webhook',
            event: String(x.event ?? ''),
            status: (x.status as AutomationLogEntry['status']) ?? 'sent',
            detail: String(x.detail ?? ''),
            requestDisplayId: (x.requestDisplayId as string | null) ?? null,
            createdAt: toIso(x.createdAt),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

export function subscribeToUserProfiles(
  isSuperAdmin: boolean,
  onData: (items: UserProfile[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!firestoreDb || !isSuperAdmin) {
    onData([]);
    return () => {};
  }
  const q = query(collection(firestoreDb, 'user_profiles'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            uid: d.id,
            displayName: String(x.displayName ?? 'Vitara User'),
            role: (x.role as UserRole) ?? 'employee',
            unit: (x.unit as TeamName | null) ?? null,
            permissions: Array.isArray(x.permissions)
              ? (x.permissions as PortalPermission[])
              : [],
            updatedAt: toIso(x.updatedAt),
          };
        })
      );
    },
    (err) => onError?.(extractErrorMessage(err))
  );
}

async function callFn<Req, Res>(name: string, payload: Req): Promise<Res> {
  if (!firebaseFunctions) {
    throw new Error('Firebase is not initialized.');
  }
  const fn = httpsCallable<unknown, Res>(firebaseFunctions, name);
  const finalPayload =
    IS_STAGING &&
    (payload === null ||
      payload === undefined ||
      (typeof payload === 'object' && !Array.isArray(payload)))
      ? { ...((payload as Record<string, unknown>) ?? {}), __env: 'staging' }
      : payload;
  const res = await fn(finalPayload);
  return res.data;
}

export const api = {
  syncUserProfile: () =>
    callFn<
      Record<string, never>,
      {
        role: UserRole;
        unit: TeamName | null;
        permissions: PortalPermission[];
        claimUpdated: boolean;
      }
    >('vrpSyncUserProfile', {}),
  createRequest: (payload: unknown) =>
    callFn<
      unknown,
      { id: string; displayId: string; aiAssessment: AiAssessment }
    >('vrpCreateRequest', payload),
  updateRequest: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpUpdateRequest', payload),
  declineRequest: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpDeclineRequest', payload),
  withdrawRequest: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpWithdrawRequest', payload),
  toggleWatchRequest: (requestId: string) =>
    callFn<{ requestId: string }, { watching: boolean }>(
      'vrpToggleWatchRequest',
      { requestId }
    ),
  respondUnitImpact: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpRespondUnitImpact', payload),
  rescoreRequest: (requestId: string) =>
    callFn<{ requestId: string }, { aiAssessment: AiAssessment }>(
      'vrpRescoreRequest',
      { requestId }
    ),
  updateVisionConfig: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpUpdateVisionConfig', payload),
  upsertPrd: (payload: unknown) =>
    callFn<unknown, { id: string }>('vrpUpsertPrd', payload),
  ingestRoadmapDoc: (payload: unknown) =>
    callFn<unknown, { count: number }>('vrpIngestRoadmapDoc', payload),
  updateDecisionFramework: (payload: unknown) =>
    callFn<unknown, { ok: boolean }>('vrpUpdateDecisionFramework', payload),
  markNotificationsRead: (payload: {
    notificationId?: string;
    markAll?: boolean;
  }) =>
    callFn<typeof payload, { updated: number }>(
      'vrpMarkNotificationsRead',
      payload
    ),
  setUserRole: (payload: {
    email: string;
    displayName?: string | null;
    role: UserRole;
    unit?: TeamName | null;
    permissions?: PortalPermission[];
  }) =>
    callFn<
      typeof payload,
      {
        uid: string | null;
        inviteId?: string | null;
        pending?: boolean;
        email?: string;
        role: UserRole;
        unit: TeamName | null;
        permissions: PortalPermission[];
      }
    >('vrpSetUserRole', payload),
  listRoleInvites: () =>
    callFn<
      Record<string, never>,
      {
        invites: RoleInvite[];
        userEmails: Record<string, string>;
        // Missing until the matching Cloud Functions version is deployed
        primarySuperAdminEmail?: string;
        superAdminEmails?: string[];
      }
    >('vrpListRoleInvites', {}),
  deleteRoleInvite: (inviteId: string) =>
    callFn<{ inviteId: string }, { ok: boolean }>('vrpDeleteRoleInvite', {
      inviteId,
    }),
  configureIntakeSettings: (payload: {
    googleFormUrl: string;
    rotateSecret?: boolean;
  }) =>
    callFn<typeof payload, { ok: boolean; plainSecret: string | null }>(
      'vrpConfigureIntakeSettings',
      payload
    ),
  seedPortalData: (mode: 'seed' | 'reset') =>
    callFn<{ mode: 'seed' | 'reset' }, { ok: boolean; count: number }>(
      'vrpSeedPortalData',
      { mode }
    ),
  configureAiSettings: (payload: Omit<AiSettings, 'updatedAt' | 'updatedBy'>) =>
    callFn<typeof payload, AiSettings>('vrpConfigureAiSettings', payload),
  upsertConnector: (payload: unknown) =>
    callFn<unknown, { connector: ConnectorPublicConfig }>(
      'vrpUpsertConnector',
      payload
    ),
  deleteConnector: (connectorId: string) =>
    callFn<{ connectorId: string }, { ok: boolean }>(
      'vrpDeleteConnector',
      { connectorId }
    ),
  testConnector: (connectorId: string) =>
    callFn<
      { connectorId: string },
      { ok: boolean; statusCode: number; detail: string }
    >('vrpTestConnector', { connectorId }),
  bulkImportRequests: (payload: unknown) =>
    callFn<unknown, { count: number; displayIds: string[] }>(
      'vrpBulkImportRequests',
      payload
    ),
  importGoogleDoc: (payload: unknown) =>
    callFn<
      unknown,
      { ok: boolean; target: string; title: string; chars: number }
    >('vrpImportGoogleDoc', payload),
  runAutomationSweep: () =>
    callFn<
      Record<string, never>,
      {
        openCount: number;
        staleCount: number;
        pendingUnits: string[];
        summary: string;
      }
    >('vrpRunAutomationSweep', {}),
  analyzeReportedIssues: (payload: {
    env: IssuesEnvironment;
    days: number;
    limit?: number;
    includeStorageAudit?: boolean;
  }) =>
    callFn<typeof payload, IssuesAnalysisReport>(
      'vrpAnalyzeReportedIssues',
      payload
    ),
};
