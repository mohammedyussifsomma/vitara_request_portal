import crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onRequest } from 'firebase-functions/v2/https';
import {
  scoreRequestWithAi,
  type FrameworkContext,
  type RoadmapContextItem,
  type VisionContext,
} from './aiEngine';
import { parseRoadmapText } from './roadmapParser';
import {
  configureIntakeSettingsSchema,
  createRequestSchema,
  declineRequestSchema,
  googleFormWebhookSchema,
  ingestRoadmapSchema,
  markNotificationsReadSchema,
  rescoreRequestSchema,
  respondUnitImpactSchema,
  seedPortalSchema,
  setUserRoleSchema,
  toggleWatchSchema,
  updateDecisionFrameworkSchema,
  updateRequestSchema,
  updateVisionConfigSchema,
  upsertPrdSchema,
  USER_ROLES,
  withdrawRequestSchema,
  type TeamName,
  type UserRole,
} from './schemas';
import {
  buildSeedRequestsWithScores,
  SEED_FRAMEWORK_DOC,
  SEED_PRDS,
  SEED_ROADMAP_ITEMS,
  SEED_VISION_DOC,
} from './seedData';

setGlobalOptions({ region: 'us-central1', maxInstances: 20 });

const adminApp = initializeApp();
const db = getFirestore(adminApp, 'request-tracker');
const auth = getAuth(adminApp);

const DEFAULT_BOOTSTRAP_SUPER_ADMINS = ['mohammedyussif@vitara.ag'];
const TERMINAL_STATUSES = new Set(['Done', 'Declined', 'Withdrawn']);

function getBootstrapEmails(): Set<string> {
  const fromEnv = (process.env.BOOTSTRAP_ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([
    ...DEFAULT_BOOTSTRAP_SUPER_ADMINS.map((e) => e.toLowerCase()),
    ...fromEnv,
  ]);
}

function getCallerRole(token: Record<string, unknown>): UserRole {
  const raw = token.rtRole;
  if (typeof raw === 'string' && (USER_ROLES as readonly string[]).includes(raw)) {
    return raw as UserRole;
  }
  return 'employee';
}

function getCallerUnit(token: Record<string, unknown>): TeamName | null {
  const raw = token.rtUnit;
  return typeof raw === 'string' && raw.length > 0 ? (raw as TeamName) : null;
}

function isAdminRole(role: UserRole): boolean {
  return role === 'admin' || role === 'super_admin';
}

function requireAuth(request: CallableRequest<unknown>) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to continue.');
  }
  const token = request.auth.token as Record<string, unknown>;
  const role = getCallerRole(token);
  const unit = getCallerUnit(token);
  const displayName =
    (typeof token.name === 'string' && token.name.trim()) ||
    (typeof token.email === 'string' && token.email.split('@')[0]) ||
    'Vitara User';

  return {
    uid: request.auth.uid,
    email: typeof token.email === 'string' ? token.email.toLowerCase() : null,
    emailVerified: token.email_verified === true,
    displayName: displayName.slice(0, 80),
    role,
    unit,
  };
}

function requireAdmin(request: CallableRequest<unknown>) {
  const caller = requireAuth(request);
  if (!isAdminRole(caller.role)) {
    throw new HttpsError(
      'permission-denied',
      'Only Product Admins or Super Admins can perform this action.'
    );
  }
  return caller;
}

function requireSuperAdmin(request: CallableRequest<unknown>) {
  const caller = requireAuth(request);
  if (caller.role !== 'super_admin') {
    throw new HttpsError(
      'permission-denied',
      'Only Super Admins can perform this action.'
    );
  }
  return caller;
}

function parseOrThrow<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } },
  data: unknown
): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? 'Invalid input payload.';
    throw new HttpsError('invalid-argument', firstMsg);
  }
  return parsed.data;
}

async function loadAiContext(): Promise<{
  vision: VisionContext;
  roadmap: RoadmapContextItem[];
  framework: FrameworkContext;
}> {
  const [visionSnap, roadmapSnap, frameworkSnap] = await Promise.all([
    db.collection('vision_config').doc('active').get(),
    db.collection('roadmap_items').limit(50).get(),
    db.collection('decision_framework').doc('active').get(),
  ]);

  const vision = visionSnap.exists
    ? (visionSnap.data() as VisionContext)
    : SEED_VISION_DOC;
  const roadmap = roadmapSnap.empty
    ? SEED_ROADMAP_ITEMS
    : roadmapSnap.docs.map((d) => d.data() as RoadmapContextItem);
  const framework = frameworkSnap.exists
    ? (frameworkSnap.data() as FrameworkContext)
    : SEED_FRAMEWORK_DOC;

  return { vision, roadmap, framework };
}

async function notifyUnitLeads(
  impactedUnits: TeamName[],
  requestId: string,
  displayId: string,
  title: string
) {
  if (impactedUnits.length === 0) return;

  const snap = await db
    .collection('user_profiles')
    .where('role', '==', 'unit_lead')
    .get();

  const batch = db.batch();
  let count = 0;

  for (const doc of snap.docs) {
    const data = doc.data() as { uid?: string; unit?: TeamName | null };
    if (data.unit && impactedUnits.includes(data.unit) && data.uid) {
      const ref = db.collection('notifications').doc();
      batch.set(ref, {
        recipientUid: data.uid,
        type: 'unit_lead_review',
        requestId,
        requestDisplayId: displayId,
        requestTitle: title,
        message: `${data.unit} unit check requested: confirm impact and alignment for ${displayId}.`,
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
      count += 1;
    }
  }

  if (count > 0) {
    await batch.commit();
  }
}

async function notifyWatchers(
  recipients: string[],
  actorUid: string,
  type: 'status_evolution' | 'timing_changed' | 'declined' | 'withdrawn' | 'unit_confirmed',
  requestId: string,
  displayId: string,
  title: string,
  message: string
) {
  const unique = Array.from(new Set(recipients)).filter(
    (uid) => uid && uid !== actorUid
  );
  if (unique.length === 0) return;

  const batch = db.batch();
  for (const uid of unique.slice(0, 100)) {
    const ref = db.collection('notifications').doc();
    batch.set(ref, {
      recipientUid: uid,
      type,
      requestId,
      requestDisplayId: displayId,
      requestTitle: title,
      message: message.slice(0, 400),
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
}

export const vrpSyncUserProfile = onCall(async (request) => {
  const caller = requireAuth(request);
  const bootstrapEmails = getBootstrapEmails();

  let effectiveRole = caller.role;
  let effectiveUnit = caller.unit;
  let claimUpdated = false;

  if (
    caller.email &&
    caller.emailVerified &&
    bootstrapEmails.has(caller.email) &&
    caller.role !== 'super_admin'
  ) {
    const userRecord = await auth.getUser(caller.uid);
    const existingClaims = userRecord.customClaims ?? {};
    await auth.setCustomUserClaims(caller.uid, {
      ...existingClaims,
      rtRole: 'super_admin',
    });
    effectiveRole = 'super_admin';
    claimUpdated = true;
  }

  await db
    .collection('user_profiles')
    .doc(caller.uid)
    .set(
      {
        uid: caller.uid,
        displayName: caller.displayName,
        role: effectiveRole,
        unit: effectiveUnit,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return {
    role: effectiveRole,
    unit: effectiveUnit,
    claimUpdated,
  };
});

export const vrpCreateRequest = onCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(createRequestSchema, request.data);

  const { vision, roadmap, framework } = await loadAiContext();
  const aiAssessment = await scoreRequestWithAi(
    {
      title: input.title,
      problem: input.problem,
      team: input.team,
      priority: input.priority,
      requestedImpactedUnits: input.impactedUnits,
    },
    vision,
    roadmap,
    framework
  );

  const impactedUnitNames = Array.from(
    new Set<TeamName>([input.team, ...input.impactedUnits, ...aiAssessment.impactedUnits])
  ).slice(0, 5);

  const impactedUnits = impactedUnitNames.map((unit) => ({
    unit,
    status: 'pending' as const,
    leadName: null,
    leadUid: null,
    note: null,
    updatedAt: null,
  }));

  const reqRef = db.collection('requests').doc();
  const counterRef = db.collection('meta').doc('counters');
  const historyRef = reqRef.collection('history').doc();
  const intakeRef = db.collection('intake_logs').doc();

  const created = await db.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentNext = counterSnap.exists
      ? Number(counterSnap.data()?.nextRequestNumber ?? 16)
      : 16;
    const seq = Number.isFinite(currentNext) && currentNext >= 16 ? currentNext : 16;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;

    tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });

    const nowTs = FieldValue.serverTimestamp();
    const initialUpdate = `Submitted via ${input.source}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`;

    tx.set(reqRef, {
      displayId,
      title: input.title,
      problem: input.problem,
      team: input.team,
      requesterUid: caller.uid,
      requesterName: caller.displayName,
      source: input.source,
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: aiAssessment.roadmapOverlap,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'Next weekly triage',
      complianceCheck: aiAssessment.complianceRisk,
      complianceNote: aiAssessment.complianceHint,
      visibility: input.visibility,
      latestUpdate: initialUpdate,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      createdAt: nowTs,
      updatedAt: nowTs,
      aiAssessment,
      impactedUnits,
      impactedUnitNames,
      watchers: [caller.uid],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    });

    tx.set(historyRef, {
      type: 'created',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: `Submitted via ${input.source}`,
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: nowTs,
    });

    tx.set(intakeRef, {
      source: 'Portal',
      displayId,
      title: input.title,
      team: input.team,
      requesterName: caller.displayName,
      aiScore: aiAssessment.alignmentScore,
      status: 'accepted',
      createdAt: nowTs,
    });

    return { id: reqRef.id, displayId };
  });

  await notifyUnitLeads(
    impactedUnitNames,
    created.id,
    created.displayId,
    input.title
  );

  return {
    id: created.id,
    displayId: created.displayId,
    aiAssessment,
  };
});

export const vrpUpdateRequest = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(updateRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Request not found.');
    }
    const existing = snap.data()!;
    const changes: Array<{ field: string; from: string; to: string }> = [];

    if (existing.status !== input.status) {
      changes.push({
        field: 'status',
        from: String(existing.status),
        to: input.status,
      });
    }

    const oldTiming =
      existing.timingType === 'not_estimated'
        ? 'Not estimated'
        : `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`;
    const newTiming =
      input.timingType === 'not_estimated'
        ? 'Not estimated'
        : `${input.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${input.timingLabel ?? ''}`;
    if (oldTiming !== newTiming) {
      changes.push({ field: 'timing', from: oldTiming, to: newTiming });
    }

    if ((existing.nextReview ?? null) !== (input.nextReview ?? null)) {
      changes.push({
        field: 'nextReview',
        from: existing.nextReview ?? '—',
        to: input.nextReview ?? '—',
      });
    }

    if (existing.priority !== input.priority) {
      changes.push({
        field: 'priority',
        from: String(existing.priority),
        to: input.priority,
      });
    }

    if ((existing.roadmapLink ?? null) !== (input.roadmapLink ?? null)) {
      changes.push({
        field: 'roadmapLink',
        from: existing.roadmapLink ?? '—',
        to: input.roadmapLink ?? '—',
      });
    }

    if (Boolean(existing.complianceCheck) !== input.complianceCheck) {
      changes.push({
        field: 'complianceCheck',
        from: existing.complianceCheck ? 'Flagged' : 'Clear',
        to: input.complianceCheck ? 'Flagged' : 'Clear',
      });
    }

    if (existing.visibility !== input.visibility) {
      changes.push({
        field: 'visibility',
        from: String(existing.visibility),
        to: input.visibility,
      });
    }

    let nextImpactedUnits = existing.impactedUnits ?? [];
    let nextImpactedNames: TeamName[] = existing.impactedUnitNames ?? [];

    if (input.impactedUnits) {
      const existingMap = new Map(
        (nextImpactedUnits as Array<{ unit: TeamName }>).map((u) => [u.unit, u])
      );
      nextImpactedNames = Array.from(new Set(input.impactedUnits));
      nextImpactedUnits = nextImpactedNames.map(
        (unit) =>
          existingMap.get(unit) ?? {
            unit,
            status: 'pending',
            leadName: null,
            leadUid: null,
            note: null,
            updatedAt: null,
          }
      );
    }

    if (changes.length === 0 && input.reason.trim().length < 5) {
      throw new HttpsError(
        'invalid-argument',
        'Make at least one change or provide an update explanation.'
      );
    }

    const nowTs = FieldValue.serverTimestamp();
    const eventType = input.status === 'Declined' ? 'declined' : 'updated';

    tx.update(reqRef, {
      status: input.status,
      timingType: input.timingType,
      timingLabel: input.timingType === 'not_estimated' ? null : input.timingLabel,
      timingEndDate:
        input.timingType === 'not_estimated' ? null : input.timingEndDate,
      nextReview: input.nextReview,
      priority: input.priority,
      roadmapLink: input.roadmapLink,
      complianceCheck: input.complianceCheck,
      complianceNote: input.complianceCheck ? input.complianceNote : null,
      visibility: input.visibility,
      impactedUnits: nextImpactedUnits,
      impactedUnitNames: nextImpactedNames,
      linkedPrdIds: input.linkedPrdIds ?? existing.linkedPrdIds ?? [],
      linkedRoadmapId:
        input.linkedRoadmapId !== undefined
          ? input.linkedRoadmapId
          : existing.linkedRoadmapId ?? null,
      latestUpdate: input.reason,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      updatedAt: nowTs,
    });

    tx.set(historyRef, {
      type: eventType,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: input.reason,
      changes,
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      watchers: [
        ...(Array.isArray(existing.watchers) ? existing.watchers : []),
        String(existing.requesterUid ?? ''),
      ],
      notifType:
        input.status === 'Declined'
          ? ('declined' as const)
          : changes.some((c) => c.field === 'timing')
            ? ('timing_changed' as const)
            : ('status_evolution' as const),
    };
  });

  await notifyWatchers(
    result.watchers,
    caller.uid,
    result.notifType,
    input.requestId,
    result.displayId,
    result.title,
    `${result.displayId} updated (${input.status}): ${input.reason}`
  );

  return { ok: true };
});

export const vrpDeclineRequest = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(declineRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const info = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;
    if (existing.status === 'Withdrawn') {
      throw new HttpsError(
        'failed-precondition',
        'Withdrawn requests cannot be declined.'
      );
    }

    const nowTs = FieldValue.serverTimestamp();
    const complianceCheck =
      input.complianceCheck ?? Boolean(existing.complianceCheck);

    tx.update(reqRef, {
      status: 'Declined',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      complianceCheck,
      complianceNote: complianceCheck
        ? input.complianceNote ?? existing.complianceNote ?? input.reason
        : null,
      latestUpdate: `Declined: ${input.reason}`,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      updatedAt: nowTs,
    });

    tx.set(historyRef, {
      type: 'declined',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: input.reason,
      changes: [
        {
          field: 'status',
          from: String(existing.status),
          to: 'Declined',
        },
      ],
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      watchers: [
        ...(Array.isArray(existing.watchers) ? existing.watchers : []),
        String(existing.requesterUid ?? ''),
      ],
    };
  });

  await notifyWatchers(
    info.watchers,
    caller.uid,
    'declined',
    input.requestId,
    info.displayId,
    info.title,
    `${info.displayId} was declined: ${input.reason}`
  );

  return { ok: true };
});

export const vrpWithdrawRequest = onCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(withdrawRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const info = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;

    if (existing.requesterUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the original requester can withdraw this request.'
      );
    }

    if (TERMINAL_STATUSES.has(String(existing.status))) {
      throw new HttpsError(
        'failed-precondition',
        'Only open requests can be withdrawn.'
      );
    }

    const reasonText =
      input.reason ?? 'Requester confirmed this work is no longer needed.';
    const nowTs = FieldValue.serverTimestamp();

    tx.update(reqRef, {
      status: 'Withdrawn',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      latestUpdate: `Withdrawn by requester: ${reasonText}`,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      updatedAt: nowTs,
    });

    tx.set(historyRef, {
      type: 'withdrawn',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: reasonText,
      changes: [
        {
          field: 'status',
          from: String(existing.status),
          to: 'Withdrawn',
        },
      ],
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      watchers: Array.isArray(existing.watchers) ? existing.watchers : [],
      reasonText,
    };
  });

  await notifyWatchers(
    info.watchers,
    caller.uid,
    'withdrawn',
    input.requestId,
    info.displayId,
    info.title,
    `${info.displayId} was withdrawn by requester: ${info.reasonText}`
  );

  return { ok: true };
});

export const vrpToggleWatchRequest = onCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(toggleWatchSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);

  const watching = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;

    const canSee =
      existing.visibility === 'team' ||
      isAdminRole(caller.role) ||
      existing.requesterUid === caller.uid ||
      (caller.role === 'unit_lead' &&
        caller.unit &&
        Array.isArray(existing.impactedUnitNames) &&
        existing.impactedUnitNames.includes(caller.unit));

    if (!canSee) {
      throw new HttpsError(
        'permission-denied',
        'You do not have access to watch this restricted request.'
      );
    }

    const currentWatchers = Array.isArray(existing.watchers)
      ? (existing.watchers as string[])
      : [];
    const already = currentWatchers.includes(caller.uid);

    tx.update(reqRef, {
      watchers: already
        ? FieldValue.arrayRemove(caller.uid)
        : FieldValue.arrayUnion(caller.uid),
    });

    return !already;
  });

  return { watching };
});

export const vrpRespondUnitImpact = onCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(respondUnitImpactSchema, request.data);

  const allowed =
    isAdminRole(caller.role) ||
    (caller.role === 'unit_lead' && caller.unit === input.unit);

  if (!allowed) {
    throw new HttpsError(
      'permission-denied',
      `Only the ${input.unit} Unit Lead or a Product Admin can confirm or flag this unit impact.`
    );
  }

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const info = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;

    const list = Array.isArray(existing.impactedUnits)
      ? ([...existing.impactedUnits] as Array<{
          unit: TeamName;
          status: string;
          leadName: string | null;
          leadUid: string | null;
          note: string | null;
          updatedAt: string | null;
        }>)
      : [];

    const nowIso = new Date().toISOString();
    const idx = list.findIndex((item) => item.unit === input.unit);
    const updatedItem = {
      unit: input.unit,
      status: input.decision,
      leadName: caller.displayName,
      leadUid: caller.uid,
      note: input.note,
      updatedAt: nowIso,
    };

    if (idx >= 0) {
      list[idx] = updatedItem;
    } else {
      list.push(updatedItem);
    }

    const unitNames = Array.from(
      new Set<TeamName>([
        ...(Array.isArray(existing.impactedUnitNames)
          ? (existing.impactedUnitNames as TeamName[])
          : []),
        input.unit,
      ])
    );

    const nowTs = FieldValue.serverTimestamp();
    const reasonText =
      input.note ??
      `${input.unit} Unit Lead ${input.decision === 'confirmed' ? 'confirmed' : 'flagged'} unit impact.`;

    tx.update(reqRef, {
      impactedUnits: list,
      impactedUnitNames: unitNames,
      updatedAt: nowTs,
    });

    tx.set(historyRef, {
      type: 'unit_impact',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: reasonText,
      changes: [
        {
          field: `unit:${input.unit}`,
          from: idx >= 0 ? String(existing.impactedUnits[idx].status) : 'none',
          to: input.decision,
        },
      ],
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      watchers: [
        ...(Array.isArray(existing.watchers) ? existing.watchers : []),
        String(existing.requesterUid ?? ''),
      ],
      reasonText,
    };
  });

  await notifyWatchers(
    info.watchers,
    caller.uid,
    'unit_confirmed',
    input.requestId,
    info.displayId,
    info.title,
    `${input.unit} Unit Lead ${input.decision} ${info.displayId}: ${info.reasonText}`
  );

  return { ok: true };
});

export const vrpRescoreRequest = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(rescoreRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const snap = await reqRef.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
  const existing = snap.data()!;

  const { vision, roadmap, framework } = await loadAiContext();
  const aiAssessment = await scoreRequestWithAi(
    {
      title: String(existing.title),
      problem: String(existing.problem),
      team: existing.team as TeamName,
      priority: String(existing.priority),
      requestedImpactedUnits: Array.isArray(existing.impactedUnitNames)
        ? (existing.impactedUnitNames as TeamName[])
        : [],
    },
    vision,
    roadmap,
    framework
  );

  const nowTs = FieldValue.serverTimestamp();
  const oldScore = existing.aiAssessment?.alignmentScore ?? '—';

  await db.runTransaction(async (tx) => {
    tx.update(reqRef, {
      aiAssessment,
      updatedAt: nowTs,
    });
    tx.set(reqRef.collection('history').doc(), {
      type: 'ai_rescored',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: `Re-evaluated against ${vision.quarterLabel} vision & decision matrix.`,
      changes: [
        {
          field: 'aiScore',
          from: String(oldScore),
          to: `${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier})`,
        },
      ],
      createdAt: nowTs,
    });
  });

  return { aiAssessment };
});

export const vrpUpdateVisionConfig = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(updateVisionConfigSchema, request.data);

  await db
    .collection('vision_config')
    .doc('active')
    .set({
      ...input,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.displayName,
    });

  return { ok: true };
});

export const vrpUpsertPrd = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(upsertPrdSchema, request.data);

  const docRef = input.id
    ? db.collection('product_prds').doc(input.id)
    : db.collection('product_prds').doc();

  await docRef.set({
    code: input.code,
    title: input.title,
    ownerTeam: input.ownerTeam,
    status: input.status,
    summary: input.summary,
    content: input.content,
    externalUrl: input.externalUrl,
    linkedRequestIds: input.linkedRequestIds,
    updatedAt: new Date().toISOString(),
    updatedBy: caller.displayName,
  });

  return { id: docRef.id };
});

export const vrpIngestRoadmapDoc = onCall(async (request) => {
  requireAdmin(request);
  const input = parseOrThrow(ingestRoadmapSchema, request.data);

  const parsedItems = input.items?.length
    ? input.items.map((item) => ({
        ...item,
        sourceDoc: input.sourceDoc,
        updatedAt: new Date().toISOString(),
      }))
    : parseRoadmapText(input.rawText ?? '', input.sourceDoc);

  if (parsedItems.length === 0) {
    throw new HttpsError(
      'invalid-argument',
      'No roadmap items could be parsed from the provided document.'
    );
  }

  const batch = db.batch();
  for (const item of parsedItems.slice(0, 50)) {
    const ref = db.collection('roadmap_items').doc();
    batch.set(ref, {
      ...item,
      linkedRequestIds: [],
    });
  }
  await batch.commit();

  return { count: Math.min(50, parsedItems.length) };
});

export const vrpUpdateDecisionFramework = onCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(updateDecisionFrameworkSchema, request.data);

  await db
    .collection('decision_framework')
    .doc('active')
    .set({
      ...input,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.displayName,
    });

  return { ok: true };
});

export const vrpMarkNotificationsRead = onCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(markNotificationsReadSchema, request.data);

  if (input.markAll) {
    const snap = await db
      .collection('notifications')
      .where('recipientUid', '==', caller.uid)
      .where('read', '==', false)
      .limit(100)
      .get();

    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.update(doc.ref, { read: true });
    }
    if (!snap.empty) await batch.commit();
    return { updated: snap.size };
  }

  if (input.notificationId) {
    const ref = db.collection('notifications').doc(input.notificationId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Notification not found.');
    }
    if (snap.data()?.recipientUid !== caller.uid) {
      throw new HttpsError('permission-denied', 'Cannot modify another user notification.');
    }
    await ref.update({ read: true });
    return { updated: 1 };
  }

  return { updated: 0 };
});

export const vrpSetUserRole = onCall(async (request) => {
  const caller = requireSuperAdmin(request);
  const input = parseOrThrow(setUserRoleSchema, request.data);

  let targetUser;
  try {
    targetUser = await auth.getUserByEmail(input.email);
  } catch {
    throw new HttpsError(
      'not-found',
      `No Firebase Auth user found for ${input.email}. Ask them to sign in once first.`
    );
  }

  if (targetUser.uid === caller.uid && input.role !== 'super_admin') {
    throw new HttpsError(
      'failed-precondition',
      'You cannot remove your own super_admin role.'
    );
  }

  const unit = input.role === 'unit_lead' ? input.unit : null;
  if (input.role === 'unit_lead' && !unit) {
    throw new HttpsError(
      'invalid-argument',
      'Select which unit a Unit Lead represents.'
    );
  }

  const existingClaims = targetUser.customClaims ?? {};
  await auth.setCustomUserClaims(targetUser.uid, {
    ...existingClaims,
    rtRole: input.role,
    rtUnit: unit,
  });

  await db
    .collection('user_profiles')
    .doc(targetUser.uid)
    .set(
      {
        uid: targetUser.uid,
        displayName:
          targetUser.displayName ||
          (targetUser.email ? targetUser.email.split('@')[0] : 'Vitara User'),
        role: input.role,
        unit,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return {
    uid: targetUser.uid,
    role: input.role,
    unit,
  };
});

export const vrpConfigureIntakeSettings = onCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(configureIntakeSettingsSchema, request.data);

  let plainSecret: string | null = null;
  const updatePayload: Record<string, unknown> = {
    googleFormUrl: input.googleFormUrl,
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (input.rotateSecret) {
    plainSecret = crypto.randomBytes(24).toString('hex');
    const hash = crypto.createHash('sha256').update(plainSecret).digest('hex');
    updatePayload.webhookSecretHash = hash;
    updatePayload.hasSecret = true;
  }

  await db
    .collection('meta')
    .doc('intake_config')
    .set(updatePayload, { merge: true });

  await db
    .collection('vision_config')
    .doc('intake_public')
    .set(
      {
        googleFormUrl: input.googleFormUrl,
        hasSecret: Boolean(input.rotateSecret || true),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

  return {
    ok: true,
    plainSecret,
  };
});

export const vrpSeedPortalData = onCall(async (request) => {
  requireAdmin(request);
  const input = parseOrThrow(seedPortalSchema, request.data);

  if (input.mode === 'reset') {
    const existingSeeds = await db
      .collection('requests')
      .where('__name__', '>=', 'seed-')
      .where('__name__', '<=', 'seed-\uf8ff')
      .get();

    for (const doc of existingSeeds.docs) {
      const hist = await doc.ref.collection('history').get();
      const b = db.batch();
      for (const h of hist.docs) b.delete(h.ref);
      b.delete(doc.ref);
      await b.commit();
    }
  }

  const batch = db.batch();
  batch.set(db.collection('vision_config').doc('active'), SEED_VISION_DOC);
  batch.set(db.collection('decision_framework').doc('active'), SEED_FRAMEWORK_DOC);

  for (const rm of SEED_ROADMAP_ITEMS) {
    batch.set(db.collection('roadmap_items').doc(rm.id), rm);
  }
  for (const prd of SEED_PRDS) {
    batch.set(db.collection('product_prds').doc(prd.id), prd);
  }

  const seedRequests = buildSeedRequestsWithScores();
  for (const req of seedRequests) {
    const { id, ...rest } = req;
    const reqRef = db.collection('requests').doc(id);
    batch.set(reqRef, {
      ...rest,
      createdAt: Timestamp.fromDate(new Date(rest.createdAt)),
      updatedAt: Timestamp.fromDate(new Date(rest.updatedAt)),
      latestUpdateAt: Timestamp.fromDate(new Date(rest.latestUpdateAt)),
    });
    batch.set(reqRef.collection('history').doc('h-1'), {
      type: 'created',
      actorUid: rest.requesterUid,
      actorName: rest.requesterName,
      actorRole: 'employee',
      reason: `Logged via ${rest.source}`,
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: Timestamp.fromDate(new Date(rest.createdAt)),
    });
  }

  const counterRef = db.collection('meta').doc('counters');
  const counterSnap = await counterRef.get();
  if (!counterSnap.exists || Number(counterSnap.data()?.nextRequestNumber ?? 0) < 16) {
    batch.set(counterRef, { nextRequestNumber: 16 }, { merge: true });
  }

  await batch.commit();
  return { ok: true, count: seedRequests.length };
});

export const vrpGoogleFormWebhook = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const provided = req.header('x-vitara-intake-secret') ?? '';
  if (!provided) {
    res.status(401).json({ error: 'Missing X-Vitara-Intake-Secret header' });
    return;
  }

  const intakeConfigSnap = await db.collection('meta').doc('intake_config').get();
  const storedHash = intakeConfigSnap.exists
    ? (intakeConfigSnap.data()?.webhookSecretHash as string | undefined)
    : undefined;
  const envSecret = process.env.GOOGLE_FORM_WEBHOOK_SECRET;

  const providedHash = crypto.createHash('sha256').update(provided).digest('hex');
  const expectedHash = storedHash
    ? storedHash
    : envSecret
      ? crypto.createHash('sha256').update(envSecret).digest('hex')
      : null;

  if (!expectedHash) {
    res.status(503).json({
      error: 'Webhook secret not configured yet by Super Admin.',
    });
    return;
  }

  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ error: 'Invalid intake webhook secret' });
    return;
  }

  const parsed = googleFormWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid Google Form payload',
    });
    return;
  }
  const input = parsed.data;

  // Idempotency check if Google Forms response ID is supplied
  if (input.formResponseId) {
    const dupSnap = await db
      .collection('requests')
      .where('sourceResponseId', '==', input.formResponseId)
      .limit(1)
      .get();
    if (!dupSnap.empty) {
      res.status(200).json({
        duplicate: true,
        id: dupSnap.docs[0].id,
        displayId: dupSnap.docs[0].data().displayId,
      });
      return;
    }
  }

  const { vision, roadmap, framework } = await loadAiContext();
  const aiAssessment = await scoreRequestWithAi(
    {
      title: input.title,
      problem: input.problem,
      team: input.team,
      priority: input.priority,
      requestedImpactedUnits: input.impactedUnits,
    },
    vision,
    roadmap,
    framework
  );

  const impactedUnitNames = Array.from(
    new Set<TeamName>([input.team, ...input.impactedUnits, ...aiAssessment.impactedUnits])
  ).slice(0, 5);

  const impactedUnits = impactedUnitNames.map((unit) => ({
    unit,
    status: 'pending' as const,
    leadName: null,
    leadUid: null,
    note: null,
    updatedAt: null,
  }));

  const reqRef = db.collection('requests').doc();
  const counterRef = db.collection('meta').doc('counters');

  const created = await db.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentNext = counterSnap.exists
      ? Number(counterSnap.data()?.nextRequestNumber ?? 16)
      : 16;
    const seq = Number.isFinite(currentNext) && currentNext >= 16 ? currentNext : 16;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;

    tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });
    const nowTs = FieldValue.serverTimestamp();

    tx.set(reqRef, {
      displayId,
      title: input.title,
      problem: input.problem,
      team: input.team,
      requesterUid: 'google-form-intake',
      requesterName: input.requesterName,
      source: 'Google Form',
      sourceResponseId: input.formResponseId ?? null,
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: aiAssessment.roadmapOverlap,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'Next weekly triage',
      complianceCheck: aiAssessment.complianceRisk,
      complianceNote: aiAssessment.complianceHint,
      visibility: 'team',
      latestUpdate: `Submitted via Google Form. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      latestUpdateAt: nowTs,
      latestUpdateBy: input.requesterName,
      createdAt: nowTs,
      updatedAt: nowTs,
      aiAssessment,
      impactedUnits,
      impactedUnitNames,
      watchers: [],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    });

    tx.set(reqRef.collection('history').doc(), {
      type: 'created',
      actorUid: 'google-form-intake',
      actorName: input.requesterName,
      actorRole: 'employee',
      reason: 'Submitted via Google Form webhook',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: nowTs,
    });

    tx.set(db.collection('intake_logs').doc(), {
      source: 'Google Form',
      displayId,
      title: input.title,
      team: input.team,
      requesterName: input.requesterName,
      aiScore: aiAssessment.alignmentScore,
      status: 'accepted',
      createdAt: nowTs,
    });

    return { id: reqRef.id, displayId };
  });

  await notifyUnitLeads(
    impactedUnitNames,
    created.id,
    created.displayId,
    input.title
  );

  res.status(201).json({
    id: created.id,
    displayId: created.displayId,
    aiAssessment,
  });
});
