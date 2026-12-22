import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const functionsRequire = createRequire(
  path.resolve(__dirname, '../functions/package.json')
);

// Ensure GCLOUD_PROJECT is set before loading compiled Cloud Functions
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'treesyt-3bac7';
process.env.FIREBASE_CONFIG =
  process.env.FIREBASE_CONFIG || JSON.stringify({ projectId: 'treesyt-3bac7' });

const functionsModulePath = path.resolve(__dirname, '../functions/lib/index.js');

type CallableFn = {
  run: (request: {
    auth?: {
      uid: string;
      token: Record<string, unknown>;
    };
    data: unknown;
  }) => Promise<Record<string, unknown>>;
};

type HttpFn = (
  req: {
    method: string;
    query?: Record<string, string | string[]>;
    body?: unknown;
    header: (name: string) => string | undefined;
  },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
  }
) => Promise<void> | void;

const fnExports = functionsRequire(functionsModulePath) as {
  vrpCreateRequest: CallableFn;
  vrpUpdateRequest: CallableFn;
  vrpRescoreRequest: CallableFn;
  vrpUpsertPrd: CallableFn;
  vrpBulkImportRequests: CallableFn;
  vrpImportGoogleDoc: CallableFn;
  vrpGoogleFormWebhook: HttpFn;
  vrpGoogleChatWebhook: HttpFn;
};

const { getApps } = functionsRequire('firebase-admin/app') as {
  getApps: () => Array<unknown>;
};
const { getFirestore } = functionsRequire('firebase-admin/firestore') as {
  getFirestore: (app: unknown, databaseId?: string) => {
    collection: (name: string) => {
      doc: (id?: string) => {
        id: string;
        get: () => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
        set: (data: Record<string, unknown>) => Promise<void>;
        delete: () => Promise<void>;
      };
      where: (field: string, op: string, val: unknown) => {
        get: () => Promise<{
          empty: boolean;
          size: number;
          docs: Array<{ id: string; data: () => Record<string, unknown> }>;
        }>;
      };
      get: () => Promise<{
        docs: Array<{ id: string; ref: { delete: () => Promise<void> }; data: () => Record<string, unknown> }>;
      }>;
    };
  };
};
const { getAuth } = functionsRequire('firebase-admin/auth') as {
  getAuth: (app: unknown) => {
    createUser: (props: {
      email: string;
      emailVerified: boolean;
      disabled?: boolean;
      displayName?: string;
    }) => Promise<{ uid: string; email?: string }>;
    setCustomUserClaims: (uid: string, claims: Record<string, unknown>) => Promise<void>;
    listUsers: () => Promise<{ users: Array<{ uid: string }> }>;
    deleteUsers: (uids: string[]) => Promise<void>;
  };
};

const adminApp = getApps()[0];
const db = getFirestore(adminApp, 'request-tracker');
const adminAuth = getAuth(adminApp);

const TEST_WEBHOOK_SECRET = 'vitara-emulator-secret-key-2026';
const TEST_WEBHOOK_HASH = crypto
  .createHash('sha256')
  .update(TEST_WEBHOOK_SECRET)
  .digest('hex');

const ADMIN_AUTH = {
  uid: 'admin-test-uid',
  token: {
    email: 'product.lead@vitara.ag',
    email_verified: true,
    name: 'Product Lead',
    rtRole: 'admin',
  },
};

const EMP_AUTH = {
  uid: 'emp-owner-uid',
  token: {
    email: 'ama.boateng@vitara.ag',
    email_verified: true,
    name: 'Ama Boateng',
    rtRole: 'employee',
  },
};

async function invokeHttp(
  fn: HttpFn,
  opts: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
    query?: Record<string, string>;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    lowerHeaders[k.toLowerCase()] = v;
  }
  let capturedStatus = 200;
  let capturedBody: Record<string, unknown> = {};
  const res = {
    status(code: number) {
      capturedStatus = code;
      return {
        json(payload: unknown) {
          capturedBody = (payload ?? {}) as Record<string, unknown>;
        },
      };
    },
  };
  await fn(
    {
      method: opts.method ?? 'POST',
      query: opts.query ?? {},
      body: opts.body,
      header: (name: string) => lowerHeaders[name.toLowerCase()],
    },
    res
  );
  return { status: capturedStatus, body: capturedBody };
}

async function clearEmulatorDb() {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const clearUrl = `http://${emulatorHost}/emulator/v1/projects/treesyt-3bac7/databases/request-tracker/documents`;
  await fetch(clearUrl, { method: 'DELETE' });
}

async function clearEmulatorAuth() {
  const list = await adminAuth.listUsers();
  if (list.users.length > 0) {
    await adminAuth.deleteUsers(list.users.map((u) => u.uid));
  }
}

describe('Cloud Functions End-to-End Integration (Live Firestore + Auth Emulators)', () => {
  const originalFetch = globalThis.fetch;

  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeTruthy();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearEmulatorDb();
    await clearEmulatorAuth();
    await db.collection('meta').doc('intake_config').set({
      webhookSecretHash: TEST_WEBHOOK_HASH,
      hasSecret: true,
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await clearEmulatorDb();
    await clearEmulatorAuth();
  });

  it('never calls external Gemini/Vertex AI on restricted requests in vrpCreateRequest, vrpRescoreRequest, and vrpBulkImportRequests', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'fake-key-must-never-leave-for-restricted';
    const externalAiCalls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (
        url.includes('generativelanguage.googleapis.com') ||
        url.includes('aiplatform.googleapis.com') ||
        url.includes('metadata.google.internal')
      ) {
        externalAiCalls.push(url);
        return new Response(JSON.stringify({ error: 'blocked-in-test' }), {
          status: 500,
        });
      }
      return originalFetch(input, init);
    });

    try {
      // 1. vrpCreateRequest (restricted)
      const created = (await fnExports.vrpCreateRequest.run({
        auth: EMP_AUTH,
        data: {
          title: 'Confidential Finance Write-Off Cap',
          problem:
            'Restricted dual-approval policy change for Finance write-off authority limits.',
          team: 'Finance',
          priority: 'Requester scored P1',
          visibility: 'restricted',
          impactedUnits: ['Finance'],
        },
      })) as { id: string; displayId: string; aiAssessment: { engine: string } };

      expect(externalAiCalls).toEqual([]);
      expect(created.aiAssessment.engine).toBe('Vitara Alignment Engine');

      // Verify restricted request is NOT logged into shared intake_logs
      const intakeLogs = await db
        .collection('intake_logs')
        .where('displayId', '==', created.displayId)
        .get();
      expect(intakeLogs.empty).toBe(true);

      // 2. vrpRescoreRequest (restricted)
      const rescored = (await fnExports.vrpRescoreRequest.run({
        auth: ADMIN_AUTH,
        data: { requestId: created.id },
      })) as { aiAssessment: { engine: string } };

      expect(externalAiCalls).toEqual([]);
      expect(rescored.aiAssessment.engine).toBe('Vitara Alignment Engine');

      // 3. vrpBulkImportRequests (restricted row)
      const bulkRes = (await fnExports.vrpBulkImportRequests.run({
        auth: ADMIN_AUTH,
        data: {
          sourceLabel: 'Confidential Import.xlsx',
          rows: [
            {
              title: 'Restricted Audit Boundary Review',
              problem:
                'Confidential audit boundary escalation for Finance & Logistics leadership.',
              team: 'Logistique',
              requesterName: 'Finance Controller',
              priority: 'P1',
              visibility: 'restricted',
            },
          ],
        },
      })) as { count: number; displayIds: string[] };

      expect(bulkRes.count).toBe(1);
      expect(externalAiCalls).toEqual([]);
      const bulkIntakeLogs = await db
        .collection('intake_logs')
        .where('displayId', '==', bulkRes.displayIds[0])
        .get();
      expect(bulkIntakeLogs.empty).toBe(true);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('rejects linking restricted requests in vrpUpsertPrd and atomically unlinks PRDs, roadmap items, linkedPrdIds, and unauthorized watchers in vrpUpdateRequest', async () => {
    const restrictedReq = (await fnExports.vrpCreateRequest.run({
      auth: EMP_AUTH,
      data: {
        title: 'Restricted Executive Compensation Audit',
        problem:
          'Confidential audit requirement restricted to Finance and Product Admins.',
        team: 'Finance',
        visibility: 'restricted',
        impactedUnits: ['Finance'],
      },
    })) as { id: string };

    // Attempting to link a restricted request in vrpUpsertPrd MUST fail with failed-precondition
    await expect(
      fnExports.vrpUpsertPrd.run({
        auth: ADMIN_AUTH,
        data: {
          code: 'SPEC-901',
          title: 'Shared Spec Trying To Link Restricted Request',
          ownerTeam: 'Finance',
          status: 'Draft',
          summary: 'Must fail because linkedRequestIds contains a restricted request.',
          content: '# Shared Spec\nShould not be saved with restricted request links.',
          externalUrl: null,
          linkedRequestIds: [restrictedReq.id],
        },
      })
    ).rejects.toMatchObject({ code: 'failed-precondition' });

    // Create a team-visible request, link it to a PRD & Roadmap item, then verify symmetric
    // unlinking + confidentiality cleanup (including intake_logs & automation_logs)
    const teamReq = (await fnExports.vrpCreateRequest.run({
      auth: EMP_AUTH,
      data: {
        title: 'Warehouse Inventory Reconciliation Automation',
        problem: 'Manual warehouse tally reconciliation across two sheets takes hours.',
        team: 'Ops',
        visibility: 'team',
        impactedUnits: ['Ops'],
      },
    })) as { id: string; displayId: string };

    // Confirm team creation wrote an intake_log, and seed an automation_log for this displayId
    const preIntake = await db
      .collection('intake_logs')
      .where('displayId', '==', teamReq.displayId)
      .get();
    expect(preIntake.empty).toBe(false);
    await db.collection('automation_logs').doc('alog-team-req').set({
      connectorId: 'conn-1',
      connectorName: 'Google Chat',
      provider: 'google_chat',
      event: 'request.created',
      status: 'sent',
      detail: 'Sent',
      requestDisplayId: teamReq.displayId,
    });

    // Add an unauthorized employee watcher + user profile
    await db.collection('user_profiles').doc('unrelated-emp-uid').set({
      uid: 'unrelated-emp-uid',
      displayName: 'Unrelated Emp',
      role: 'employee',
      unit: 'Logistics',
    });
    const reqDocBefore = (await db.collection('requests').doc(teamReq.id).get()).data()!;
    await db.collection('requests').doc(teamReq.id).set({
      ...reqDocBefore,
      watchers: ['emp-owner-uid', 'unrelated-emp-uid'],
    });

    const prdCreated = (await fnExports.vrpUpsertPrd.run({
      auth: ADMIN_AUTH,
      data: {
        id: 'prd-shared-1',
        code: 'SPEC-200',
        title: 'Shared Warehouse Spec',
        ownerTeam: 'Ops',
        status: 'Draft',
        summary: 'Shared spec linked to a team request before confidentiality flip.',
        content: '# Shared Warehouse Spec\nInitial team-visible specification.',
        externalUrl: null,
        linkedRequestIds: [teamReq.id],
      },
    })) as { id: string };
    expect(prdCreated.id).toBe('prd-shared-1');
    // vrpUpsertPrd must symmetrically add prd-shared-1 to the request's linkedPrdIds
    expect(
      ((await db.collection('requests').doc(teamReq.id).get()).data()!)
        .linkedPrdIds
    ).toContain('prd-shared-1');

    // Editing the PRD to remove teamReq.id must symmetrically remove prd-shared-1 from teamReq.linkedPrdIds
    await fnExports.vrpUpsertPrd.run({
      auth: ADMIN_AUTH,
      data: {
        id: 'prd-shared-1',
        code: 'SPEC-200',
        title: 'Shared Warehouse Spec',
        ownerTeam: 'Ops',
        status: 'Draft',
        summary: 'Unlinking teamReq via Product Hub spec editor.',
        content: '# Shared Warehouse Spec\nUnlinked request.',
        externalUrl: null,
        linkedRequestIds: [],
      },
    });
    expect(
      ((await db.collection('requests').doc(teamReq.id).get()).data()!)
        .linkedPrdIds
    ).toEqual([]);

    await db.collection('roadmap_items').doc('rm-shared-1').set({
      code: 'RM-200',
      title: 'Shared Roadmap Lane',
      quarter: 'Q1 2027',
      linkedRequestIds: [],
    });

    // Link both PRD & Roadmap via vrpUpdateRequest (team visibility), then unlink them via vrpUpdateRequest
    await fnExports.vrpUpdateRequest.run({
      auth: ADMIN_AUTH,
      data: {
        requestId: teamReq.id,
        status: 'Under review',
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: 'Next weekly triage',
        priority: 'Priority 1',
        roadmapLink: 'RM-200 · Shared Roadmap Lane',
        complianceCheck: false,
        complianceNote: null,
        visibility: 'team',
        impactedUnits: ['Ops'],
        linkedPrdIds: ['prd-shared-1'],
        linkedRoadmapId: 'rm-shared-1',
        reason: 'Linked to shared spec and roadmap lane.',
      },
    });
    expect(
      ((await db.collection('product_prds').doc('prd-shared-1').get()).data()!)
        .linkedRequestIds
    ).toContain(teamReq.id);
    expect(
      ((await db.collection('roadmap_items').doc('rm-shared-1').get()).data()!)
        .linkedRequestIds
    ).toContain(teamReq.id);

    // Unlink PRD & Roadmap while staying team-visible -> back-references MUST be removed
    await fnExports.vrpUpdateRequest.run({
      auth: ADMIN_AUTH,
      data: {
        requestId: teamReq.id,
        status: 'Under review',
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: 'Next weekly triage',
        priority: 'Priority 1',
        roadmapLink: null,
        complianceCheck: false,
        complianceNote: null,
        visibility: 'team',
        impactedUnits: ['Ops'],
        linkedPrdIds: [],
        linkedRoadmapId: null,
        reason: 'Unlinked from shared spec and roadmap lane.',
      },
    });
    expect(
      ((await db.collection('product_prds').doc('prd-shared-1').get()).data()!)
        .linkedRequestIds
    ).toEqual([]);
    expect(
      ((await db.collection('roadmap_items').doc('rm-shared-1').get()).data()!)
        .linkedRequestIds
    ).toEqual([]);

    // Re-link and then flip request to restricted (even passing linkedPrdIds & linkedRoadmapId!)
    await db.collection('product_prds').doc('prd-shared-1').set({
      code: 'SPEC-200',
      title: 'Shared Warehouse Spec',
      linkedRequestIds: [teamReq.id],
    });
    await db.collection('roadmap_items').doc('rm-shared-1').set({
      code: 'RM-200',
      title: 'Shared Roadmap Lane',
      quarter: 'Q1 2027',
      linkedRequestIds: [teamReq.id],
    });

    await fnExports.vrpUpdateRequest.run({
      auth: ADMIN_AUTH,
      data: {
        requestId: teamReq.id,
        status: 'Under review',
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: 'Next weekly triage',
        priority: 'Priority 1',
        roadmapLink: null,
        complianceCheck: false,
        complianceNote: null,
        visibility: 'restricted',
        impactedUnits: ['Ops'],
        linkedPrdIds: ['prd-shared-1'],
        linkedRoadmapId: 'rm-shared-1',
        reason: 'Escalated to confidential restricted review.',
      },
    });

    const updatedReq = (await db.collection('requests').doc(teamReq.id).get()).data()!;
    const updatedPrd = (await db.collection('product_prds').doc('prd-shared-1').get()).data()!;
    const updatedRm = (await db.collection('roadmap_items').doc('rm-shared-1').get()).data()!;
    const postIntake = await db
      .collection('intake_logs')
      .where('displayId', '==', teamReq.displayId)
      .get();
    const postAuto = await db
      .collection('automation_logs')
      .where('requestDisplayId', '==', teamReq.displayId)
      .get();

    expect(updatedReq.visibility).toBe('restricted');
    expect(updatedReq.linkedPrdIds).toEqual([]);
    expect(updatedReq.linkedRoadmapId).toBeNull();
    expect(updatedReq.watchers).toEqual(['emp-owner-uid']);
    expect(updatedPrd.linkedRequestIds).toEqual([]);
    expect(updatedRm.linkedRequestIds).toEqual([]);
    expect(postIntake.empty).toBe(true);
    expect(postAuto.empty).toBe(true);
  });

  it('prevents concurrent duplicate creation in vrpGoogleFormWebhook, enforces Auth binding rules, and supports French teams & empty formResponseId', async () => {
    // Create 4 real users in Auth Emulator
    const verifiedUser = await adminAuth.createUser({
      email: 'verified.lead@vitara.ag',
      emailVerified: true,
      disabled: false,
      displayName: 'Verified Lead',
    });
    await db.collection('user_profiles').doc(verifiedUser.uid).set({
      uid: verifiedUser.uid,
      displayName: 'Verified Lead',
      role: 'unit_lead',
      unit: 'Finance',
    });

    await adminAuth.createUser({
      email: 'disabled.user@vitara.ag',
      emailVerified: true,
      disabled: true,
      displayName: 'Disabled User',
    });
    await adminAuth.createUser({
      email: 'unverified.user@vitara.ag',
      emailVerified: false,
      disabled: false,
      displayName: 'Unverified User',
    });
    await adminAuth.createUser({
      email: 'outsider@gmail.com',
      emailVerified: true,
      disabled: false,
      displayName: 'External User',
    });

    // 1. TRUE CONCURRENCY TEST: 3 simultaneous POSTs with identical formResponseId
    const racePayload = {
      formResponseId: 'gforms-concurrent-resp-001',
      title: 'Concurrent bag weight alert submission',
      problem: 'Two identical webhook retries arriving simultaneously from Apps Script.',
      team: 'Développement commercial',
      impactedUnits: ['Logistique', 'Ingénierie'],
      requesterName: 'Verified Lead',
      requesterEmail: 'verified.lead@vitara.ag',
      priority: 'Urgent',
    };

    const raceResults = await Promise.all([
      invokeHttp(fnExports.vrpGoogleFormWebhook, {
        headers: { 'x-vitara-intake-secret': TEST_WEBHOOK_SECRET },
        body: racePayload,
      }),
      invokeHttp(fnExports.vrpGoogleFormWebhook, {
        headers: { 'x-vitara-intake-secret': TEST_WEBHOOK_SECRET },
        body: racePayload,
      }),
      invokeHttp(fnExports.vrpGoogleFormWebhook, {
        headers: { 'x-vitara-intake-secret': TEST_WEBHOOK_SECRET },
        body: racePayload,
      }),
    ]);

    const createdResponses = raceResults.filter((r) => r.status === 201);
    const duplicateResponses = raceResults.filter(
      (r) => r.status === 200 && r.body.duplicate === true
    );
    expect(createdResponses).toHaveLength(1);
    expect(duplicateResponses).toHaveLength(2);

    // Exactly ONE request document must exist in Firestore for this formResponseId!
    const storedDocs = await db
      .collection('requests')
      .where('sourceResponseId', '==', 'gforms-concurrent-resp-001')
      .get();
    expect(storedDocs.size).toBe(1);
    const stored = storedDocs.docs[0].data();
    expect(stored.requesterUid).toBe(verifiedUser.uid);
    expect(stored.watchers).toEqual([verifiedUser.uid]);
    expect(stored.team).toBe('BD');
    expect(stored.impactedUnitNames).toContain('Logistics');
    expect(stored.impactedUnitNames).toContain('Engineering');

    // Duplicate responses reference the exact same created document
    for (const dup of duplicateResponses) {
      expect(dup.body.id).toBe(createdResponses[0].body.id);
      expect(dup.body.displayId).toBe(createdResponses[0].body.displayId);
    }

    // 2. Auth binding MUST reject disabled, unverified, and external uninvited emails
    for (const email of [
      'disabled.user@vitara.ag',
      'unverified.user@vitara.ag',
      'outsider@gmail.com',
    ]) {
      const res = await invokeHttp(fnExports.vrpGoogleFormWebhook, {
        headers: { 'x-vitara-intake-secret': TEST_WEBHOOK_SECRET },
        body: {
          formResponseId: '', // Also verifies empty string formResponseId is accepted (treated as omitted)
          title: `Form submission from ${email}`,
          problem: 'Testing that disabled/unverified/external accounts do not bind UID or watchers.',
          requesterEmail: email,
        },
      });
      expect(res.status).toBe(201);
      const docSnap = await db.collection('requests').doc(String(res.body.id)).get();
      const data = docSnap.data()!;
      expect(data.requesterUid).toBe('google-form-intake');
      expect(data.watchers).toEqual([]);
    }
  }, 15000);

  it('normalizes hyphenless/spaced IDs, French commands, French teams, and hides restricted requests in vrpGoogleChatWebhook', async () => {
    await db.collection('requests').doc('req-team-104').set({
      displayId: 'REQ-104',
      title: 'Improve inventory reconciliation',
      team: 'Ops',
      status: 'Backlog',
      timingType: 'not_estimated',
      nextReview: 'January planning cycle',
      latestUpdate: 'Retained for Q1 prioritization.',
      visibility: 'team',
      aiAssessment: { alignmentScore: 84 },
    });
    await db.collection('requests').doc('req-res-106').set({
      displayId: 'REQ-106',
      title: 'SECRET_WRITE_OFF_POLICY',
      team: 'Finance',
      status: 'Under review',
      timingType: 'not_estimated',
      visibility: 'restricted',
    });

    // Hyphenless, space-separated, and French status lookups all resolve REQ-104
    for (const cmd of ['status REQ104', 'status REQ 104', 'statut req-104']) {
      const res = await invokeHttp(fnExports.vrpGoogleChatWebhook, {
        headers: { 'x-vitara-chat-secret': TEST_WEBHOOK_SECRET },
        body: { text: cmd, senderName: 'Kofi Mensah' },
      });
      expect(res.status).toBe(200);
      expect(String(res.body.text)).toContain('*REQ-104*');
      expect(String(res.body.text)).toContain('Improve inventory reconciliation');
    }

    // Restricted request lookup must NOT leak title or status
    const resRestricted = await invokeHttp(fnExports.vrpGoogleChatWebhook, {
      headers: { 'x-vitara-chat-secret': TEST_WEBHOOK_SECRET },
      body: { text: 'status REQ106', senderName: 'Kofi Mensah' },
    });
    expect(resRestricted.status).toBe(200);
    expect(String(resRestricted.body.text)).toContain('No request found');
    expect(String(resRestricted.body.text)).not.toContain('SECRET_WRITE_OFF_POLICY');

    // French /request and /demande commands normalize French team names
    const frChat1 = await invokeHttp(fnExports.vrpGoogleChatWebhook, {
      headers: { 'x-vitara-chat-secret': TEST_WEBHOOK_SECRET },
      body: {
        text: '/request Logistique | Alerte poids sacs | Écart de poids constaté entre dépôts régionaux.',
        senderName: 'Aminata Diallo',
      },
    });
    expect(frChat1.status).toBe(200);
    expect(String(frChat1.body.text)).toContain('(Logistics)');

    const frChat2 = await invokeHttp(fnExports.vrpGoogleChatWebhook, {
      headers: { 'x-vitara-chat-secret': TEST_WEBHOOK_SECRET },
      body: {
        text: '/demande Comité Produit | Suivi trimestriel | Centraliser les décisions trimestrielles du comité produit.',
        senderName: 'Aminata Diallo',
      },
    });
    expect(frChat2.status).toBe(200);
    expect(String(frChat2.body.text)).toContain('(Product Committee)');
  });

  it('enforces Google-only redirects, blocks non-443/evil redirects, and clamps Vision titleOverride to 120 chars in vrpImportGoogleDoc', async () => {
    const fetchedUrls: string[] = [];

    // 1. Valid 2-hop redirect to googleusercontent.com + 150-char titleOverride clamped to 120 for vision
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://docs.google.com/')) {
        fetchedUrls.push(url);
        return new Response(null, {
          status: 302,
          headers: {
            location:
              'https://doc-0k-4c-docs.googleusercontent.com/docs/securesc/export-txt',
          },
        });
      }
      if (url.startsWith('https://doc-0k-4c-docs.googleusercontent.com/')) {
        fetchedUrls.push(url);
        return new Response(
          '# Vitara Vision 2027\nSingle source of truth for inventory and payouts across TreeSyt.',
          {
            status: 200,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          }
        );
      }
      return originalFetch(input, init);
    });

    const longOverride = 'V'.repeat(150);
    const importOk = (await fnExports.vrpImportGoogleDoc.run({
      auth: ADMIN_AUTH,
      data: {
        docUrl: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQr/edit',
        target: 'vision',
        ownerTeam: 'Product Committee',
        titleOverride: longOverride,
      },
    })) as { ok: boolean; title: string };

    expect(importOk.ok).toBe(true);
    expect(importOk.title.length).toBe(120);
    const visionDoc = (await db.collection('vision_config').doc('active').get()).data()!;
    expect(String(visionDoc.documentTitle).length).toBe(120);
    expect(fetchedUrls).toHaveLength(2);

    // 2. Malicious off-Google redirect MUST be blocked before fetching attacker URL
    let evilFetched = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://docs.google.com/')) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example.com/steal' },
        });
      }
      if (url.includes('evil.example.com')) {
        evilFetched = true;
      }
      return originalFetch(input, init);
    });

    await expect(
      fnExports.vrpImportGoogleDoc.run({
        auth: ADMIN_AUTH,
        data: {
          docUrl: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQr/edit',
          target: 'prd',
          ownerTeam: 'Ops',
        },
      })
    ).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(evilFetched).toBe(false);

    // 3. Non-443 port redirect MUST be blocked
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://docs.google.com/')) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://docs.google.com:8443/internal' },
        });
      }
      return originalFetch(input, init);
    });

    await expect(
      fnExports.vrpImportGoogleDoc.run({
        auth: ADMIN_AUTH,
        data: {
          docUrl: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQr/edit',
          target: 'prd',
          ownerTeam: 'Ops',
        },
      })
    ).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('stores optional image attachment in requests/{id}/attachments/primary with metadata on request doc and rejects spoofed magic bytes', async () => {
    const validPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
    const validPngBytes = Buffer.from(validPngB64, 'base64').length;

    const created = (await fnExports.vrpCreateRequest.run({
      auth: EMP_AUTH,
      data: {
        title: 'Scanner error screenshot on batch receipt',
        problem: 'Attached screenshot shows the offline queue dialog failing after 25 scans.',
        team: 'Logistics',
        priority: 'Requester scored P1',
        visibility: 'restricted',
        impactedUnits: ['Logistics'],
        attachmentImage: {
          fileName: 'scanner-error.png',
          mimeType: 'image/png',
          sizeBytes: 12345, // Deliberately wrong client value; server must recompute exact size
          dataUrl: `data:image/png;base64,${validPngB64}`,
        },
      },
    })) as { id: string; displayId: string };

    const reqDoc = (await db.collection('requests').doc(created.id).get()).data()!;
    const reqAttach = reqDoc.attachment as Record<string, unknown>;
    expect(reqAttach).toEqual({
      fileName: 'scanner-error.png',
      mimeType: 'image/png',
      sizeBytes: validPngBytes,
    });
    // Ensure raw base64 dataUrl is NOT bloated onto the main request document
    expect(reqAttach.dataUrl).toBeUndefined();

    const attachDoc = (
      await db
        .collection(`requests/${created.id}/attachments`)
        .doc('primary')
        .get()
    ).data()!;
    expect(attachDoc.fileName).toBe('scanner-error.png');
    expect(attachDoc.mimeType).toBe('image/png');
    expect(attachDoc.sizeBytes).toBe(validPngBytes);
    expect(attachDoc.dataUrl).toBe(`data:image/png;base64,${validPngB64}`);

    // Spoofed SVG/HTML bytes disguised as image/png MUST be rejected
    const fakePngB64 = Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64');
    await expect(
      fnExports.vrpCreateRequest.run({
        auth: EMP_AUTH,
        data: {
          title: 'Spoofed PNG attachment attempt',
          problem: 'Testing that server rejects non-PNG magic bytes declared as image/png.',
          team: 'Ops',
          priority: 'Not yet assigned',
          visibility: 'team',
          impactedUnits: [],
          attachmentImage: {
            fileName: 'evil.png',
            mimeType: 'image/png',
            sizeBytes: 36,
            dataUrl: `data:image/png;base64,${fakePngB64}`,
          },
        },
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('emails Product Admins, Super Admins, impacted Unit Leads, and Requester on request creation via google_email relay while keeping restricted requests confidential', async () => {
    // Provision real Auth users + profiles: 1 Product Admin, 1 impacted Logistics Lead, 1 non-impacted Finance Lead
    const prodAdmin = await adminAuth.createUser({
      email: 'prod.admin@vitara.ag',
      emailVerified: true,
      displayName: 'Product Admin',
    });
    const logiLead = await adminAuth.createUser({
      email: 'logi.lead@vitara.ag',
      emailVerified: true,
      displayName: 'Logistics Lead',
    });
    const finLead = await adminAuth.createUser({
      email: 'fin.lead@vitara.ag',
      emailVerified: true,
      displayName: 'Finance Lead',
    });

    await db.collection('user_profiles').doc(prodAdmin.uid).set({
      uid: prodAdmin.uid,
      displayName: 'Product Admin',
      role: 'admin',
      unit: 'Product Committee',
    });
    await db.collection('user_profiles').doc(logiLead.uid).set({
      uid: logiLead.uid,
      displayName: 'Logistics Lead',
      role: 'unit_lead',
      unit: 'Logistics',
    });
    await db.collection('user_profiles').doc(finLead.uid).set({
      uid: finLead.uid,
      displayName: 'Finance Lead',
      role: 'unit_lead',
      unit: 'Finance',
    });

    // Configure both an Email Relay connector and a Slack connector
    await db.collection('meta').doc('integrations_secrets').set({
      items: [
        {
          id: 'conn-email-1',
          name: 'Vitara Email Notifications',
          provider: 'google_email',
          enabled: true,
          webhookUrl: 'https://script.google.com/macros/s/AKfycbTestEmailRelay/exec',
          signingSecret: 'email-relay-secret-2026',
          events: ['request.created'],
          teamFilter: 'ALL',
        },
        {
          id: 'conn-slack-1',
          name: 'Shared Slack Channel',
          provider: 'slack',
          enabled: true,
          webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXXXX',
          signingSecret: null,
          events: ['request.created'],
          teamFilter: 'ALL',
        },
      ],
    });

    const dispatched: Array<{ url: string; body: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (
        url.startsWith('https://script.google.com/') ||
        url.startsWith('https://hooks.slack.com/')
      ) {
        const parsedBody =
          typeof init?.body === 'string'
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : {};
        dispatched.push({ url, body: parsedBody });
        return new Response(JSON.stringify({ ok: true, sentCount: 2 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    });

    // 1. Team request -> emails stakeholders + requester receipt AND dispatches Slack
    await fnExports.vrpCreateRequest.run({
      auth: EMP_AUTH,
      data: {
        title: 'Warehouse barcode printer jam alert',
        problem: 'Printers stop mid-shift during bag tagging at the Tamale warehouse.',
        team: 'Logistics',
        priority: 'Requester scored P1',
        visibility: 'team',
        impactedUnits: ['Logistics'],
      },
    });

    const teamEmailCall = dispatched.find((d) =>
      d.url.startsWith('https://script.google.com/')
    );
    const teamSlackCall = dispatched.find((d) =>
      d.url.startsWith('https://hooks.slack.com/')
    );
    expect(teamEmailCall).toBeDefined();
    expect(teamSlackCall).toBeDefined();
    expect(teamEmailCall!.body.sharedSecret).toBe('email-relay-secret-2026');

    const teamMsgs = teamEmailCall!.body.messages as Array<{
      kind: string;
      to: string[];
      subject: string;
      textBody: string;
    }>;
    const stakeholderMsg = teamMsgs.find((m) => m.kind === 'stakeholders')!;
    const receiptMsg = teamMsgs.find((m) => m.kind === 'requester_receipt')!;

    expect(stakeholderMsg.to).toContain('prod.admin@vitara.ag');
    expect(stakeholderMsg.to).toContain('logi.lead@vitara.ag');
    expect(stakeholderMsg.to).toContain('benjamin@vitara.ag');
    // Non-impacted Finance Lead and Requester herself must NOT be in stakeholders
    expect(stakeholderMsg.to).not.toContain('fin.lead@vitara.ag');
    expect(stakeholderMsg.to).not.toContain('ama.boateng@vitara.ag');
    expect(stakeholderMsg.textBody).toContain('Printers stop mid-shift');

    // Requester gets her confirmation receipt
    expect(receiptMsg.to).toEqual(['ama.boateng@vitara.ag']);
    expect(receiptMsg.subject).toContain('Request Received');

    // 2. Restricted request -> emails ONLY authorized recipients (omitting problem body), NEVER calls Slack, and writes sanitized automation_logs
    dispatched.length = 0;
    const restrictedRes = (await fnExports.vrpCreateRequest.run({
      auth: EMP_AUTH,
      data: {
        title: 'Confidential warehouse audit adjustment',
        problem: 'Sensitive internal audit discrepancy requiring Logistics review.',
        team: 'Logistics',
        priority: 'Requester scored P1',
        visibility: 'restricted',
        impactedUnits: ['Logistics'],
      },
    })) as { displayId: string };

    expect(
      dispatched.find((d) => d.url.startsWith('https://hooks.slack.com/'))
    ).toBeUndefined();
    const restrictedEmailCall = dispatched.find((d) =>
      d.url.startsWith('https://script.google.com/')
    );
    expect(restrictedEmailCall).toBeDefined();
    const restrictedMsgs = restrictedEmailCall!.body.messages as Array<{
      kind: string;
      to: string[];
      subject: string;
      textBody: string;
    }>;
    const restrictedStakeholder = restrictedMsgs.find(
      (m) => m.kind === 'stakeholders'
    )!;
    expect(restrictedStakeholder.subject).toContain('[Restricted]');
    expect(restrictedStakeholder.textBody).not.toContain(
      'Sensitive internal audit discrepancy'
    );
    expect(restrictedStakeholder.textBody).toContain('restricted request');

    // Verify automation_logs never recorded the restricted displayId
    const leakedLogs = await db
      .collection('automation_logs')
      .where('requestDisplayId', '==', restrictedRes.displayId)
      .get();
    expect(leakedLogs.empty).toBe(true);
  }, 15000);
});
