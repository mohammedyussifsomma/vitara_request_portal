import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  inferTeamFromText,
  scoreRequestWithAi,
  type FrameworkContext,
  type RoadmapContextItem,
  type VisionContext,
} from './aiEngine';
import {
  dispatchAutomationEvent,
  dispatchToSingleConnector,
  maskWebhookUrl,
  type StoredConnectorSecret,
} from './automations';
import { runReportedIssuesAnalysis } from './issuesAnalytics';
import {
  canBindWebhookRequester,
  hasExplicitPortalClaim,
  isWatcherAuthorizedForRestricted,
  PRIMARY_SUPER_ADMIN_EMAIL,
  shouldBootstrapPromoteSuperAdmin,
} from './rbacHelpers';
import {
  DEFAULT_NEXT_REVIEW_LABEL,
  nextWeeklyTriageDate,
  resolveReviewDate,
  reviewDateForUpdate,
} from './reviewDate';
import { parseRoadmapText } from './roadmapParser';
import {
  analyzeReportedIssuesSchema,
  bulkImportRequestsSchema,
  configureAiSettingsSchema,
  configureIntakeSettingsSchema,
  createRequestSchema,
  declineRequestSchema,
  deleteConnectorSchema,
  deleteRoleInviteSchema,
  googleChatInboundSchema,
  googleDocUrlRegex,
  googleFormWebhookSchema,
  importGoogleDocSchema,
  ingestRoadmapSchema,
  markNotificationsReadSchema,
  normalizeChatStatusQueryId,
  rescoreRequestSchema,
  resolveTeamAlias,
  respondUnitImpactSchema,
  seedPortalSchema,
  setUserRoleSchema,
  testConnectorSchema,
  toggleWatchSchema,
  updateDecisionFrameworkSchema,
  updateRequestSchema,
  updateVisionConfigSchema,
  upsertConnectorSchema,
  upsertPrdSchema,
  PORTAL_PERMISSIONS,
  TEAMS,
  USER_ROLES,
  validateConnectorWebhookUrl,
  validateGoogleDocFetchUrl,
  withdrawRequestSchema,
  type PortalPermission,
  type TeamName,
  type UserRole,
} from './schemas';
import {
  buildSeedRequestsWithScores,
  SEED_AI_SETTINGS_DOC,
  SEED_AUTOMATION_LOGS_LIST,
  SEED_CONNECTORS_PUBLIC_DOC,
  SEED_FRAMEWORK_DOC,
  SEED_HISTORY_MAP,
  SEED_INTAKE_LOGS_LIST,
  SEED_PRDS,
  SEED_ROADMAP_ITEMS,
  SEED_VISION_DOC,
} from './seedData';

setGlobalOptions({ region: 'us-central1', maxInstances: 20 });

const adminApp = initializeApp();
const prodDb = getFirestore(adminApp, 'request-tracker');
const stagingDb = getFirestore(adminApp, 'request-tracker-staging');
const dbContext = new AsyncLocalStorage<Firestore>();

function getActiveDb(): Firestore {
  return dbContext.getStore() ?? prodDb;
}

function getActivePortalUrl(): string {
  return getActiveDb() === stagingDb
    ? 'https://vitararequestportal-staging.web.app'
    : 'https://vitararequestportal.web.app';
}

const db: Firestore = new Proxy({} as Firestore, {
  get(_target, prop) {
    const active = getActiveDb();
    const value = Reflect.get(active, prop, active);
    return typeof value === 'function' ? value.bind(active) : value;
  },
});

function withPortalEnv<T>(
  handler: (request: CallableRequest<unknown>) => Promise<T>
) {
  return async (request: CallableRequest<unknown>): Promise<T> => {
    const raw = request.data;
    let targetDb = prodDb;
    let cleanData = raw;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const copy = { ...(raw as Record<string, unknown>) };
      if (copy.__env === 'staging') {
        targetDb = stagingDb;
      }
      delete copy.__env;
      cleanData = copy;
    }
    const cleanRequest = {
      ...request,
      data: cleanData,
    } as CallableRequest<unknown>;
    return dbContext.run(targetDb, () => handler(cleanRequest));
  };
}

function onVrpCall<T>(
  handler: (request: CallableRequest<unknown>) => Promise<T>
) {
  return onCall(withPortalEnv(handler));
}

type HttpRequestHandler = Parameters<typeof onRequest>[0];
function onVrpRequest(handler: HttpRequestHandler) {
  return onRequest((req, res) => {
    const envParam = req.query?.env;
    const isStagingReq =
      envParam === 'staging' ||
      (Array.isArray(envParam) && envParam.includes('staging'));
    return dbContext.run(isStagingReq ? stagingDb : prodDb, () =>
      handler(req, res)
    );
  });
}
const auth = getAuth(adminApp);

const DEFAULT_BOOTSTRAP_SUPER_ADMINS = [
  'mohammedyussif@vitara.ag',
  'francisca@vitara.ag',
  'benjamin@vitara.ag',
  'douglas@vitara.ag',
];
const TERMINAL_STATUSES = new Set(['Done', 'Declined', 'Withdrawn']);
const MIN_REQUEST_SEQ = 108;
const MAX_IMPACTED_UNITS = 6;

function inviteDocIdForEmail(email: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
  return `inv_${hash}`;
}

function formResponseDedupDocId(formResponseId: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(formResponseId.trim())
    .digest('hex')
    .slice(0, 32);
  return `form_resp_${hash}`;
}

const ROLE_RANK: Record<UserRole, number> = {
  employee: 0,
  unit_lead: 1,
  admin: 2,
  super_admin: 3,
};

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

function getRoleFromClaims(claims: Record<string, unknown> | undefined): UserRole {
  const raw = claims?.rtRole;
  if (typeof raw === 'string' && (USER_ROLES as readonly string[]).includes(raw)) {
    return raw as UserRole;
  }
  return 'employee';
}

function getUnitFromClaims(claims: Record<string, unknown> | undefined): TeamName | null {
  const raw = claims?.rtUnit;
  return typeof raw === 'string' && raw.length > 0 ? (raw as TeamName) : null;
}

function getPermissionsFromClaims(
  claims: Record<string, unknown> | undefined
): PortalPermission[] {
  const raw = claims?.rtPerms;
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter(
        (p): p is PortalPermission =>
          typeof p === 'string' &&
          (PORTAL_PERMISSIONS as readonly string[]).includes(p)
      )
    )
  );
}

const ALLOWED_ORG_EMAIL_REGEX = /^[^@\s]+@(vitara\.ag|sommalife\.com)$/i;

function isAllowedOrgEmail(email: string | null): boolean {
  if (!email) return false;
  return ALLOWED_ORG_EMAIL_REGEX.test(email.trim());
}

function isAdminRole(role: UserRole): boolean {
  return role === 'admin' || role === 'super_admin';
}

function isSyntheticUid(uid: string): boolean {
  return (
    !uid ||
    uid === 'google-form-intake' ||
    uid === 'google-chat-intake' ||
    uid.startsWith('seed-')
  );
}

function requireAuth(request: CallableRequest<unknown>) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to continue.');
  }
  const token = request.auth.token as Record<string, unknown>;
  const email =
    typeof token.email === 'string' ? token.email.trim().toLowerCase() : null;
  const emailVerified = token.email_verified === true;
  const role = getRoleFromClaims(token);
  const unit = getUnitFromClaims(token);
  const permissions = isAdminRole(role)
    ? [...PORTAL_PERMISSIONS]
    : getPermissionsFromClaims(token);

  if (!emailVerified) {
    throw new HttpsError(
      'permission-denied',
      'Verify your work email address before accessing VitaraRequestPortal.'
    );
  }

  if (!isAllowedOrgEmail(email) && !hasExplicitPortalClaim(token)) {
    throw new HttpsError(
      'permission-denied',
      'Access is restricted to verified @vitara.ag / @sommalife.com accounts or Super Admin invited users.'
    );
  }

  const displayName =
    (typeof token.name === 'string' && token.name.trim()) ||
    (email ? email.split('@')[0] : null) ||
    'Vitara User';

  return {
    uid: request.auth.uid,
    email,
    emailVerified,
    displayName: displayName.slice(0, 80),
    role,
    unit,
    permissions,
    tokenClaims: token,
  };
}

function requirePermission(
  request: CallableRequest<unknown>,
  perm: PortalPermission,
  message: string
) {
  const caller = requireAuth(request);
  if (!isAdminRole(caller.role) && !caller.permissions.includes(perm)) {
    throw new HttpsError('permission-denied', message);
  }
  return caller;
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
  schema: {
    safeParse: (
      data: unknown
    ) =>
      | { success: true; data: T }
      | { success: false; error: { issues: Array<{ message: string }> } };
  },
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
  model: string;
  backend: 'firebase_google_ai' | 'firebase_vertex_ai';
  autoScoreOnSubmit: boolean;
  autoDetectImpactedUnits: boolean;
  autoFlagCompliance: boolean;
  autoWeeklyDigest: boolean;
}> {
  const [visionSnap, roadmapSnap, frameworkSnap, aiSnap] = await Promise.all([
    db.collection('vision_config').doc('active').get(),
    db.collection('roadmap_items').limit(50).get(),
    db.collection('decision_framework').doc('active').get(),
    db.collection('integrations_public').doc('ai_settings').get(),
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
  const aiData = aiSnap.exists ? aiSnap.data() : undefined;
  const model =
    typeof aiData?.model === 'string' ? String(aiData.model) : 'gemini-2.5-flash';
  const backend: 'firebase_google_ai' | 'firebase_vertex_ai' =
    aiData?.backend === 'firebase_vertex_ai'
      ? 'firebase_vertex_ai'
      : 'firebase_google_ai';

  return {
    vision,
    roadmap,
    framework,
    model,
    backend,
    autoScoreOnSubmit: aiData?.autoScoreOnSubmit !== false,
    autoDetectImpactedUnits: aiData?.autoDetectImpactedUnits !== false,
    autoFlagCompliance: aiData?.autoFlagCompliance !== false,
    autoWeeklyDigest: aiData?.autoWeeklyDigest !== false,
  };
}

function applyAiPolicy<
  T extends {
    alignmentScore: number;
    alignmentTier: 'Strong' | 'Moderate' | 'Low' | 'Misaligned';
    matchedPriorities: string[];
    suggestedPriority: string;
    impactedUnits: TeamName[];
    complianceRisk: boolean;
    complianceHint: string | null;
    rationale: string;
    engine: string;
  },
>(
  rawAssessment: T,
  policy: {
    autoScoreOnSubmit: boolean;
    autoDetectImpactedUnits: boolean;
    autoFlagCompliance: boolean;
  }
) {
  const detectedUnits = policy.autoDetectImpactedUnits
    ? rawAssessment.impactedUnits
    : [];
  const complianceRisk = policy.autoFlagCompliance
    ? rawAssessment.complianceRisk
    : false;
  const complianceHint = policy.autoFlagCompliance
    ? rawAssessment.complianceHint
    : null;

  const aiAssessment = policy.autoScoreOnSubmit
    ? {
        ...rawAssessment,
        impactedUnits: detectedUnits,
        complianceRisk,
        complianceHint,
      }
    : {
        ...rawAssessment,
        alignmentScore: 50,
        alignmentTier: 'Moderate' as const,
        matchedPriorities: [],
        suggestedPriority: 'Not yet assigned',
        impactedUnits: detectedUnits,
        complianceRisk,
        complianceHint,
        rationale: 'Auto-scoring paused in AI Assistant settings.',
        engine: 'Manual Intake',
      };

  return { aiAssessment, detectedUnits };
}

async function resolveRequestCreatedEmailRecipients(
  impactedUnits: readonly TeamName[],
  requesterEmail?: string | null
): Promise<{ stakeholders: string[]; requesterEmail: string | null }> {
  const cleanRequester =
    requesterEmail && isAllowedOrgEmail(requesterEmail)
      ? requesterEmail.trim().toLowerCase()
      : null;

  const stakeholderEmails = new Set<string>();
  for (const email of getBootstrapEmails()) {
    stakeholderEmails.add(email.trim().toLowerCase());
  }

  try {
    const [adminsSnap, leadsSnap, invitesSnap] = await Promise.all([
      db
        .collection('user_profiles')
        .where('role', 'in', ['admin', 'super_admin'])
        .get(),
      impactedUnits.length > 0
        ? db
            .collection('user_profiles')
            .where('role', '==', 'unit_lead')
            .get()
        : Promise.resolve(null),
      db.collection('role_invites').limit(200).get(),
    ]);

    const targetUids = new Set<string>();
    for (const d of adminsSnap.docs) {
      const uid = String(d.data()?.uid ?? d.id);
      if (uid && !isSyntheticUid(uid)) targetUids.add(uid);
    }
    if (leadsSnap) {
      for (const d of leadsSnap.docs) {
        const data = d.data() as { uid?: string; unit?: TeamName | null };
        const uid = String(data.uid ?? d.id);
        if (
          uid &&
          !isSyntheticUid(uid) &&
          data.unit &&
          impactedUnits.includes(data.unit)
        ) {
          targetUids.add(uid);
        }
      }
    }

    const uidList = Array.from(targetUids);
    for (let i = 0; i < uidList.length; i += 100) {
      const batch = uidList.slice(i, i + 100).map((uid) => ({ uid }));
      try {
        const res = await auth.getUsers(batch);
        for (const u of res.users) {
          if (u.email && u.emailVerified && !u.disabled) {
            stakeholderEmails.add(u.email.trim().toLowerCase());
          }
        }
      } catch {
        // Non-fatal: continue with already-resolved emails
      }
    }

    for (const d of invitesSnap.docs) {
      const inv = d.data() as {
        email?: string;
        role?: UserRole;
        unit?: TeamName | null;
      };
      if (!inv.email) continue;
      const isAdminInvite = inv.role === 'admin' || inv.role === 'super_admin';
      const isImpactedLeadInvite =
        inv.role === 'unit_lead' &&
        Boolean(inv.unit) &&
        impactedUnits.includes(inv.unit!);
      if (isAdminInvite || isImpactedLeadInvite) {
        stakeholderEmails.add(inv.email.trim().toLowerCase());
      }
    }
  } catch {
    // Fallback to bootstrap Super Admins if profile lookup fails
  }

  // Avoid double-emailing the requester (they receive the tailored confirmation receipt)
  if (cleanRequester) {
    stakeholderEmails.delete(cleanRequester);
  }

  return {
    stakeholders: Array.from(stakeholderEmails).sort(),
    requesterEmail: cleanRequester,
  };
}

async function notifyUnitLeads(
  impactedUnits: TeamName[],
  requestId: string,
  displayId: string,
  title: string,
  opts?: {
    status?: string;
    timing?: string;
    visibility?: 'team' | 'restricted';
    actorUid?: string;
  }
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
    if (
      data.unit &&
      impactedUnits.includes(data.unit) &&
      data.uid &&
      data.uid !== opts?.actorUid &&
      !isSyntheticUid(data.uid)
    ) {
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

  await dispatchAutomationEvent(db, 'unit.impact_requested', {
    displayId,
    title,
    team: impactedUnits[0] ?? 'Ops',
    status: opts?.status ?? 'Submitted',
    timing: opts?.timing ?? 'Not estimated',
    summary: `Unit Lead impact confirmation requested from: ${impactedUnits.join(', ')}.`,
    impactedUnits,
    visibility: opts?.visibility ?? 'team',
    portalUrl: getActivePortalUrl(),
  });
}

async function filterAuthorizedWatchersForRestricted(
  watchers: string[],
  requesterUid: string,
  impactedUnitNames: readonly string[]
): Promise<string[]> {
  const unique = Array.from(new Set(watchers)).filter(Boolean);
  if (unique.length === 0) return [];
  const toCheck = unique.filter((uid) => uid !== requesterUid);
  const profileByUid = new Map<string, { role?: unknown; unit?: unknown }>();
  if (toCheck.length > 0) {
    const refs = toCheck.slice(0, 100).map((uid) => db.collection('user_profiles').doc(uid));
    const snaps = await db.getAll(...refs);
    for (const snap of snaps) {
      if (snap.exists) {
        profileByUid.set(snap.id, snap.data() as { role?: unknown; unit?: unknown });
      }
    }
  }
  return unique.filter((uid) =>
    isWatcherAuthorizedForRestricted(
      uid,
      requesterUid,
      impactedUnitNames,
      profileByUid.get(uid)
    )
  );
}

async function notifyWatchers(
  recipients: string[],
  actorUid: string,
  type:
    | 'status_evolution'
    | 'timing_changed'
    | 'declined'
    | 'withdrawn'
    | 'unit_confirmed',
  requestId: string,
  displayId: string,
  title: string,
  message: string,
  restrictedAuth?: {
    visibility: 'team' | 'restricted';
    requesterUid: string;
    impactedUnitNames: readonly string[];
  }
) {
  let unique = Array.from(new Set(recipients)).filter(
    (uid) => uid && uid !== actorUid && !isSyntheticUid(uid)
  );
  if (unique.length === 0) return;

  if (restrictedAuth?.visibility === 'restricted') {
    unique = await filterAuthorizedWatchersForRestricted(
      unique,
      restrictedAuth.requesterUid,
      restrictedAuth.impactedUnitNames
    );
    if (unique.length === 0) return;
  }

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

export const vrpSyncUserProfile = onVrpCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to continue.');
  }
  const token = request.auth.token as Record<string, unknown>;
  const tokenRole = getRoleFromClaims(token);
  const tokenUnit = getUnitFromClaims(token);
  const tokenPerms = getPermissionsFromClaims(token);

  // Always fetch authoritative Auth record so freshly assigned roles are NEVER overwritten by stale JWT claims
  const userRecord = await auth.getUser(request.auth.uid);
  const authClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;
  const email = userRecord.email ? userRecord.email.trim().toLowerCase() : null;
  const emailVerified = userRecord.emailVerified === true;

  if (!emailVerified) {
    throw new HttpsError(
      'permission-denied',
      'Verify your work email address before accessing VitaraRequestPortal.'
    );
  }

  let effectiveRole = getRoleFromClaims(authClaims);
  let effectiveUnit = getUnitFromClaims(authClaims);
  let authPerms = getPermissionsFromClaims(authClaims);
  const bootstrapEmails = getBootstrapEmails();

  // Check for a pre-assigned role invite (created by Super Admin before first sign-in)
  const inviteRef = email
    ? db.collection('role_invites').doc(inviteDocIdForEmail(email))
    : null;
  const inviteSnap = inviteRef ? await inviteRef.get() : null;
  const pendingInvite = inviteSnap?.exists
    ? (inviteSnap.data() as {
        role?: UserRole;
        unit?: TeamName | null;
        permissions?: PortalPermission[];
      })
    : null;

  if (
    !isAllowedOrgEmail(email) &&
    !hasExplicitPortalClaim(authClaims) &&
    !pendingInvite &&
    !(email && bootstrapEmails.has(email))
  ) {
    throw new HttpsError(
      'permission-denied',
      'Access is restricted to verified @vitara.ag / @sommalife.com accounts or Super Admin invited users.'
    );
  }

  let claimUpdated =
    effectiveRole !== tokenRole ||
    effectiveUnit !== tokenUnit ||
    (authClaims.rtInvited === true) !== (token.rtInvited === true) ||
    authPerms.length !== tokenPerms.length ||
    authPerms.some((p) => !tokenPerms.includes(p));

  const isPrimarySuper = email === PRIMARY_SUPER_ADMIN_EMAIL;

  if (pendingInvite) {
    const invitedRole: UserRole = isPrimarySuper
      ? 'super_admin'
      : pendingInvite.role && (USER_ROLES as readonly string[]).includes(pendingInvite.role)
        ? pendingInvite.role
        : 'employee';
    const invitedUnit: TeamName | null =
      invitedRole === 'unit_lead' ? pendingInvite.unit ?? null : null;
    const invitedPerms: PortalPermission[] = isAdminRole(invitedRole)
      ? []
      : Array.isArray(pendingInvite.permissions)
        ? pendingInvite.permissions.filter((p): p is PortalPermission =>
            (PORTAL_PERMISSIONS as readonly string[]).includes(p)
          )
        : [];

    await auth.setCustomUserClaims(userRecord.uid, {
      ...authClaims,
      rtRole: invitedRole,
      rtUnit: invitedUnit,
      rtPerms: invitedPerms,
      rtInvited: true,
    });
    effectiveRole = invitedRole;
    effectiveUnit = invitedUnit;
    authPerms = invitedPerms;
    claimUpdated = true;
    await inviteRef?.delete();
  } else if (
    shouldBootstrapPromoteSuperAdmin(
      email,
      bootstrapEmails,
      authClaims,
      effectiveRole
    )
  ) {
    await auth.setCustomUserClaims(userRecord.uid, {
      ...authClaims,
      rtRole: 'super_admin',
    });
    effectiveRole = 'super_admin';
    claimUpdated = true;
  }

  const effectivePermissions = isAdminRole(effectiveRole)
    ? [...PORTAL_PERMISSIONS]
    : authPerms;

  const displayName = (
    userRecord.displayName?.trim() ||
    (typeof token.name === 'string' && token.name.trim()) ||
    (email ? email.split('@')[0] : 'Vitara User')
  ).slice(0, 80);

  await db
    .collection('user_profiles')
    .doc(userRecord.uid)
    .set(
      {
        uid: userRecord.uid,
        displayName,
        role: effectiveRole,
        unit: effectiveUnit,
        permissions: effectivePermissions,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return {
    role: effectiveRole,
    unit: effectiveUnit,
    permissions: effectivePermissions,
    claimUpdated,
  };
});

export const vrpCreateRequest = onVrpCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(createRequestSchema, request.data);

  const aiCtx = await loadAiContext();
  const rawAssessment = await scoreRequestWithAi(
    {
      title: input.title,
      problem: input.problem,
      team: input.team,
      priority: input.priority,
      requestedImpactedUnits: input.impactedUnits,
      visibility: input.visibility,
    },
    aiCtx.vision,
    aiCtx.roadmap,
    aiCtx.framework,
    {
      model: aiCtx.model,
      backend: aiCtx.backend,
      allowExternalAi: input.visibility !== 'restricted',
    }
  );

  const { aiAssessment, detectedUnits } = applyAiPolicy(rawAssessment, aiCtx);

  const impactedUnitNames = Array.from(
    new Set<TeamName>([
      input.team,
      ...input.impactedUnits,
      ...detectedUnits,
    ])
  ).slice(0, MAX_IMPACTED_UNITS);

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
  const attachmentRef = reqRef.collection('attachments').doc('primary');
  const intakeRef = db.collection('intake_logs').doc();
  const attachmentMeta = input.attachmentImage
    ? {
        fileName: input.attachmentImage.fileName,
        mimeType: input.attachmentImage.mimeType,
        sizeBytes: input.attachmentImage.sizeBytes,
      }
    : null;

  const created = await db.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentNext = counterSnap.exists
      ? Number(counterSnap.data()?.nextRequestNumber ?? MIN_REQUEST_SEQ)
      : MIN_REQUEST_SEQ;
    const seq =
      Number.isFinite(currentNext) && currentNext >= MIN_REQUEST_SEQ
        ? currentNext
        : MIN_REQUEST_SEQ;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;

    tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });

    const nowTs = FieldValue.serverTimestamp();
    const ALLOWED_UI_SOURCES = new Set([
      'VitaraRequestPortal',
      'Vitara AI Assistant',
      'Portal Assistant',
      'Field Issues',
      'TreeSyt Field Issue',
    ]);
    const canonicalSource = ALLOWED_UI_SOURCES.has(input.source)
      ? input.source
      : 'VitaraRequestPortal';
    const initialUpdate = `Submitted via ${canonicalSource}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`;

    tx.set(reqRef, {
      displayId,
      title: input.title,
      problem: input.problem,
      team: input.team,
      requesterUid: caller.uid,
      requesterName: caller.displayName,
      source: canonicalSource,
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: null, // AI matches stay suggestions until the product team links one
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      nextReviewDate: nextWeeklyTriageDate(),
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
      attachment: attachmentMeta,
    });

    if (input.attachmentImage) {
      tx.set(attachmentRef, {
        fileName: input.attachmentImage.fileName,
        mimeType: input.attachmentImage.mimeType,
        sizeBytes: input.attachmentImage.sizeBytes,
        dataUrl: input.attachmentImage.dataUrl,
        createdAt: nowTs,
      });
    }

    tx.set(historyRef, {
      type: 'created',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: `Submitted via ${canonicalSource}`,
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: nowTs,
    });

    // F1 Confidentiality: never log restricted requests in shared intake_logs
    if (input.visibility !== 'restricted') {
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
    }

    return { id: reqRef.id, displayId };
  });

  const emailTargets = await resolveRequestCreatedEmailRecipients(
    impactedUnitNames,
    caller.email
  );

  await Promise.all([
    notifyUnitLeads(
      impactedUnitNames,
      created.id,
      created.displayId,
      input.title,
      {
        status: 'Submitted',
        timing: 'Not estimated',
        visibility: input.visibility,
        actorUid: caller.uid,
      }
    ),
    dispatchAutomationEvent(db, 'request.created', {
      displayId: created.displayId,
      title: input.title,
      team: input.team,
      status: 'Submitted',
      timing: 'Not estimated',
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      aiScore: aiAssessment.alignmentScore,
      aiTier: aiAssessment.alignmentTier,
      priority: input.priority,
      problem: input.problem,
      hasAttachment: Boolean(input.attachmentImage),
      summary: `Submitted by ${caller.displayName}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      requesterName: caller.displayName,
      impactedUnits: impactedUnitNames,
      complianceCheck: aiAssessment.complianceRisk,
      visibility: input.visibility,
      portalUrl: getActivePortalUrl(),
      emailRecipients: emailTargets.stakeholders,
      requesterEmail: emailTargets.requesterEmail,
    }),
  ]);

  return {
    id: created.id,
    displayId: created.displayId,
    aiAssessment,
  };
});

export const vrpUpdateRequest = onVrpCall(async (request) => {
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

    if (existing.status === 'Withdrawn') {
      throw new HttpsError(
        'failed-precondition',
        'Withdrawn requests are closed and cannot be modified.'
      );
    }

    // Normalize timing & nextReview consistently for Declined, Done, or dated items
    const isTerminalStatus =
      input.status === 'Declined' || input.status === 'Done';
    const hasValidTimingLabel = Boolean(
      input.timingLabel && input.timingLabel.trim().length >= 2
    );
    const effectiveTimingType =
      input.status === 'Declined' ||
      (input.status === 'Done' && !hasValidTimingLabel)
        ? 'not_estimated'
        : input.timingType;
    const effectiveTimingLabel =
      effectiveTimingType === 'not_estimated' ? null : input.timingLabel;
    const effectiveTimingEndDate =
      effectiveTimingType === 'not_estimated' ? null : input.timingEndDate;
    const effectiveNextReview =
      isTerminalStatus || effectiveTimingType !== 'not_estimated'
        ? null
        : input.nextReview;
    const effectiveNextReviewDate = reviewDateForUpdate(
      { label: effectiveNextReview, date: input.nextReviewDate },
      {
        label: existing.nextReview as string | null,
        date: existing.nextReviewDate as string | null,
        writtenAt: toDateOrNull(existing.latestUpdateAt),
      }
    );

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
      effectiveTimingType === 'not_estimated'
        ? 'Not estimated'
        : `${effectiveTimingType === 'committed' ? 'Committed' : 'Estimate'}: ${effectiveTimingLabel ?? ''}`;
    if (oldTiming !== newTiming) {
      changes.push({ field: 'timing', from: oldTiming, to: newTiming });
    }

    if ((existing.timingEndDate ?? null) !== (effectiveTimingEndDate ?? null)) {
      changes.push({
        field: 'timingEndDate',
        from: existing.timingEndDate ?? '—',
        to: effectiveTimingEndDate ?? '—',
      });
    }

    if ((existing.nextReview ?? null) !== (effectiveNextReview ?? null)) {
      changes.push({
        field: 'nextReview',
        from: existing.nextReview ?? '—',
        to: effectiveNextReview ?? '—',
      });
    }
    if ((existing.nextReviewDate ?? null) !== effectiveNextReviewDate) {
      changes.push({
        field: 'nextReviewDate',
        from: existing.nextReviewDate ?? '—',
        to: effectiveNextReviewDate ?? '—',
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

    const effectiveComplianceNote = input.complianceCheck
      ? input.complianceNote
      : null;
    if ((existing.complianceNote ?? null) !== effectiveComplianceNote) {
      changes.push({
        field: 'complianceNote',
        from: existing.complianceNote ?? '—',
        to: effectiveComplianceNote ?? '—',
      });
    }

    if (existing.visibility !== input.visibility) {
      changes.push({
        field: 'visibility',
        from: String(existing.visibility),
        to: input.visibility,
      });
    }

    const prevImpactedNames: TeamName[] = Array.isArray(existing.impactedUnitNames)
      ? (existing.impactedUnitNames as TeamName[])
      : [];
    let nextImpactedUnits = existing.impactedUnits ?? [];
    let nextImpactedNames: TeamName[] = prevImpactedNames;
    let newlyAddedUnits: TeamName[] = [];

    if (input.impactedUnits) {
      const existingMap = new Map(
        (nextImpactedUnits as Array<{ unit: TeamName }>).map((u) => [u.unit, u])
      );
      nextImpactedNames = Array.from(new Set(input.impactedUnits)).slice(
        0,
        MAX_IMPACTED_UNITS
      );
      newlyAddedUnits = nextImpactedNames.filter(
        (u) => !prevImpactedNames.includes(u)
      );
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

      const prevSorted = [...prevImpactedNames].sort().join(', ') || '—';
      const nextSorted = [...nextImpactedNames].sort().join(', ') || '—';
      if (prevSorted !== nextSorted) {
        changes.push({
          field: 'impactedUnits',
          from: prevSorted,
          to: nextSorted,
        });
      }
    }

    const prevLinkedPrds: string[] = Array.isArray(existing.linkedPrdIds)
      ? (existing.linkedPrdIds as string[])
      : [];
    // Confidentiality: restricted requests cannot link to shared Product Specs
    const nextLinkedPrds =
      input.visibility === 'restricted'
        ? []
        : Array.from(new Set(input.linkedPrdIds ?? prevLinkedPrds));
    if (
      [...prevLinkedPrds].sort().join(',') !==
      [...nextLinkedPrds].sort().join(',')
    ) {
      changes.push({
        field: 'linkedPrdIds',
        from: prevLinkedPrds.join(', ') || '—',
        to: nextLinkedPrds.join(', ') || '—',
      });
    }

    const prevLinkedRoadmap = (existing.linkedRoadmapId as string | null) ?? null;
    // Confidentiality: restricted requests cannot link to shared Roadmap items
    const nextLinkedRoadmap =
      input.visibility === 'restricted'
        ? null
        : input.linkedRoadmapId !== undefined
          ? input.linkedRoadmapId
          : prevLinkedRoadmap;
    if (prevLinkedRoadmap !== nextLinkedRoadmap) {
      changes.push({
        field: 'linkedRoadmapId',
        from: prevLinkedRoadmap ?? '—',
        to: nextLinkedRoadmap ?? '—',
      });
    }

    if (changes.length === 0 && input.reason.trim().length < 5) {
      throw new HttpsError(
        'invalid-argument',
        'Make at least one change or provide an update explanation.'
      );
    }

    // F2 Confidentiality: prune unauthorized watchers on every update to a restricted request (visibility flip, unit removal, or demoted users)
    const existingWatchers: string[] = Array.isArray(existing.watchers)
      ? (existing.watchers as string[])
      : [];
    const requesterUid = String(existing.requesterUid ?? '');
    const shouldPruneWatchers =
      input.visibility === 'restricted' && existingWatchers.length > 0;

    let nextWatchers = existingWatchers;
    if (shouldPruneWatchers) {
      const toCheck = Array.from(new Set(existingWatchers))
        .filter((uid) => uid && uid !== requesterUid)
        .slice(0, 100);
      const profileByUid = new Map<string, { role?: unknown; unit?: unknown }>();
      if (toCheck.length > 0) {
        const snaps = await Promise.all(
          toCheck.map((uid) => tx.get(db.collection('user_profiles').doc(uid)))
        );
        for (const pSnap of snaps) {
          if (pSnap.exists) {
            profileByUid.set(
              pSnap.id,
              pSnap.data() as { role?: unknown; unit?: unknown }
            );
          }
        }
      }
      nextWatchers = existingWatchers.filter((uid) =>
        isWatcherAuthorizedForRestricted(
          uid,
          requesterUid,
          nextImpactedNames,
          profileByUid.get(uid)
        )
      );
    }

    // Keep bidirectional product_prds & roadmap_items links synchronized atomically,
    // and scrub residual shared intake/automation logs if visibility is restricted.
    const shouldSyncPrds =
      input.visibility === 'restricted' || input.linkedPrdIds !== undefined;
    const shouldSyncRoadmap =
      input.visibility === 'restricted' || input.linkedRoadmapId !== undefined;
    const existingDisplayId =
      typeof existing.displayId === 'string' && existing.displayId.trim()
        ? existing.displayId.trim()
        : null;

    let prdRefsToUnlink: FirebaseFirestore.DocumentReference[] = [];
    let prdRefsToLink: FirebaseFirestore.DocumentReference[] = [];
    let roadmapRefsToUnlink: FirebaseFirestore.DocumentReference[] = [];
    let roadmapRefsToLink: FirebaseFirestore.DocumentReference[] = [];
    let logRefsToDelete: FirebaseFirestore.DocumentReference[] = [];

    const [prdSnap, roadmapSnap, intakeLogSnap, autoLogSnap] = await Promise.all([
      shouldSyncPrds
        ? tx.get(
            db
              .collection('product_prds')
              .where('linkedRequestIds', 'array-contains', input.requestId)
          )
        : Promise.resolve(null),
      shouldSyncRoadmap
        ? tx.get(
            db
              .collection('roadmap_items')
              .where('linkedRequestIds', 'array-contains', input.requestId)
          )
        : Promise.resolve(null),
      input.visibility === 'restricted' && existingDisplayId
        ? tx.get(
            db
              .collection('intake_logs')
              .where('displayId', '==', existingDisplayId)
              .limit(50)
          )
        : Promise.resolve(null),
      input.visibility === 'restricted' && existingDisplayId
        ? tx.get(
            db
              .collection('automation_logs')
              .where('requestDisplayId', '==', existingDisplayId)
              .limit(50)
          )
        : Promise.resolve(null),
    ]);

    if (prdSnap) {
      const currentlyLinkedPrdIds = new Set(prdSnap.docs.map((d) => d.id));
      prdRefsToUnlink = prdSnap.docs
        .filter((d) => !nextLinkedPrds.includes(d.id))
        .map((d) => d.ref);
      const missingPrdIds = nextLinkedPrds.filter(
        (id) => !currentlyLinkedPrdIds.has(id)
      );
      if (missingPrdIds.length > 0) {
        const targetPrdSnaps = await Promise.all(
          missingPrdIds.map((id) => tx.get(db.collection('product_prds').doc(id)))
        );
        prdRefsToLink = targetPrdSnaps
          .filter((s) => s.exists)
          .map((s) => s.ref);
      }
    }

    if (roadmapSnap) {
      const currentlyLinkedRoadmapIds = new Set(
        roadmapSnap.docs.map((d) => d.id)
      );
      roadmapRefsToUnlink = roadmapSnap.docs
        .filter((d) => d.id !== nextLinkedRoadmap)
        .map((d) => d.ref);
      if (
        nextLinkedRoadmap &&
        !currentlyLinkedRoadmapIds.has(nextLinkedRoadmap)
      ) {
        const targetRmSnap = await tx.get(
          db.collection('roadmap_items').doc(nextLinkedRoadmap)
        );
        if (targetRmSnap.exists) {
          roadmapRefsToLink = [targetRmSnap.ref];
        }
      }
    }

    if (intakeLogSnap) {
      logRefsToDelete.push(...intakeLogSnap.docs.map((d) => d.ref));
    }
    if (autoLogSnap) {
      logRefsToDelete.push(...autoLogSnap.docs.map((d) => d.ref));
    }

    const nowTs = FieldValue.serverTimestamp();
    const eventType = input.status === 'Declined' ? 'declined' : 'updated';

    tx.update(reqRef, {
      status: input.status,
      timingType: effectiveTimingType,
      timingLabel: effectiveTimingLabel,
      timingEndDate: effectiveTimingEndDate,
      nextReview: effectiveNextReview,
      nextReviewDate: effectiveNextReviewDate,
      priority: input.priority,
      roadmapLink: input.roadmapLink,
      complianceCheck: input.complianceCheck,
      complianceNote: effectiveComplianceNote,
      visibility: input.visibility,
      impactedUnits: nextImpactedUnits,
      impactedUnitNames: nextImpactedNames,
      watchers: nextWatchers,
      linkedPrdIds: nextLinkedPrds,
      linkedRoadmapId: nextLinkedRoadmap,
      latestUpdate: input.reason,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      updatedAt: nowTs,
    });

    for (const prdRef of prdRefsToUnlink) {
      tx.update(prdRef, {
        linkedRequestIds: FieldValue.arrayRemove(input.requestId),
      });
    }
    for (const prdRef of prdRefsToLink) {
      tx.update(prdRef, {
        linkedRequestIds: FieldValue.arrayUnion(input.requestId),
      });
    }
    for (const rmRef of roadmapRefsToUnlink) {
      tx.update(rmRef, {
        linkedRequestIds: FieldValue.arrayRemove(input.requestId),
      });
    }
    for (const rmRef of roadmapRefsToLink) {
      tx.update(rmRef, {
        linkedRequestIds: FieldValue.arrayUnion(input.requestId),
      });
    }
    for (const logRef of logRefsToDelete) {
      tx.delete(logRef);
    }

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
      team: String(existing.team ?? 'Ops'),
      timingLabel:
        effectiveTimingType === 'not_estimated'
          ? 'Not estimated'
          : `${effectiveTimingType === 'committed' ? 'Committed: ' : 'Estimate: '}${effectiveTimingLabel ?? ''}`,
      nextReview: effectiveNextReview,
      aiScore:
        typeof existing.aiAssessment?.alignmentScore === 'number'
          ? (existing.aiAssessment.alignmentScore as number)
          : null,
      impactedUnits: nextImpactedNames,
      complianceCheck: input.complianceCheck,
      requesterUid,
      requesterName: String(existing.requesterName ?? ''),
      watchers: nextWatchers,
      newlyAddedUnits,
      notifType:
        input.status === 'Declined'
          ? ('declined' as const)
          : changes.some((c) => c.field === 'timing')
            ? ('timing_changed' as const)
            : ('status_evolution' as const),
    };
  });

  await Promise.all([
    notifyWatchers(
      result.watchers,
      caller.uid,
      result.notifType,
      input.requestId,
      result.displayId,
      result.title,
      `${result.displayId} updated (${input.status}): ${input.reason}`,
      {
        visibility: input.visibility,
        requesterUid: result.requesterUid,
        impactedUnitNames: result.impactedUnits,
      }
    ),
    result.newlyAddedUnits.length > 0
      ? notifyUnitLeads(
          result.newlyAddedUnits,
          input.requestId,
          result.displayId,
          result.title,
          {
            status: input.status,
            timing: result.timingLabel,
            visibility: input.visibility,
            actorUid: caller.uid,
          }
        )
      : Promise.resolve(),
    dispatchAutomationEvent(
      db,
      input.status === 'Declined' ? 'request.declined' : 'request.updated',
      {
        displayId: result.displayId,
        title: result.title,
        team: result.team,
        status: input.status,
        timing: result.timingLabel,
        nextReview: result.nextReview,
        aiScore: result.aiScore,
        summary: input.reason,
        actorName: caller.displayName,
        requesterName: result.requesterName,
        impactedUnits: result.impactedUnits,
        complianceCheck: result.complianceCheck,
        visibility: input.visibility,
        portalUrl: getActivePortalUrl(),
      }
    ),
  ]);

  return { ok: true };
});

export const vrpDeclineRequest = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(declineRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const info = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;
    if (TERMINAL_STATUSES.has(String(existing.status))) {
      throw new HttpsError(
        'failed-precondition',
        `Requests in ${existing.status} status cannot be declined.`
      );
    }

    const nowTs = FieldValue.serverTimestamp();
    const complianceCheck =
      input.complianceCheck ?? Boolean(existing.complianceCheck);
    const effectiveComplianceNote = complianceCheck
      ? String(
          input.complianceNote ?? existing.complianceNote ?? input.reason
        ).slice(0, 500)
      : null;

    const declineChanges: Array<{ field: string; from: string; to: string }> = [
      {
        field: 'status',
        from: String(existing.status),
        to: 'Declined',
      },
    ];
    if (existing.timingType && existing.timingType !== 'not_estimated') {
      const oldTiming = `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`;
      declineChanges.push({
        field: 'timing',
        from: oldTiming,
        to: 'Not estimated',
      });
    }
    if (existing.timingEndDate) {
      declineChanges.push({
        field: 'timingEndDate',
        from: String(existing.timingEndDate),
        to: '—',
      });
    }
    if (existing.nextReview) {
      declineChanges.push({
        field: 'nextReview',
        from: String(existing.nextReview),
        to: '—',
      });
    }
    if (existing.nextReviewDate) {
      declineChanges.push({
        field: 'nextReviewDate',
        from: String(existing.nextReviewDate),
        to: '—',
      });
    }
    if (Boolean(existing.complianceCheck) !== complianceCheck) {
      declineChanges.push({
        field: 'complianceCheck',
        from: existing.complianceCheck ? 'Flagged' : 'Clear',
        to: complianceCheck ? 'Flagged' : 'Clear',
      });
    }
    if ((existing.complianceNote ?? null) !== effectiveComplianceNote) {
      declineChanges.push({
        field: 'complianceNote',
        from: existing.complianceNote ? String(existing.complianceNote) : '—',
        to: effectiveComplianceNote ?? '—',
      });
    }

    tx.update(reqRef, {
      status: 'Declined',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      nextReviewDate: null,
      complianceCheck,
      complianceNote: effectiveComplianceNote,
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
      changes: declineChanges,
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      team: String(existing.team ?? 'Ops'),
      requesterUid: String(existing.requesterUid ?? ''),
      requesterName: String(existing.requesterName ?? ''),
      impactedUnits: Array.isArray(existing.impactedUnitNames)
        ? (existing.impactedUnitNames as string[])
        : [],
      watchers: Array.isArray(existing.watchers)
        ? (existing.watchers as string[])
        : [],
      visibility:
        existing.visibility === 'restricted'
          ? ('restricted' as const)
          : ('team' as const),
    };
  });

  await Promise.all([
    notifyWatchers(
      info.watchers,
      caller.uid,
      'declined',
      input.requestId,
      info.displayId,
      info.title,
      `${info.displayId} was declined: ${input.reason}`,
      {
        visibility: info.visibility,
        requesterUid: info.requesterUid,
        impactedUnitNames: info.impactedUnits,
      }
    ),
    dispatchAutomationEvent(db, 'request.declined', {
      displayId: info.displayId,
      title: info.title,
      team: info.team,
      status: 'Declined',
      timing: 'Not estimated',
      summary: `Declined: ${input.reason}`,
      actorName: caller.displayName,
      requesterName: info.requesterName,
      impactedUnits: info.impactedUnits,
      visibility: info.visibility,
      portalUrl: getActivePortalUrl(),
    }),
  ]);

  return { ok: true };
});

export const vrpWithdrawRequest = onVrpCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(withdrawRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const historyRef = reqRef.collection('history').doc();

  const info = await db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
    const existing = snap.data()!;

    const isOwner = existing.requesterUid === caller.uid;
    const isAdminWithdrawingExternalIntake =
      isAdminRole(caller.role) &&
      (existing.requesterUid === 'google-form-intake' ||
        existing.requesterUid === 'google-chat-intake' ||
        existing.source === 'Google Form' ||
        existing.source === 'Google Chat');

    if (!isOwner && !isAdminWithdrawingExternalIntake) {
      throw new HttpsError(
        'permission-denied',
        'Only the original requester (or a Product Admin for Form/Chat submissions) can withdraw this request.'
      );
    }

    if (TERMINAL_STATUSES.has(String(existing.status))) {
      throw new HttpsError(
        'failed-precondition',
        'Only open requests can be withdrawn.'
      );
    }

    const reasonText =
      input.reason ??
      (isAdminWithdrawingExternalIntake && !isOwner
        ? 'Withdrawn on behalf of external Form/Chat requester.'
        : 'Requester confirmed this work is no longer needed.');
    const nowTs = FieldValue.serverTimestamp();

    tx.update(reqRef, {
      status: 'Withdrawn',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      nextReviewDate: null,
      latestUpdate: isAdminWithdrawingExternalIntake && !isOwner
        ? `Withdrawn (on behalf of requester): ${reasonText}`
        : `Withdrawn by requester: ${reasonText}`,
      latestUpdateAt: nowTs,
      latestUpdateBy: caller.displayName,
      updatedAt: nowTs,
    });

    const withdrawChanges: Array<{ field: string; from: string; to: string }> = [
      {
        field: 'status',
        from: String(existing.status),
        to: 'Withdrawn',
      },
    ];
    if (existing.timingType && existing.timingType !== 'not_estimated') {
      const oldTiming = `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`;
      withdrawChanges.push({
        field: 'timing',
        from: oldTiming,
        to: 'Not estimated',
      });
    }
    if (existing.timingEndDate) {
      withdrawChanges.push({
        field: 'timingEndDate',
        from: String(existing.timingEndDate),
        to: '—',
      });
    }
    if (existing.nextReview) {
      withdrawChanges.push({
        field: 'nextReview',
        from: String(existing.nextReview),
        to: '—',
      });
    }
    if (existing.nextReviewDate) {
      withdrawChanges.push({
        field: 'nextReviewDate',
        from: String(existing.nextReviewDate),
        to: '—',
      });
    }

    tx.set(historyRef, {
      type: 'withdrawn',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      reason: reasonText,
      changes: withdrawChanges,
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      team: String(existing.team ?? 'Ops'),
      requesterUid: String(existing.requesterUid ?? ''),
      requesterName: String(existing.requesterName ?? ''),
      impactedUnits: Array.isArray(existing.impactedUnitNames)
        ? (existing.impactedUnitNames as string[])
        : [],
      watchers: Array.isArray(existing.watchers)
        ? (existing.watchers as string[])
        : [],
      visibility:
        existing.visibility === 'restricted'
          ? ('restricted' as const)
          : ('team' as const),
      reasonText,
    };
  });

  await Promise.all([
    notifyWatchers(
      info.watchers,
      caller.uid,
      'withdrawn',
      input.requestId,
      info.displayId,
      info.title,
      `${info.displayId} was withdrawn: ${info.reasonText}`,
      {
        visibility: info.visibility,
        requesterUid: info.requesterUid,
        impactedUnitNames: info.impactedUnits,
      }
    ),
    dispatchAutomationEvent(db, 'request.withdrawn', {
      displayId: info.displayId,
      title: info.title,
      team: info.team,
      status: 'Withdrawn',
      timing: 'Not estimated',
      summary: `Withdrawn: ${info.reasonText}`,
      actorName: caller.displayName,
      requesterName: info.requesterName,
      visibility: info.visibility,
      portalUrl: getActivePortalUrl(),
    }),
  ]);

  return { ok: true };
});

export const vrpToggleWatchRequest = onVrpCall(async (request) => {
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

export const vrpRespondUnitImpact = onVrpCall(async (request) => {
  const caller = requireAuth(request);
  const input = parseOrThrow(respondUnitImpactSchema, request.data);

  const isAdmin = isAdminRole(caller.role);
  const allowed =
    isAdmin || (caller.role === 'unit_lead' && caller.unit === input.unit);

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

    if (TERMINAL_STATUSES.has(String(existing.status))) {
      throw new HttpsError(
        'failed-precondition',
        `Unit impact checks cannot be modified on ${existing.status} requests.`
      );
    }

    const existingUnitNames = Array.isArray(existing.impactedUnitNames)
      ? (existing.impactedUnitNames as TeamName[])
      : [];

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

    const idx = list.findIndex((item) => item.unit === input.unit);

    // Non-admin Unit Leads can ONLY respond to requests where their unit is already listed as impacted
    if (!isAdmin && (!existingUnitNames.includes(input.unit) || idx < 0)) {
      throw new HttpsError(
        'permission-denied',
        `${input.unit} is not listed as an impacted unit on this request.`
      );
    }

    if (idx < 0 && list.length >= MAX_IMPACTED_UNITS) {
      throw new HttpsError(
        'failed-precondition',
        `A request can track at most ${MAX_IMPACTED_UNITS} impacted units.`
      );
    }

    const nowIso = new Date().toISOString();
    const updatedItem = {
      unit: input.unit,
      status: input.decision,
      leadName: caller.displayName,
      leadUid: caller.uid,
      note: input.note,
      updatedAt: nowIso,
    };

    const prevStatus = idx >= 0 ? String(list[idx].status) : 'none';

    if (idx >= 0) {
      list[idx] = updatedItem;
    } else {
      list.push(updatedItem);
    }

    const unitNames = Array.from(
      new Set<TeamName>([...existingUnitNames, input.unit])
    ).slice(0, MAX_IMPACTED_UNITS);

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
          from: prevStatus,
          to: input.decision,
        },
      ],
      createdAt: nowTs,
    });

    return {
      displayId: String(existing.displayId ?? input.requestId),
      title: String(existing.title ?? ''),
      team: String(existing.team ?? 'Ops'),
      status: String(existing.status ?? 'Under review'),
      requesterUid: String(existing.requesterUid ?? ''),
      impactedUnits: unitNames,
      watchers: Array.isArray(existing.watchers)
        ? (existing.watchers as string[])
        : [],
      visibility:
        existing.visibility === 'restricted'
          ? ('restricted' as const)
          : ('team' as const),
      reasonText,
    };
  });

  await Promise.all([
    notifyWatchers(
      info.watchers,
      caller.uid,
      'unit_confirmed',
      input.requestId,
      info.displayId,
      info.title,
      `${input.unit} Unit Lead ${input.decision} ${info.displayId}: ${info.reasonText}`,
      {
        visibility: info.visibility,
        requesterUid: info.requesterUid,
        impactedUnitNames: info.impactedUnits,
      }
    ),
    dispatchAutomationEvent(db, 'unit.impact_responded', {
      displayId: info.displayId,
      title: info.title,
      team: info.team,
      status: info.status,
      timing: `${input.unit} Unit: ${input.decision}`,
      summary: `${input.unit} Unit Lead (${caller.displayName}) ${input.decision}: ${info.reasonText}`,
      actorName: caller.displayName,
      impactedUnits: [input.unit],
      visibility: info.visibility,
      portalUrl: getActivePortalUrl(),
    }),
  ]);

  return { ok: true };
});

export const vrpRescoreRequest = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(rescoreRequestSchema, request.data);

  const reqRef = db.collection('requests').doc(input.requestId);
  const snap = await reqRef.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Request not found.');
  const existing = snap.data()!;

  if (existing.status === 'Withdrawn' || existing.status === 'Declined') {
    throw new HttpsError(
      'failed-precondition',
      `Closed (${existing.status}) requests cannot be re-scored.`
    );
  }

  const { vision, roadmap, framework, model, backend } = await loadAiContext();
  const existingVisibility: 'team' | 'restricted' =
    existing.visibility === 'restricted' ? 'restricted' : 'team';
  const aiAssessment = await scoreRequestWithAi(
    {
      title: String(existing.title),
      problem: String(existing.problem),
      team: existing.team as TeamName,
      priority: String(existing.priority),
      requestedImpactedUnits: Array.isArray(existing.impactedUnitNames)
        ? (existing.impactedUnitNames as TeamName[])
        : [],
      visibility: existingVisibility,
    },
    vision,
    roadmap,
    framework,
    {
      model,
      backend,
      allowExternalAi: existingVisibility !== 'restricted',
    }
  );

  const nowTs = FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const latestSnap = await tx.get(reqRef);
    if (!latestSnap.exists) {
      throw new HttpsError('not-found', 'Request not found.');
    }
    const latest = latestSnap.data()!;
    if (latest.status === 'Withdrawn' || latest.status === 'Declined') {
      throw new HttpsError(
        'failed-precondition',
        `Closed (${latest.status}) requests cannot be re-scored.`
      );
    }
    const oldScore = latest.aiAssessment?.alignmentScore ?? '—';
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

export const vrpUpdateVisionConfig = onVrpCall(async (request) => {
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

export const vrpUpsertPrd = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(upsertPrdSchema, request.data);

  const uniqueLinkedIds = Array.from(new Set(input.linkedRequestIds));
  const docRef = input.id
    ? db.collection('product_prds').doc(input.id)
    : db.collection('product_prds').doc();

  await db.runTransaction(async (tx) => {
    const [reqSnaps, backRefSnap] = await Promise.all([
      uniqueLinkedIds.length > 0
        ? Promise.all(
            uniqueLinkedIds.map((id) =>
              tx.get(db.collection('requests').doc(id))
            )
          )
        : Promise.resolve([]),
      input.id
        ? tx.get(
            db
              .collection('requests')
              .where('linkedPrdIds', 'array-contains', docRef.id)
          )
        : Promise.resolve(null),
    ]);

    const reqRefsToLink: FirebaseFirestore.DocumentReference[] = [];
    for (const reqSnap of reqSnaps) {
      if (reqSnap.exists) {
        if (reqSnap.data()?.visibility === 'restricted') {
          throw new HttpsError(
            'failed-precondition',
            'Restricted requests cannot be linked to shared Product Specs.'
          );
        }
        reqRefsToLink.push(reqSnap.ref);
      }
    }

    const reqRefsToUnlink = backRefSnap
      ? backRefSnap.docs
          .filter((d) => !uniqueLinkedIds.includes(d.id))
          .map((d) => d.ref)
      : [];

    tx.set(docRef, {
      code: input.code,
      title: input.title,
      ownerTeam: input.ownerTeam,
      status: input.status,
      summary: input.summary,
      content: input.content,
      externalUrl: input.externalUrl,
      linkedRequestIds: uniqueLinkedIds,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.displayName,
    });

    for (const reqRef of reqRefsToLink) {
      tx.update(reqRef, {
        linkedPrdIds: FieldValue.arrayUnion(docRef.id),
      });
    }
    for (const reqRef of reqRefsToUnlink) {
      tx.update(reqRef, {
        linkedPrdIds: FieldValue.arrayRemove(docRef.id),
      });
    }
  });

  return { id: docRef.id };
});

export const vrpIngestRoadmapDoc = onVrpCall(async (request) => {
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

export const vrpUpdateDecisionFramework = onVrpCall(async (request) => {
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

export const vrpMarkNotificationsRead = onVrpCall(async (request) => {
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
      throw new HttpsError(
        'permission-denied',
        'Cannot modify another user notification.'
      );
    }
    await ref.update({ read: true });
    return { updated: 1 };
  }

  return { updated: 0 };
});

export const vrpSetUserRole = onVrpCall(async (request) => {
  const caller = requireSuperAdmin(request);
  const input = parseOrThrow(setUserRoleSchema, request.data);
  const normalizedEmail = input.email.trim().toLowerCase();

  if (
    normalizedEmail === PRIMARY_SUPER_ADMIN_EMAIL &&
    input.role !== 'super_admin'
  ) {
    throw new HttpsError(
      'failed-precondition',
      `Primary Super Admin (${PRIMARY_SUPER_ADMIN_EMAIL}) cannot be demoted.`
    );
  }

  const unit = input.role === 'unit_lead' ? input.unit : null;
  if (input.role === 'unit_lead' && !unit) {
    throw new HttpsError(
      'invalid-argument',
      'Select which unit a Unit Lead represents.'
    );
  }

  const effectivePermissions: PortalPermission[] = isAdminRole(input.role)
    ? [...PORTAL_PERMISSIONS]
    : Array.from(new Set(input.permissions ?? []));
  const claimPerms: PortalPermission[] = isAdminRole(input.role)
    ? []
    : effectivePermissions;

  let targetUser = null;
  try {
    targetUser = await auth.getUserByEmail(normalizedEmail);
  } catch {
    targetUser = null;
  }

  const inviteId = inviteDocIdForEmail(normalizedEmail);

  // User has NOT signed in yet -> persist a pre-assigned role invite that auto-applies on first sign-in
  if (!targetUser) {
    const nowIso = new Date().toISOString();
    await db
      .collection('role_invites')
      .doc(inviteId)
      .set({
        id: inviteId,
        email: normalizedEmail,
        displayName:
          input.displayName || normalizedEmail.split('@')[0] || 'Invited User',
        role: input.role,
        unit,
        permissions: effectivePermissions,
        invitedBy: caller.displayName,
        updatedAt: nowIso,
      });

    return {
      uid: null,
      inviteId,
      pending: true,
      email: normalizedEmail,
      role: input.role,
      unit,
      permissions: effectivePermissions,
    };
  }

  if (targetUser.uid === caller.uid && input.role !== 'super_admin') {
    throw new HttpsError(
      'failed-precondition',
      'You cannot remove your own super_admin role.'
    );
  }

  const existingClaims = (targetUser.customClaims ?? {}) as Record<string, unknown>;
  const prevRole = getRoleFromClaims(existingClaims);
  const prevUnit = getUnitFromClaims(existingClaims);
  const prevPermissions = getPermissionsFromClaims(existingClaims);

  await auth.setCustomUserClaims(targetUser.uid, {
    ...existingClaims,
    rtRole: input.role,
    rtUnit: unit,
    rtPerms: claimPerms,
    rtInvited: true,
  });

  // Immediately revoke refresh tokens on role demotion, Unit Lead unit reassignment, or permission revocation
  const permissionRevoked = prevPermissions.some(
    (p) => !effectivePermissions.includes(p)
  );
  const isDemotion =
    ROLE_RANK[input.role] < ROLE_RANK[prevRole] ||
    (prevRole === 'unit_lead' && input.role === 'unit_lead' && prevUnit !== unit) ||
    permissionRevoked;
  if (isDemotion) {
    await auth.revokeRefreshTokens(targetUser.uid);
  }

  await Promise.all([
    db
      .collection('user_profiles')
      .doc(targetUser.uid)
      .set(
        {
          uid: targetUser.uid,
          displayName:
            input.displayName ||
            targetUser.displayName ||
            (targetUser.email ? targetUser.email.split('@')[0] : 'Vitara User'),
          role: input.role,
          unit,
          permissions: effectivePermissions,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      ),
    db.collection('role_invites').doc(inviteId).delete().catch(() => {}),
  ]);

  return {
    uid: targetUser.uid,
    inviteId: null,
    pending: false,
    email: normalizedEmail,
    role: input.role,
    unit,
    permissions: effectivePermissions,
  };
});

export const vrpListRoleInvites = onVrpCall(async (request) => {
  requireSuperAdmin(request);

  const [invitesSnap, profilesSnap] = await Promise.all([
    db.collection('role_invites').limit(100).get(),
    db.collection('user_profiles').limit(200).get(),
  ]);

  const invites = invitesSnap.docs
    .map((d) => {
      const x = d.data();
      return {
        id: d.id,
        email: String(x.email ?? ''),
        displayName: String(x.displayName ?? ''),
        role: (x.role as UserRole) ?? 'employee',
        unit: (x.unit as TeamName | null) ?? null,
        permissions: Array.isArray(x.permissions)
          ? (x.permissions as PortalPermission[])
          : [],
        invitedBy: String(x.invitedBy ?? 'Super Admin'),
        updatedAt: String(x.updatedAt ?? new Date().toISOString()),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  // Resolve Auth emails for active users (Super Admin only, never stored in public Firestore)
  const uids = profilesSnap.docs
    .map((d) => d.id)
    .filter((uid) => !isSyntheticUid(uid));
  const userEmails: Record<string, string> = {};
  for (let i = 0; i < uids.length; i += 100) {
    const chunk = uids.slice(i, i + 100).map((uid) => ({ uid }));
    try {
      const res = await auth.getUsers(chunk);
      for (const u of res.users) {
        if (u.email) userEmails[u.uid] = u.email.toLowerCase();
      }
    } catch {
      // Non-fatal if a stale profile UID no longer exists in Auth
    }
  }

  return {
    invites,
    userEmails,
    primarySuperAdminEmail: PRIMARY_SUPER_ADMIN_EMAIL,
    superAdminEmails: [...getBootstrapEmails()],
  };
});

export const vrpDeleteRoleInvite = onVrpCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(deleteRoleInviteSchema, request.data);
  await db.collection('role_invites').doc(input.inviteId).delete();
  return { ok: true };
});

export const vrpConfigureIntakeSettings = onVrpCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(configureIntakeSettingsSchema, request.data);

  const metaRef = db.collection('meta').doc('intake_config');
  const existingMetaSnap = await metaRef.get();
  const existingMeta = existingMetaSnap.exists ? existingMetaSnap.data() : null;

  let plainSecret: string | null = null;
  const hasSecret = Boolean(
    input.rotateSecret || existingMeta?.webhookSecretHash
  );

  const updatePayload: Record<string, unknown> = {
    googleFormUrl: input.googleFormUrl,
    hasSecret,
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (input.rotateSecret) {
    plainSecret = crypto.randomBytes(24).toString('hex');
    const hash = crypto.createHash('sha256').update(plainSecret).digest('hex');
    updatePayload.webhookSecretHash = hash;
  }

  await metaRef.set(updatePayload, { merge: true });

  await db
    .collection('vision_config')
    .doc('intake_public')
    .set(
      {
        googleFormUrl: input.googleFormUrl,
        hasSecret,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

  return {
    ok: true,
    plainSecret,
  };
});

export const vrpSeedPortalData = onVrpCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(seedPortalSchema, request.data);
  const isReset = input.mode === 'reset';

  if (isReset) {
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
  let seededCount = 0;

  // In 'seed' mode, ONLY create missing docs — never overwrite live Vision, Framework, PRDs, Roadmap, or Requests
  const visionRef = db.collection('vision_config').doc('active');
  const frameworkRef = db.collection('decision_framework').doc('active');
  const [visionSnap, frameworkSnap] = await Promise.all([
    visionRef.get(),
    frameworkRef.get(),
  ]);

  if (isReset || !visionSnap.exists) {
    batch.set(visionRef, SEED_VISION_DOC);
  }
  if (isReset || !frameworkSnap.exists) {
    batch.set(frameworkRef, SEED_FRAMEWORK_DOC);
  }

  for (const rm of SEED_ROADMAP_ITEMS) {
    const ref = db.collection('roadmap_items').doc(rm.id);
    if (isReset || !(await ref.get()).exists) {
      batch.set(ref, rm);
    }
  }

  for (const prd of SEED_PRDS) {
    const ref = db.collection('product_prds').doc(prd.id);
    if (isReset || !(await ref.get()).exists) {
      batch.set(ref, prd);
    }
  }

  const seedRequests = buildSeedRequestsWithScores();
  for (const req of seedRequests) {
    const { id, ...rest } = req;
    const reqRef = db.collection('requests').doc(id);
    if (!isReset && (await reqRef.get()).exists) {
      continue;
    }

    seededCount += 1;
    batch.set(reqRef, {
      ...rest,
      createdAt: Timestamp.fromDate(new Date(rest.createdAt)),
      updatedAt: Timestamp.fromDate(new Date(rest.updatedAt)),
      latestUpdateAt: Timestamp.fromDate(new Date(rest.latestUpdateAt)),
    });

    const richHistory = SEED_HISTORY_MAP[id];
    if (richHistory && richHistory.length > 0) {
      for (const h of richHistory) {
        batch.set(reqRef.collection('history').doc(h.id), {
          type: h.type,
          actorUid: h.actorUid,
          actorName: h.actorName,
          actorRole: h.actorRole,
          reason: h.reason,
          changes: h.changes,
          createdAt: Timestamp.fromDate(new Date(h.createdAt)),
        });
      }
    } else {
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
  }

  const aiSettingsRef = db.collection('integrations_public').doc('ai_settings');
  const connectorsPubRef = db.collection('integrations_public').doc('connectors');
  const [aiSettingsSnap, connectorsPubSnap] = await Promise.all([
    aiSettingsRef.get(),
    connectorsPubRef.get(),
  ]);
  if (isReset || !aiSettingsSnap.exists) {
    batch.set(aiSettingsRef, SEED_AI_SETTINGS_DOC);
  }
  if (isReset || !connectorsPubSnap.exists) {
    batch.set(connectorsPubRef, SEED_CONNECTORS_PUBLIC_DOC);
  }

  for (const logItem of SEED_INTAKE_LOGS_LIST) {
    const { id, createdAt, ...rest } = logItem;
    const ref = db.collection('intake_logs').doc(id);
    if (isReset || !(await ref.get()).exists) {
      batch.set(ref, {
        ...rest,
        createdAt: Timestamp.fromDate(new Date(createdAt)),
      });
    }
  }

  for (const aLog of SEED_AUTOMATION_LOGS_LIST) {
    const { id, createdAt, ...rest } = aLog;
    const ref = db.collection('automation_logs').doc(id);
    if (isReset || !(await ref.get()).exists) {
      batch.set(ref, {
        ...rest,
        createdAt: Timestamp.fromDate(new Date(createdAt)),
      });
    }
  }

  const counterRef = db.collection('meta').doc('counters');
  const counterSnap = await counterRef.get();
  if (
    !counterSnap.exists ||
    Number(counterSnap.data()?.nextRequestNumber ?? 0) < MIN_REQUEST_SEQ
  ) {
    batch.set(counterRef, { nextRequestNumber: MIN_REQUEST_SEQ }, { merge: true });
  }

  await batch.commit();
  return { ok: true, count: seededCount };
});

export const vrpGoogleFormWebhook = onVrpRequest(async (req, res) => {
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

  // Fast pre-check if Google Forms response ID is supplied (atomic lock is enforced inside db.runTransaction below)
  const dedupRef = input.formResponseId
    ? db.collection('meta').doc(formResponseDedupDocId(input.formResponseId))
    : null;

  const logDuplicateAndRespond = async (dupInfo: {
    id: string;
    displayId: string;
    title?: string;
    team?: TeamName;
    requesterName?: string;
    aiScore?: number;
  }) => {
    try {
      await db.collection('intake_logs').doc().set({
        source: 'Google Form',
        displayId: dupInfo.displayId || dupInfo.id,
        title: (dupInfo.title ?? input.title ?? 'Duplicate Form Entry').slice(
          0,
          160
        ),
        team: dupInfo.team ?? 'Ops',
        requesterName: (
          dupInfo.requesterName ??
          input.requesterName ??
          'Google Form Requester'
        ).slice(0, 80),
        aiScore: Number(dupInfo.aiScore ?? 0),
        status: 'duplicate',
        createdAt: FieldValue.serverTimestamp(),
      });
    } catch {
      // Non-fatal logging
    }
    res.status(200).json({
      duplicate: true,
      id: dupInfo.id,
      displayId: dupInfo.displayId,
    });
  };

  if (input.formResponseId && dedupRef) {
    const preDedupSnap = await dedupRef.get();
    if (preDedupSnap.exists) {
      const d = preDedupSnap.data()!;
      await logDuplicateAndRespond({
        id: String(d.requestId ?? ''),
        displayId: String(d.displayId ?? ''),
        title: typeof d.title === 'string' ? d.title : undefined,
        team: d.team as TeamName | undefined,
        requesterName:
          typeof d.requesterName === 'string' ? d.requesterName : undefined,
        aiScore: typeof d.aiScore === 'number' ? d.aiScore : undefined,
      });
      return;
    }
    const dupSnap = await db
      .collection('requests')
      .where('sourceResponseId', '==', input.formResponseId)
      .limit(1)
      .get();
    if (!dupSnap.empty) {
      const existingDup = dupSnap.docs[0].data();
      await logDuplicateAndRespond({
        id: dupSnap.docs[0].id,
        displayId: String(existingDup.displayId ?? dupSnap.docs[0].id),
        title:
          typeof existingDup.title === 'string' ? existingDup.title : undefined,
        team: existingDup.team as TeamName | undefined,
        requesterName:
          typeof existingDup.requesterName === 'string'
            ? existingDup.requesterName
            : undefined,
        aiScore: Number(existingDup.aiAssessment?.alignmentScore ?? 0),
      });
      return;
    }
  }

  const requesterName = (
    input.requesterName ||
    (input.requesterEmail ? input.requesterEmail.split('@')[0] : '') ||
    'Google Form Requester'
  )
    .trim()
    .slice(0, 80);

  const firstLineFallback = (
    input.problem ||
    input.expectedOutcome ||
    'Feature Request'
  )
    .split(/\r?\n/)[0]
    .trim();
  const collapsedFallback = (
    input.problem ||
    input.expectedOutcome ||
    'Feature Request'
  )
    .replace(/\s+/g, ' ')
    .trim();
  const resolvedTitle = (
    input.title ||
    (firstLineFallback.length >= 3 ? firstLineFallback : collapsedFallback)
  ).slice(0, 160);

  const baseProblem = input.problem?.trim() ?? '';
  const problemSections: string[] = [];
  if (baseProblem) {
    problemSections.push(baseProblem);
  }
  if (
    input.expectedOutcome?.trim() &&
    !baseProblem.includes(input.expectedOutcome.trim())
  ) {
    problemSections.push(`Expected outcome: ${input.expectedOutcome.trim()}`);
  }
  if (
    input.referenceModel?.trim() &&
    !baseProblem.includes(input.referenceModel.trim())
  ) {
    problemSections.push(
      `Similar features / reference model: ${input.referenceModel.trim()}`
    );
  }
  if (
    input.consequences?.trim() &&
    !baseProblem.includes(input.consequences.trim())
  ) {
    problemSections.push(
      `Consequences if not implemented: ${input.consequences.trim()}`
    );
  }
  const resolvedProblem = (
    problemSections.join('\n\n') || resolvedTitle
  ).slice(0, 3000);

  let requesterUid = 'google-form-intake';
  let watchers: string[] = [];
  let profileUnit: TeamName | undefined;

  if (input.requesterEmail) {
    try {
      const userRecord = await auth.getUserByEmail(
        input.requesterEmail.toLowerCase()
      );
      if (canBindWebhookRequester(userRecord)) {
        requesterUid = userRecord.uid;
        watchers = [userRecord.uid];
        const profileSnap = await db
          .collection('user_profiles')
          .doc(userRecord.uid)
          .get();
        const rawUnit = profileSnap.exists
          ? (profileSnap.data()?.unit as string | undefined)
          : undefined;
        if (rawUnit && (TEAMS as readonly string[]).includes(rawUnit)) {
          profileUnit = rawUnit as TeamName;
        }
      }
    } catch {
      // Unregistered, disabled, unverified, or external email — keep anonymous intake identity
    }
  }

  const resolvedTeam: TeamName =
    input.team ??
    profileUnit ??
    inferTeamFromText(`${resolvedTitle}\n${resolvedProblem}`);

  const aiCtx = await loadAiContext();
  const rawAssessment = await scoreRequestWithAi(
    {
      title: resolvedTitle,
      problem: resolvedProblem,
      team: resolvedTeam,
      priority: input.priority,
      requestedImpactedUnits: input.impactedUnits,
      visibility: 'team',
    },
    aiCtx.vision,
    aiCtx.roadmap,
    aiCtx.framework,
    { model: aiCtx.model, backend: aiCtx.backend }
  );

  const { aiAssessment, detectedUnits } = applyAiPolicy(rawAssessment, aiCtx);

  const impactedUnitNames = Array.from(
    new Set<TeamName>([
      resolvedTeam,
      ...input.impactedUnits,
      ...detectedUnits,
    ])
  ).slice(0, MAX_IMPACTED_UNITS);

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

  const txOutcome = await db.runTransaction(async (tx) => {
    // Atomic idempotency check inside transaction eliminates concurrent duplicate-creation race
    if (input.formResponseId && dedupRef) {
      const dedupSnap = await tx.get(dedupRef);
      if (dedupSnap.exists) {
        const d = dedupSnap.data()!;
        return {
          duplicate: true as const,
          id: String(d.requestId ?? ''),
          displayId: String(d.displayId ?? ''),
          title: typeof d.title === 'string' ? d.title : resolvedTitle,
          team: (d.team as TeamName) ?? resolvedTeam,
          requesterName:
            typeof d.requesterName === 'string'
              ? d.requesterName
              : requesterName,
          aiScore:
            typeof d.aiScore === 'number'
              ? d.aiScore
              : aiAssessment.alignmentScore,
        };
      }
      const legacyDupSnap = await tx.get(
        db
          .collection('requests')
          .where('sourceResponseId', '==', input.formResponseId)
          .limit(1)
      );
      if (!legacyDupSnap.empty) {
        const existingDup = legacyDupSnap.docs[0].data();
        return {
          duplicate: true as const,
          id: legacyDupSnap.docs[0].id,
          displayId: String(
            existingDup.displayId ?? legacyDupSnap.docs[0].id
          ),
          title: String(existingDup.title ?? resolvedTitle),
          team: (existingDup.team as TeamName) ?? resolvedTeam,
          requesterName: String(existingDup.requesterName ?? requesterName),
          aiScore: Number(existingDup.aiAssessment?.alignmentScore ?? 0),
        };
      }
    }

    const counterSnap = await tx.get(counterRef);
    const currentNext = counterSnap.exists
      ? Number(counterSnap.data()?.nextRequestNumber ?? MIN_REQUEST_SEQ)
      : MIN_REQUEST_SEQ;
    const seq =
      Number.isFinite(currentNext) && currentNext >= MIN_REQUEST_SEQ
        ? currentNext
        : MIN_REQUEST_SEQ;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;

    tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });
    const nowTs = FieldValue.serverTimestamp();

    if (input.formResponseId && dedupRef) {
      tx.set(dedupRef, {
        sourceResponseId: input.formResponseId,
        requestId: reqRef.id,
        displayId,
        title: resolvedTitle,
        team: resolvedTeam,
        requesterName,
        aiScore: aiAssessment.alignmentScore,
        createdAt: nowTs,
      });
    }

    tx.set(reqRef, {
      displayId,
      title: resolvedTitle,
      problem: resolvedProblem,
      team: resolvedTeam,
      requesterUid,
      requesterName,
      source: 'Google Form',
      sourceResponseId: input.formResponseId ?? null,
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: null, // AI matches stay suggestions until the product team links one
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      nextReviewDate: nextWeeklyTriageDate(),
      complianceCheck: aiAssessment.complianceRisk,
      complianceNote: aiAssessment.complianceHint,
      visibility: 'team',
      latestUpdate: `Submitted via Google Form. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      latestUpdateAt: nowTs,
      latestUpdateBy: requesterName,
      createdAt: nowTs,
      updatedAt: nowTs,
      aiAssessment,
      impactedUnits,
      impactedUnitNames,
      watchers,
      linkedPrdIds: [],
      linkedRoadmapId: null,
    });

    tx.set(reqRef.collection('history').doc(), {
      type: 'created',
      actorUid: requesterUid,
      actorName: requesterName,
      actorRole: 'employee',
      reason: 'Submitted via Google Form webhook',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: nowTs,
    });

    tx.set(db.collection('intake_logs').doc(), {
      source: 'Google Form',
      displayId,
      title: resolvedTitle,
      team: resolvedTeam,
      requesterName,
      aiScore: aiAssessment.alignmentScore,
      status: 'accepted',
      createdAt: nowTs,
    });

    return { duplicate: false as const, id: reqRef.id, displayId };
  });

  if (txOutcome.duplicate) {
    await logDuplicateAndRespond(txOutcome);
    return;
  }

  const created = txOutcome;

  const formEmailTargets = await resolveRequestCreatedEmailRecipients(
    impactedUnitNames,
    input.requesterEmail ?? null
  );

  await Promise.all([
    notifyUnitLeads(
      impactedUnitNames,
      created.id,
      created.displayId,
      resolvedTitle,
      {
        status: 'Submitted',
        timing: 'Not estimated',
        visibility: 'team',
        actorUid: requesterUid,
      }
    ),
    dispatchAutomationEvent(db, 'request.created', {
      displayId: created.displayId,
      title: resolvedTitle,
      team: resolvedTeam,
      status: 'Submitted',
      timing: 'Not estimated',
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      aiScore: aiAssessment.alignmentScore,
      aiTier: aiAssessment.alignmentTier,
      priority: input.priority,
      problem: resolvedProblem,
      summary: `Google Form submission by ${requesterName}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      requesterName,
      impactedUnits: impactedUnitNames,
      complianceCheck: aiAssessment.complianceRisk,
      portalUrl: getActivePortalUrl(),
      emailRecipients: formEmailTargets.stakeholders,
      requesterEmail: formEmailTargets.requesterEmail,
    }),
  ]);

  res.status(201).json({
    id: created.id,
    displayId: created.displayId,
    team: resolvedTeam,
    aiAssessment,
  });
});

// ─── AI Settings, Tool Connectors, Excel/Docs Import & Automated Sweeps ────────

export const vrpConfigureAiSettings = onVrpCall(async (request) => {
  const caller = requireSuperAdmin(request);
  const input = parseOrThrow(configureAiSettingsSchema, request.data);

  const payload = {
    ...input,
    updatedAt: new Date().toISOString(),
    updatedBy: caller.displayName,
  };

  await db
    .collection('integrations_public')
    .doc('ai_settings')
    .set(payload);

  return payload;
});

export const vrpUpsertConnector = onVrpCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(upsertConnectorSchema, request.data);

  const secretsRef = db.collection('meta').doc('integrations_secrets');
  const publicRef = db.collection('integrations_public').doc('connectors');
  const nowIso = new Date().toISOString();

  const savedPublic = await db.runTransaction(async (tx) => {
    const [secretSnap, pubSnap] = await Promise.all([
      tx.get(secretsRef),
      tx.get(publicRef),
    ]);

    const secretItems = secretSnap.exists
      ? ((secretSnap.data()?.items ?? []) as StoredConnectorSecret[])
      : [];
    const pubItems = pubSnap.exists
      ? ((pubSnap.data()?.items ?? []) as Array<Record<string, unknown>>)
      : [];

    const id = input.id || `conn-${crypto.randomBytes(6).toString('hex')}`;
    const existingSecret = secretItems.find((c) => c.id === id);
    const existingPub = pubItems.find((c) => c.id === id);

    const webhookUrl = input.webhookUrl ?? existingSecret?.webhookUrl;
    if (!webhookUrl) {
      throw new HttpsError(
        'invalid-argument',
        'Webhook URL is required for a new connector.'
      );
    }

    const urlCheck = validateConnectorWebhookUrl(webhookUrl, input.provider);
    if (!urlCheck.ok) {
      throw new HttpsError('invalid-argument', urlCheck.message);
    }

    const signingSecret =
      input.signingSecret !== undefined
        ? input.signingSecret
        : existingSecret?.signingSecret ?? null;

    const secretRecord: StoredConnectorSecret = {
      id,
      name: input.name,
      provider: input.provider,
      enabled: input.enabled,
      webhookUrl,
      signingSecret,
      events: input.events,
      teamFilter: input.teamFilter,
    };

    const publicRecord = {
      id,
      name: input.name,
      provider: input.provider,
      enabled: input.enabled,
      maskedUrl: maskWebhookUrl(webhookUrl),
      events: input.events,
      teamFilter: input.teamFilter,
      hasSigningSecret: Boolean(signingSecret),
      lastStatus: (existingPub?.lastStatus as string) || 'never',
      lastDispatchedAt: (existingPub?.lastDispatchedAt as string | null) ?? null,
      updatedAt: nowIso,
    };

    const nextSecrets = existingSecret
      ? secretItems.map((c) => (c.id === id ? secretRecord : c))
      : [secretRecord, ...secretItems];
    const nextPubs = existingPub
      ? pubItems.map((c) => (c.id === id ? publicRecord : c))
      : [publicRecord, ...pubItems];

    tx.set(secretsRef, { items: nextSecrets, updatedAt: nowIso });
    tx.set(publicRef, { items: nextPubs, updatedAt: nowIso });

    return publicRecord;
  });

  return { connector: savedPublic };
});

export const vrpDeleteConnector = onVrpCall(async (request) => {
  requireSuperAdmin(request);
  const input = parseOrThrow(deleteConnectorSchema, request.data);

  const secretsRef = db.collection('meta').doc('integrations_secrets');
  const publicRef = db.collection('integrations_public').doc('connectors');
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const [secretSnap, pubSnap] = await Promise.all([
      tx.get(secretsRef),
      tx.get(publicRef),
    ]);
    const secretItems = secretSnap.exists
      ? ((secretSnap.data()?.items ?? []) as StoredConnectorSecret[])
      : [];
    const pubItems = pubSnap.exists
      ? ((pubSnap.data()?.items ?? []) as Array<Record<string, unknown>>)
      : [];

    tx.set(secretsRef, {
      items: secretItems.filter((c) => c.id !== input.connectorId),
      updatedAt: nowIso,
    });
    tx.set(publicRef, {
      items: pubItems.filter((c) => c.id !== input.connectorId),
      updatedAt: nowIso,
    });
  });

  return { ok: true };
});

export const vrpTestConnector = onVrpCall(async (request) => {
  const caller = requireSuperAdmin(request);
  const input = parseOrThrow(testConnectorSchema, request.data);

  const secretSnap = await db
    .collection('meta')
    .doc('integrations_secrets')
    .get();
  const items = secretSnap.exists
    ? ((secretSnap.data()?.items ?? []) as StoredConnectorSecret[])
    : [];
  const connector = items.find((c) => c.id === input.connectorId);

  if (!connector) {
    throw new HttpsError('not-found', 'Connector not found.');
  }

  return dispatchToSingleConnector(
    db,
    connector,
    connector.provider === 'google_email' ? 'request.created' : 'request.updated',
    {
      displayId: 'REQ-TEST',
      title: 'VitaraRequestPortal Automated Connector Test',
      team: 'Product Committee',
      status: 'Submitted',
      timing: 'Not estimated',
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      priority: 'Priority 1',
      aiScore: 92,
      aiTier: 'Strong',
      problem: `Automation test triggered by ${caller.displayName}. Your ${connector.provider} integration is live and receiving events.`,
      summary: `Automation test triggered by ${caller.displayName}. Your ${connector.provider} integration is live and receiving events.`,
      actorName: caller.displayName,
      requesterName: caller.displayName,
      impactedUnits: ['Ops', 'Finance'],
      portalUrl: getActivePortalUrl(),
      emailRecipients: caller.email ? [caller.email] : [],
      requesterEmail: null,
    }
  );
});

export const vrpBulkImportRequests = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(bulkImportRequestsSchema, request.data);

  const aiCtx = await loadAiContext();
  const createdIds: string[] = [];
  const publicCreatedIds: string[] = [];

  for (const row of input.rows) {
    const rawAssessment = await scoreRequestWithAi(
      {
        title: row.title,
        problem: row.problem,
        team: row.team,
        priority: row.priority,
        requestedImpactedUnits: [row.team],
        visibility: row.visibility,
      },
      aiCtx.vision,
      aiCtx.roadmap,
      aiCtx.framework,
      {
        model: aiCtx.model,
        backend: aiCtx.backend,
        allowExternalAi: row.visibility !== 'restricted',
      }
    );

    const { aiAssessment, detectedUnits } = applyAiPolicy(rawAssessment, aiCtx);

    const impactedUnitNames = Array.from(
      new Set<TeamName>([row.team, ...detectedUnits])
    ).slice(0, MAX_IMPACTED_UNITS);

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
        ? Number(counterSnap.data()?.nextRequestNumber ?? MIN_REQUEST_SEQ)
        : MIN_REQUEST_SEQ;
      const seq =
        Number.isFinite(currentNext) && currentNext >= MIN_REQUEST_SEQ
          ? currentNext
          : MIN_REQUEST_SEQ;
      const displayId = `REQ-${String(seq).padStart(3, '0')}`;
      tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });

      const nowTs = FieldValue.serverTimestamp();
      tx.set(reqRef, {
        displayId,
        title: row.title,
        problem: row.problem,
        team: row.team,
        requesterUid: caller.uid,
        requesterName: row.requesterName,
        source: input.sourceLabel,
        status: 'Submitted',
        priority: row.priority,
        roadmapLink: null, // AI matches stay suggestions until the product team links one
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: DEFAULT_NEXT_REVIEW_LABEL,
        nextReviewDate: nextWeeklyTriageDate(),
        complianceCheck: aiAssessment.complianceRisk,
        complianceNote: aiAssessment.complianceHint,
        visibility: row.visibility,
        latestUpdate: `Imported from ${input.sourceLabel}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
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
        reason: `Bulk imported from ${input.sourceLabel}`,
        changes: [{ field: 'status', from: '—', to: 'Submitted' }],
        createdAt: nowTs,
      });

      // F1 Confidentiality: never log restricted requests in shared intake_logs
      if (row.visibility !== 'restricted') {
        tx.set(intakeRef, {
          source: 'Portal',
          displayId,
          title: row.title,
          team: row.team,
          requesterName: row.requesterName,
          aiScore: aiAssessment.alignmentScore,
          status: 'accepted',
          createdAt: nowTs,
        });
      }

      return { id: reqRef.id, displayId };
    });

    createdIds.push(created.displayId);
    if (row.visibility !== 'restricted') {
      publicCreatedIds.push(created.displayId);
    }
    await notifyUnitLeads(
      impactedUnitNames,
      created.id,
      created.displayId,
      row.title,
      {
        status: 'Submitted',
        timing: 'Not estimated',
        visibility: row.visibility,
        actorUid: caller.uid,
      }
    );
  }

  // F1 Confidentiality: only log non-restricted requests to shared automation_logs
  if (publicCreatedIds.length > 0) {
    await Promise.all([
      db.collection('automation_logs').doc().set({
        connectorId: 'excel_import',
        connectorName: input.sourceLabel,
        provider: 'excel_import',
        event: 'bulk.import',
        status: 'sent',
        detail: `Imported & AI-scored ${publicCreatedIds.length} team request(s): ${publicCreatedIds.slice(0, 5).join(', ')}`,
        requestDisplayId: publicCreatedIds[0] ?? null,
        createdAt: FieldValue.serverTimestamp(),
      }),
      dispatchAutomationEvent(db, 'request.created', {
        displayId: publicCreatedIds[0],
        title: `${publicCreatedIds.length} imported request(s) (${input.sourceLabel})`,
        team: input.rows.find((r) => r.visibility !== 'restricted')?.team ?? 'Ops',
        status: 'Submitted',
        timing: 'Not estimated',
        summary: `Bulk imported & AI-scored by ${caller.displayName}: ${publicCreatedIds.slice(0, 5).join(', ')}`,
        requesterName: caller.displayName,
        visibility: 'team',
        portalUrl: getActivePortalUrl(),
      }),
    ]);
  }

  return { count: createdIds.length, displayIds: createdIds };
});

export const vrpImportGoogleDoc = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  const input = parseOrThrow(importGoogleDocSchema, request.data);

  const match = input.docUrl.match(googleDocUrlRegex);
  const docId = match?.[1];
  if (!docId) {
    throw new HttpsError('invalid-argument', 'Invalid Google Doc ID.');
  }

  const exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=txt`;
  let rawText = '';

  const restrictedDocError = () =>
    new HttpsError(
      'failed-precondition',
      'Could not export this Google Doc directly (it may be restricted to signed-in Workspace users). Set link access to "Anyone with the link can view", or paste/upload the exported .txt/.md content.'
    );

  try {
    let currentUrl = exportUrl;
    let res: Response | null = null;
    const deadlineMs = Date.now() + 15000;
    for (let hop = 0; hop <= 5; hop++) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 0) {
        throw new HttpsError(
          'unavailable',
          'Timed out fetching Google Doc export. Verify sharing permissions and retry.'
        );
      }
      const check = validateGoogleDocFetchUrl(currentUrl);
      if (!check.ok) {
        if (check.restricted) throw restrictedDocError();
        throw new HttpsError('failed-precondition', check.message);
      }
      res = await fetch(check.url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(remainingMs),
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        void res.body?.cancel().catch(() => {});
        if (!location) {
          throw new HttpsError(
            'failed-precondition',
            'Google Doc export returned an invalid redirect.'
          );
        }
        const nextCheck = validateGoogleDocFetchUrl(location, check.url);
        if (!nextCheck.ok) {
          if (nextCheck.restricted) throw restrictedDocError();
          throw new HttpsError('failed-precondition', nextCheck.message);
        }
        if (hop === 5) {
          throw new HttpsError(
            'failed-precondition',
            'Too many redirects while exporting Google Doc.'
          );
        }
        currentUrl = nextCheck.url;
        continue;
      }
      break;
    }

    if (!res) {
      throw new HttpsError(
        'unavailable',
        'Could not complete Google Doc export request.'
      );
    }

    if (res.url) {
      const finalCheck = validateGoogleDocFetchUrl(res.url);
      if (!finalCheck.ok) {
        if (finalCheck.restricted) throw restrictedDocError();
        throw new HttpsError('failed-precondition', finalCheck.message);
      }
    }

    const body = await res.text();
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

    if (
      !res.ok ||
      contentType.includes('text/html') ||
      /<!doctype html|<html|ServiceLogin|accounts\.google\.com/i.test(body.slice(0, 500))
    ) {
      throw restrictedDocError();
    }
    rawText = body.replace(/^\uFEFF/, '').trim().slice(0, 25000);
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    throw new HttpsError(
      'unavailable',
      'Timed out fetching Google Doc export. Verify sharing permissions and retry.'
    );
  }

  if (rawText.length < 15) {
    throw new HttpsError(
      'invalid-argument',
      'The exported Google Doc appears empty.'
    );
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const maxTitleLen = input.target === 'vision' ? 120 : 160;
  const rawInferredTitle = (
    input.titleOverride?.trim() ||
    lines[0]?.replace(/^#+\s*/, '') ||
    `Google Doc ${docId.slice(0, 8)}`
  ).slice(0, maxTitleLen);
  const inferredTitle =
    rawInferredTitle.length >= 4
      ? rawInferredTitle
      : `${rawInferredTitle} (Google Doc)`.slice(0, maxTitleLen);

  const nowIso = new Date().toISOString();

  if (input.target === 'vision') {
    const existingSnap = await db.collection('vision_config').doc('active').get();
    const existing = existingSnap.exists
      ? (existingSnap.data() as Record<string, unknown>)
      : SEED_VISION_DOC;

    await db
      .collection('vision_config')
      .doc('active')
      .set(
        {
          ...existing,
          documentTitle: inferredTitle,
          documentContent: rawText.slice(0, 20000),
          externalDocUrl: input.docUrl,
          updatedAt: nowIso,
          updatedBy: caller.displayName,
        },
        { merge: true }
      );
  } else if (input.target === 'prd') {
    const code =
      input.prdCode?.trim() ||
      `SPEC-${docId.slice(0, 5).toUpperCase()}`;
    const rawSummary = lines.slice(1, 3).join(' ').trim();
    const safeSummary =
      rawSummary.length >= 10
        ? rawSummary.slice(0, 500)
        : inferredTitle.length >= 10
          ? inferredTitle
          : `${inferredTitle} — imported from Google Docs.`.slice(0, 500);
    await db.collection('product_prds').doc().set({
      code,
      title: inferredTitle,
      ownerTeam: input.ownerTeam,
      status: 'Draft',
      summary: safeSummary,
      content: rawText,
      externalUrl: input.docUrl,
      linkedRequestIds: [],
      updatedAt: nowIso,
      updatedBy: caller.displayName,
    });
  } else {
    const parsedItems = parseRoadmapText(rawText, `Google Doc: ${inferredTitle}`);
    if (parsedItems.length === 0) {
      throw new HttpsError(
        'invalid-argument',
        'No bulleted or CSV roadmap items were found in that Google Doc.'
      );
    }
    const batch = db.batch();
    for (const item of parsedItems.slice(0, 50)) {
      batch.set(db.collection('roadmap_items').doc(), {
        ...item,
        linkedRequestIds: [],
      });
    }
    await batch.commit();
  }

  await db.collection('automation_logs').doc().set({
    connectorId: 'google_docs_import',
    connectorName: inferredTitle,
    provider: 'google_docs_import',
    event: `gdoc.import.${input.target}`,
    status: 'sent',
    detail: `Imported "${inferredTitle}" (${rawText.length} chars) into ${input.target}.`,
    requestDisplayId: null,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    ok: true,
    target: input.target,
    title: inferredTitle,
    chars: rawText.length,
  };
});

function toDateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

async function executeStalenessSweep(actorName: string) {
  const openStatuses = ['Submitted', 'Under review', 'Backlog', 'Planned', 'In progress'];
  const snap = await db
    .collection('requests')
    .where('status', 'in', openStatuses)
    .limit(200)
    .get();

  const todayUtc = new Date().toISOString().slice(0, 10);
  const staleList: Array<{ displayId: string; title: string; team: string }> = [];
  const pendingUnitSet = new Set<string>();
  let publicOpenCount = 0;

  for (const doc of snap.docs) {
    const d = doc.data();
    // C1 Confidentiality: never include restricted requests in external broadcast digests
    if (d.visibility === 'restricted') continue;
    publicOpenCount += 1;

    const timingType = String(d.timingType ?? 'not_estimated');
    const timingEndDate = (d.timingEndDate as string | null) ?? null;
    const nextReview = (d.nextReview as string | null) ?? null;
    const status = String(d.status ?? '');

    const datePassed =
      timingType !== 'not_estimated' &&
      Boolean(timingEndDate) &&
      timingEndDate! < todayUtc;
    const trimmedReview = nextReview?.trim() ?? '';
    const reviewDate = trimmedReview
      ? resolveReviewDate(
          trimmedReview,
          (d.nextReviewDate as string | null) ?? null,
          toDateOrNull(d.latestUpdateAt)
        )
      : null;
    const reviewDatePassed =
      timingType === 'not_estimated' &&
      reviewDate !== null &&
      reviewDate < todayUtc;
    const missingTiming =
      timingType === 'not_estimated' &&
      !trimmedReview &&
      openStatuses.includes(status);

    if (datePassed || reviewDatePassed || missingTiming) {
      staleList.push({
        displayId: String(d.displayId ?? doc.id),
        title: String(d.title ?? ''),
        team: String(d.team ?? 'Ops'),
      });
    }

    const impacted = Array.isArray(d.impactedUnits)
      ? (d.impactedUnits as Array<{ unit?: string; status?: string }>)
      : [];
    for (const u of impacted) {
      if (u.status === 'pending' && u.unit) {
        pendingUnitSet.add(u.unit);
      }
    }
  }

  const summary =
    staleList.length === 0
      ? `All ${publicOpenCount} open team requests have current estimates or next review cycles. Pending Unit checks: ${Array.from(pendingUnitSet).join(', ') || 'None'}.`
      : `${staleList.length} open request(s) need timing updates (${staleList
          .slice(0, 5)
          .map((s) => s.displayId)
          .join(', ')}). Pending Unit Lead checks: ${Array.from(pendingUnitSet).join(', ') || 'None'}.`;

  await dispatchAutomationEvent(db, 'digest.stale_requests', {
    displayId: null,
    title: 'VitaraRequestPortal Weekly Needs-Update & Alignment Summary',
    team: 'Product Committee',
    status: `${publicOpenCount} Open`,
    timing: `${staleList.length} Need Update`,
    summary,
    actorName,
    impactedUnits: Array.from(pendingUnitSet),
    visibility: 'team',
    portalUrl: getActivePortalUrl(),
  });

  await db.collection('automation_logs').doc().set({
    connectorId: 'scheduled_sweep',
    connectorName: 'Weekly Needs-Update & Unit-Lead Check',
    provider: 'scheduled_sweep',
    event: 'digest.stale_requests',
    status: 'sent',
    detail: summary.slice(0, 400),
    requestDisplayId: staleList[0]?.displayId ?? null,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    openCount: publicOpenCount,
    staleCount: staleList.length,
    pendingUnits: Array.from(pendingUnitSet),
    summary,
  };
}

export const vrpRunAutomationSweep = onVrpCall(async (request) => {
  const caller = requireAdmin(request);
  return executeStalenessSweep(caller.displayName);
});

export const vrpScheduledStalenessSweep = onSchedule(
  {
    schedule: 'every monday 09:00',
    timeZone: 'Africa/Accra',
    region: 'us-central1',
  },
  async () => {
    const aiCtx = await loadAiContext();
    if (!aiCtx.autoWeeklyDigest) {
      return;
    }
    await executeStalenessSweep('Scheduled Monday Check');
  }
);

export const vrpGoogleChatWebhook = onVrpRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const provided =
    req.header('x-vitara-chat-secret') ??
    req.header('x-vitara-intake-secret') ??
    '';
  if (!provided) {
    res.status(401).json({ error: 'Missing X-Vitara-Chat-Secret header' });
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
    res.status(403).json({ error: 'Invalid Google Chat webhook secret' });
    return;
  }

  const parsed = googleChatInboundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Google Chat event payload' });
    return;
  }

  const rawText = (
    parsed.data.message?.argumentText ||
    parsed.data.message?.text ||
    parsed.data.text ||
    ''
  ).trim();
  const senderName = (
    parsed.data.message?.sender?.displayName ||
    parsed.data.senderName ||
    'Google Chat User'
  ).slice(0, 80);

  const portalUrl = getActivePortalUrl();
  const statusMatch = rawText.match(
    /^\/?(?:status|statut)\s+([A-Z]+(?:[-\s]?\d+))/i
  );
  if (statusMatch) {
    const queryId = normalizeChatStatusQueryId(statusMatch[1]);
    const snap = await db
      .collection('requests')
      .where('displayId', '==', queryId)
      .limit(1)
      .get();
    if (snap.empty) {
      res.status(200).json({
        text: `No request found with ID *${queryId}* or access is restricted. Check ${portalUrl}`,
      });
      return;
    }
    const d = snap.docs[0].data();
    if (d.visibility === 'restricted') {
      res.status(200).json({
        text: `No request found with ID *${queryId}* or access is restricted. Check ${portalUrl}`,
      });
      return;
    }
    const timing =
      d.timingType === 'not_estimated'
        ? `Not estimated (Next review: ${d.nextReview || 'TBD'})`
        : `${d.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${d.timingLabel}`;
    res.status(200).json({
      text: `*${d.displayId}* — ${d.title}\n• Status: *${d.status}*\n• Timing: ${timing}\n• AI Score: ${d.aiAssessment?.alignmentScore ?? '—'}/100\n• Latest: ${d.latestUpdate}\n• View: ${portalUrl}/?req=${encodeURIComponent(String(d.displayId))}`,
    });
    return;
  }

  const reqMatch = rawText.match(/^\/?(?:request|demande)\s+(.+)$/is);
  if (reqMatch) {
    const parts = reqMatch[1].split('|').map((p) => p.trim());
    const hasExplicitTeam = parts.length >= 3;
    const teamRaw = hasExplicitTeam ? parts[0] : '';
    const title = (hasExplicitTeam ? parts[1] : parts[0] || '').slice(0, 160);
    const problem = (
      hasExplicitTeam ? parts.slice(2).join(' | ') : parts[1] || title
    ).slice(0, 3000);

    if (title.length < 5 || problem.length < 10) {
      res.status(200).json({
        text: 'Format: `/request Ops | Short title | Detailed problem description` or `status REQ-104`',
      });
      return;
    }

    const team: TeamName =
      (hasExplicitTeam ? resolveTeamAlias(teamRaw) : undefined) ??
      inferTeamFromText(`${title}\n${problem}`);

    const aiCtx = await loadAiContext();
    const rawAssessment = await scoreRequestWithAi(
      { title, problem, team, visibility: 'team' },
      aiCtx.vision,
      aiCtx.roadmap,
      aiCtx.framework,
      { model: aiCtx.model, backend: aiCtx.backend }
    );
    const { aiAssessment, detectedUnits } = applyAiPolicy(rawAssessment, aiCtx);
    const impactedUnitNames = Array.from(
      new Set<TeamName>([team, ...detectedUnits])
    ).slice(0, MAX_IMPACTED_UNITS);

    const reqRef = db.collection('requests').doc();
    const counterRef = db.collection('meta').doc('counters');
    const created = await db.runTransaction(async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const currentNext = counterSnap.exists
        ? Number(counterSnap.data()?.nextRequestNumber ?? MIN_REQUEST_SEQ)
        : MIN_REQUEST_SEQ;
      const seq =
        Number.isFinite(currentNext) && currentNext >= MIN_REQUEST_SEQ
          ? currentNext
          : MIN_REQUEST_SEQ;
      const displayId = `REQ-${String(seq).padStart(3, '0')}`;
      tx.set(counterRef, { nextRequestNumber: seq + 1 }, { merge: true });
      const nowTs = FieldValue.serverTimestamp();
      tx.set(reqRef, {
        displayId,
        title,
        problem,
        team,
        requesterUid: 'google-chat-intake',
        requesterName: senderName,
        source: 'Google Chat',
        status: 'Submitted',
        priority: 'Not yet assigned',
        roadmapLink: null, // AI matches stay suggestions until the product team links one
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: DEFAULT_NEXT_REVIEW_LABEL,
        nextReviewDate: nextWeeklyTriageDate(),
        complianceCheck: aiAssessment.complianceRisk,
        complianceNote: aiAssessment.complianceHint,
        visibility: 'team',
        latestUpdate: `Submitted from Google Chat. AI alignment: ${aiAssessment.alignmentScore}/100.`,
        latestUpdateAt: nowTs,
        latestUpdateBy: senderName,
        createdAt: nowTs,
        updatedAt: nowTs,
        aiAssessment,
        impactedUnits: impactedUnitNames.map((unit) => ({
          unit,
          status: 'pending',
          leadName: null,
          leadUid: null,
          note: null,
          updatedAt: null,
        })),
        impactedUnitNames,
        watchers: [],
        linkedPrdIds: [],
        linkedRoadmapId: null,
      });
      tx.set(reqRef.collection('history').doc(), {
        type: 'created',
        actorUid: 'google-chat-intake',
        actorName: senderName,
        actorRole: 'employee',
        reason: 'Submitted via Google Chat command',
        changes: [{ field: 'status', from: '—', to: 'Submitted' }],
        createdAt: nowTs,
      });
      tx.set(db.collection('intake_logs').doc(), {
        source: 'Google Chat',
        displayId,
        title,
        team,
        requesterName: senderName,
        aiScore: aiAssessment.alignmentScore,
        status: 'accepted',
        createdAt: nowTs,
      });
      tx.set(db.collection('automation_logs').doc(), {
        connectorId: 'google_chat_inbound',
        connectorName: 'Google Chat Bot Command',
        provider: 'google_chat_inbound',
        event: 'chat.request_created',
        status: 'sent',
        detail: `Logged ${displayId} from Google Chat (${senderName}).`,
        requestDisplayId: displayId,
        createdAt: nowTs,
      });
      return { id: reqRef.id, displayId };
    });

    const rawChatBody = req.body as
      | { user?: { email?: unknown }; message?: { sender?: { email?: unknown } } }
      | undefined;
    const chatSenderEmail =
      typeof rawChatBody?.message?.sender?.email === 'string'
        ? rawChatBody.message.sender.email
        : typeof rawChatBody?.user?.email === 'string'
          ? rawChatBody.user.email
          : null;
    const chatEmailTargets = await resolveRequestCreatedEmailRecipients(
      impactedUnitNames,
      chatSenderEmail
    );

    await Promise.all([
      notifyUnitLeads(impactedUnitNames, created.id, created.displayId, title),
      dispatchAutomationEvent(db, 'request.created', {
        displayId: created.displayId,
        title,
        team,
        status: 'Submitted',
        timing: 'Not estimated',
        nextReview: DEFAULT_NEXT_REVIEW_LABEL,
        aiScore: aiAssessment.alignmentScore,
        aiTier: aiAssessment.alignmentTier,
        priority: 'Not yet assigned',
        problem,
        summary: `Submitted from Google Chat by ${senderName}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
        requesterName: senderName,
        impactedUnits: impactedUnitNames,
        complianceCheck: aiAssessment.complianceRisk,
        portalUrl,
        emailRecipients: chatEmailTargets.stakeholders,
        requesterEmail: chatEmailTargets.requesterEmail,
      }),
    ]);

    res.status(200).json({
      text: `Logged *${created.displayId}* (${team}) · AI Alignment: *${aiAssessment.alignmentScore}/100* (${aiAssessment.alignmentTier}). Track at ${portalUrl}`,
    });
    return;
  }

  res.status(200).json({
    text: 'VitaraRequestPortal Chat Bot commands:\n• `status REQ-104` — Check status, timing & AI score\n• `/request Ops | Title | Problem description` — Log a new request automatically',
  });
});

export const vrpAnalyzeReportedIssues = onCall(
  { region: 'us-central1', cors: true, timeoutSeconds: 60 },
  withPortalEnv(async (request) => {
    requirePermission(
      request,
      'view_field_issues',
      'Only Admins or users granted Field Issues permission can view reported issues analytics.'
    );
    const input = parseOrThrow(analyzeReportedIssuesSchema, request.data ?? {});
    return runReportedIssuesAnalysis(input);
  })
);
