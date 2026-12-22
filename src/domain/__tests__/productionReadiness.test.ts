import { describe, expect, it, vi } from 'vitest';
import {
  buildProviderRequestBody,
  dispatchAutomationEvent,
  dispatchToSingleConnector,
  validateConnectorResolvedIps,
  validateGoogleSheetsRedirectLocation,
} from '../../../functions/src/automations';
import {
  computeDeterministicAlignment as computeBackendAlignment,
  inferTeamFromText,
} from '../../../functions/src/aiEngine';
import {
  hasExplicitPortalClaim,
  isWatcherAuthorizedForRestricted,
  shouldBootstrapPromoteSuperAdmin,
} from '../../../functions/src/rbacHelpers';
import {
  googleFormWebhookSchema as backendGoogleFormSchema,
  updateRequestSchema as backendUpdateRequestSchema,
  upsertConnectorSchema as backendUpsertConnectorSchema,
  validateConnectorWebhookUrl as backendValidateConnectorWebhookUrl,
} from '../../../functions/src/schemas';
import { generateExecutiveDigestWithFirebaseAi } from '@/lib/firebaseAi';
import { formatValidationError } from '../validation';
import { computeDeterministicAlignment } from '../aiScoring';
import {
  matchExcelHeaderColumn,
  normalizeTeam,
  parseCsvRows,
} from '../excelUtils';
import { composeTreesytFormRequest } from '../googleForm';
import {
  formatHistoryFieldLabel,
  formatPortalDate,
  translateAutomationEvent,
} from '../i18n';
import { buildIssuesAnalysis, formatPlainServiceArea } from '../issuesAnalysis';
import { localizeToastMessage } from '@/hooks/usePortalState';
import {
  SEED_AI_SETTINGS,
  SEED_CONNECTORS,
  SEED_FRAMEWORK,
  SEED_NOTIFICATIONS,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_ROLE_INVITES,
  SEED_USERS,
  SEED_VISION,
  STAGING_DUMMY_ACCOUNTS,
  BOOTSTRAP_SUPER_ADMIN_EMAILS,
  PRIMARY_SUPER_ADMIN_EMAIL,
} from '../seedData';
import { computeNeedsUpdate } from '../staleness';
import {
  REQUEST_STATUSES,
  TIMING_TYPES,
  USER_ROLES,
} from '../types';
import {
  googleFormWebhookSchema as frontendGoogleFormSchema,
  normalizeWebhookPriority,
  updateRequestSchema as frontendUpdateRequestSchema,
  upsertConnectorSchema as frontendUpsertConnectorSchema,
  validateConnectorWebhookUrl as frontendValidateConnectorWebhookUrl,
} from '../validation';
import { normalizeDonutSweeps } from '@/components/PortalCharts';
import { runAssistantTurn, type PortalToolContext } from '@/lib/portalMcp';

function makeChatContext(
  overrides: Partial<PortalToolContext> = {}
): PortalToolContext {
  return {
    uid: 'tester-1',
    displayName: 'Test User',
    isLive: false,
    isAdmin: false,
    isSuperAdmin: false,
    canViewVision: true,
    canViewProductHub: true,
    canViewFieldIssues: true,
    canViewAiTools: true,
    canExportData: true,
    allowedTabs: [
      'requests',
      'vision',
      'product',
      'issues',
      'intake',
      'notifications',
    ],
    requests: SEED_REQUESTS,
    vision: SEED_VISION,
    prds: SEED_PRDS,
    roadmap: SEED_ROADMAP,
    framework: SEED_FRAMEWORK,
    aiSettings: SEED_AI_SETTINGS,
    connectors: SEED_CONNECTORS,
    createRequest: vi.fn(async () => ({
      id: 'req-new',
      displayId: 'REQ-999',
      aiAssessment: SEED_REQUESTS[0].aiAssessment!,
    })),
    toggleWatch: vi.fn(async () => {}),
    upsertPrd: vi.fn(async () => {}),
    testConnector: vi.fn(async () => ({
      ok: true,
      statusCode: 200,
      detail: 'OK',
    })),
    runAutomationSweep: vi.fn(async () => ({
      openCount: 5,
      staleCount: 1,
      pendingUnits: ['Finance'],
      summary: 'OK',
    })),
    navigateTab: vi.fn(),
    openRequest: vi.fn(),
    openSubmitWithPrefill: vi.fn(),
    ...overrides,
  };
}

describe('C1 & C2: Confidentiality & Google Sheets Redirect Security', () => {
  it('blocks outbound automation dispatch for restricted requests without touching Firestore', async () => {
    const mockDb = {
      collection: vi.fn(),
    };
    await dispatchAutomationEvent(
      mockDb as unknown as Parameters<typeof dispatchAutomationEvent>[0],
      'request.created',
      {
        displayId: 'REQ-106',
        title: 'Confidential audit threshold',
        team: 'Finance',
        status: 'Submitted',
        timing: 'Not estimated',
        summary: 'Sensitive details',
        visibility: 'restricted',
        portalUrl: 'https://vitararequestportal-staging.web.app',
      }
    );
    expect(mockDb.collection).not.toHaveBeenCalled();
  });

  it('builds deep-linked /?req=<displayId> URLs in outbound automation cards', () => {
    const gchat = buildProviderRequestBody('google_chat', 'request.updated', {
      displayId: 'REQ-104',
      title: 'Inventory reconciliation',
      team: 'Ops',
      status: 'Backlog',
      timing: 'Not estimated',
      summary: 'Deferred to January planning',
      portalUrl: 'https://vitararequestportal-staging.web.app',
    });
    expect(JSON.stringify(gchat)).toContain(
      'https://vitararequestportal-staging.web.app/?req=REQ-104'
    );
  });

  it('validates Google Sheets 302 redirects strictly to https://script.googleusercontent.com', () => {
    expect(
      validateGoogleSheetsRedirectLocation(
        'https://script.googleusercontent.com/macros/echo?user_content_key=abc'
      ).ok
    ).toBe(true);
    expect(
      validateGoogleSheetsRedirectLocation(
        'http://script.googleusercontent.com/macros/echo'
      ).ok
    ).toBe(false);
    expect(
      validateGoogleSheetsRedirectLocation('https://169.254.169.254/latest')
        .ok
    ).toBe(false);
    expect(
      validateGoogleSheetsRedirectLocation('https://evil.example.com/steal').ok
    ).toBe(false);
  });
});

describe('C3 & H5: Chatbot Welcome Chips, Navigation Anchoring & Status Search', () => {
  it('routes "Show open requests that need an update" and "Show all open requests" to search_requests, NOT navigate_portal', async () => {
    const ctx = makeChatContext();
    const res1 = await runAssistantTurn(
      'Show open requests that need an update',
      [],
      ctx
    );
    expect(res1.toolName).toBe('search_requests');
    expect(ctx.navigateTab).not.toHaveBeenCalled();
    expect((res1.requestRefs ?? []).length).toBeGreaterThan(0);

    const res2 = await runAssistantTurn('Show all open requests', [], ctx);
    expect(res2.toolName).toBe('search_requests');
    expect(ctx.navigateTab).not.toHaveBeenCalled();
    expect((res2.requestRefs ?? []).length).toBeGreaterThan(0);
  });

  it('still navigates cleanly when navigation verb is anchored at start with a destination', async () => {
    const ctx = makeChatContext();
    const res = await runAssistantTurn('Open Vision', [], ctx);
    expect(res.toolName).toBe('navigate_portal');
    expect(ctx.navigateTab).toHaveBeenCalledWith('vision');

    const resFr = await runAssistantTurn('Ouvrir Espace Produit', [], ctx);
    expect(resFr.toolName).toBe('navigate_portal');
    expect(ctx.navigateTab).toHaveBeenCalledWith('product');
  });

  it('filters requests by English and French status names via search_requests', async () => {
    const ctx = makeChatContext();
    const declined = await runAssistantTurn('Show declined requests', [], ctx);
    expect(declined.toolName).toBe('search_requests');
    expect(declined.requestRefs?.every((r) => r.status === 'Declined')).toBe(
      true
    );
    expect((declined.requestRefs ?? []).length).toBeGreaterThan(0);

    const inProgressFr = await runAssistantTurn(
      'Afficher les demandes en cours',
      [],
      ctx
    );
    expect(inProgressFr.toolName).toBe('search_requests');
    expect(
      inProgressFr.requestRefs?.every((r) => r.status === 'In progress')
    ).toBe(true);
    expect((inProgressFr.requestRefs ?? []).length).toBeGreaterThan(0);
  });
});

describe('H7 & PRD: Google Form Normalization & Update Request Rules', () => {
  it('normalizes free-text priority labels and short first lines on both frontend & backend schemas', () => {
    expect(normalizeWebhookPriority('Urgent')).toBe('Requester scored P1');
    expect(normalizeWebhookPriority('High')).toBe('Requester scored P1');
    expect(normalizeWebhookPriority('Medium')).toBe('Requester scored P2');
    expect(normalizeWebhookPriority('Low')).toBe('Requester scored P3');
    expect(normalizeWebhookPriority('Whenever possible')).toBe(
      'Not yet assigned'
    );

    const payload = {
      title: 'Hi',
      problem: 'Hi\nWarehouse officers need bag weight reconciliation alerts.',
      priority: 'High',
      requesterName: 'Ama',
    };
    const backRes = backendGoogleFormSchema.safeParse(payload);
    const frontRes = frontendGoogleFormSchema.safeParse(payload);
    expect(backRes.success).toBe(true);
    expect(frontRes.success).toBe(true);
    if (backRes.success) {
      expect(backRes.data.title).toBeUndefined();
      expect(backRes.data.priority).toBe('Requester scored P1');
    }

    const composed = composeTreesytFormRequest({
      requesterName: 'Ama',
      requesterEmail: 'ama@vitara.ag',
      problemSummary: '1.\nNeed offline mobile receipts in French',
    });
    expect(composed.title.length).toBeGreaterThanOrEqual(5);
    expect(composed.problem).not.toContain('ama@vitara.ag');
  });

  it('requires timing or nextReview for Backlog/Planned/In progress, and allows Done without nextReview', () => {
    const missingBoth = {
      requestId: 'seed-req-104',
      status: 'Backlog' as const,
      timingType: 'not_estimated' as const,
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      priority: 'Not yet assigned',
      roadmapLink: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team' as const,
      reason: 'Keeping in backlog for now.',
    };
    expect(backendUpdateRequestSchema.safeParse(missingBoth).success).toBe(
      false
    );
    expect(frontendUpdateRequestSchema.safeParse(missingBoth).success).toBe(
      false
    );

    const withNextReview = {
      ...missingBoth,
      nextReview: 'January planning cycle',
    };
    expect(backendUpdateRequestSchema.safeParse(withNextReview).success).toBe(
      true
    );
    expect(frontendUpdateRequestSchema.safeParse(withNextReview).success).toBe(
      true
    );

    const donePayload = {
      ...missingBoth,
      status: 'Done' as const,
      reason: 'Delivered and verified across 3 warehouses.',
    };
    expect(backendUpdateRequestSchema.safeParse(donePayload).success).toBe(true);
    expect(frontendUpdateRequestSchema.safeParse(donePayload).success).toBe(
      true
    );
  });
});

describe('M2, M3 & M5: DonutChart Arcs, West Africa CSV/Excel & PRE Boundary', () => {
  it('normalizes DonutChart sweeps so cumulative angle never exceeds 359.2 degrees', () => {
    const arcs = normalizeDonutSweeps([100, 1, 1, 1, 1, 1, 1, 1], 3.5, 4, 359.2);
    expect(arcs).toHaveLength(8);
    expect(arcs[arcs.length - 1].endDeg).toBeLessThanOrEqual(359.2);
    for (let i = 1; i < arcs.length; i++) {
      expect(arcs[i].startDeg).toBeGreaterThan(arcs[i - 1].endDeg);
    }
  });

  it('auto-detects semicolon CSV delimiters for French Excel and prioritizes exact headers', () => {
    const frCsv = [
      'Request ID;Requesting Team;Title;Problem;Requester;Priority',
      'REQ-201;Logistique;"Alerte poids sac hors ligne";"Besoin d’alerte hors ligne dans les entrepôts";K;Urgent',
    ].join('\n');
    const rows = parseCsvRows(frCsv);
    expect(rows).toHaveLength(2);
    expect(rows[1][2]).toBe('Alerte poids sac hors ligne');

    const headers = [
      '',
      'request id',
      'requesting team',
      'title',
      'problem',
      'requester',
      'priority',
    ];
    const titleCol = matchExcelHeaderColumn(
      headers,
      ['title', 'titre', 'request title', 'subject'],
      ['title', 'titre', 'subject', 'request'],
      ['request id', 'id', 'requesting team', 'requester', 'team'],
      1
    );
    expect(titleCol).toBe(3); // NOT 1 ("request id") or 2 ("requesting team")!
  });

  it('does not classify hyphenated "pre-check" as Finance PRE in Field Issues analytics', () => {
    const report = buildIssuesAnalysis({
      env: 'default',
      days: 30,
      sourceMode: 'sandbox',
      collectionsRead: {
        userReports: 'user_error_reports',
        networkErrors: 'network_errors',
        storageBucket: 'treesyt-3bac7.appspot.com',
      },
      userReports: [
        {
          id: 'ur-pre-1',
          description: 'Need a pre-check questionnaire before farmer visit',
          userName: 'Tester',
          userId: 'u1',
          organisationName: 'Vitara',
          timestamp: '2026-12-20T10:00:00Z',
          mediaAttachments: [],
          storageReference: null,
          resolvedAttachments: [],
          platform: 'android',
          model: 'Pixel',
          osVersion: '14',
          appVersion: '2.14.0',
          appBuildNumber: '1',
          status: 'pending',
          isArchived: false,
        },
      ],
      networkErrors: [],
    });
    expect(
      report.clusters.some((c) => c.category === 'Finance & PRE')
    ).toBe(false);
  });
});

describe('Super Admins, Staging Dummy Accounts, Complete Seed Data & i18n Zero-Jargon', () => {
  it('configures Mohammed Yussif as Primary Super Admin and includes Francisca, Benjamin & Douglas', () => {
    expect(PRIMARY_SUPER_ADMIN_EMAIL).toBe('mohammedyussif@vitara.ag');
    expect(BOOTSTRAP_SUPER_ADMIN_EMAILS).toEqual([
      'mohammedyussif@vitara.ag',
      'francisca@vitara.ag',
      'benjamin@vitara.ag',
      'douglas@vitara.ag',
    ]);
    const seededEmails = SEED_USERS.map((u) => u.email);
    for (const email of BOOTSTRAP_SUPER_ADMIN_EMAILS) {
      expect(seededEmails).toContain(email);
    }
    expect(SEED_ROLE_INVITES.length).toBeGreaterThanOrEqual(2);
  });

  it('provides Staging dummy login accounts for all 4 roles plus custom-permission tester, with unread notifications for every account', () => {
    for (const role of USER_ROLES) {
      expect(STAGING_DUMMY_ACCOUNTS.some((a) => a.role === role)).toBe(true);
    }
    expect(
      STAGING_DUMMY_ACCOUNTS.some((a) => a.id === 'dummy-custom-tester')
    ).toBe(true);

    for (const acct of STAGING_DUMMY_ACCOUNTS) {
      const unreadForAcct = SEED_NOTIFICATIONS.filter(
        (n) => n.recipientUid === acct.uid && !n.read
      );
      expect(unreadForAcct.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('covers all 8 statuses, all 3 timing types, restricted visibility, compliance flag, overdue update, and all 3 unit impact states in SEED_REQUESTS', () => {
    for (const status of REQUEST_STATUSES) {
      expect(SEED_REQUESTS.some((r) => r.status === status)).toBe(true);
    }
    for (const timingType of TIMING_TYPES) {
      expect(SEED_REQUESTS.some((r) => r.timingType === timingType)).toBe(true);
    }
    expect(SEED_REQUESTS.some((r) => r.visibility === 'restricted')).toBe(true);
    expect(SEED_REQUESTS.some((r) => r.complianceCheck)).toBe(true);
    expect(
      SEED_REQUESTS.some(
        (r) => computeNeedsUpdate(r, new Date('2026-12-21T12:00:00Z')).needed
      )
    ).toBe(true);

    const allImpacts = SEED_REQUESTS.flatMap((r) => r.impactedUnits);
    expect(allImpacts.some((u) => u.status === 'pending')).toBe(true);
    expect(allImpacts.some((u) => u.status === 'confirmed')).toBe(true);
    expect(allImpacts.some((u) => u.status === 'flagged')).toBe(true);
  });

  it('formats dates with West African timezones and translates technical keys into plain English & French', () => {
    // 23:30 UTC on Dec 21 is 00:30 Dec 22 in Africa/Porto-Novo (UTC+1, Benin) vs 23:30 Dec 21 in Africa/Abidjan (UTC+0)
    const benin = formatPortalDate('2026-12-21T23:30:00Z', 'fr-BJ', true);
    const ivorian = formatPortalDate('2026-12-21T23:30:00Z', 'fr-CI', true);
    expect(benin).toContain('22');
    expect(ivorian).toContain('21');

    expect(formatHistoryFieldLabel('nextReview', 'en')).toBe('Next review');
    expect(formatHistoryFieldLabel('nextReview', 'fr')).toBe('Prochaine revue');
    expect(formatHistoryFieldLabel('linkedPrdIds', 'en')).toBe(
      'Linked product specs'
    );
    expect(formatHistoryFieldLabel('unit:Finance', 'fr')).toBe(
      'Validation unité (Finance)'
    );
    expect(translateAutomationEvent('request.created', 'en')).toBe(
      'New request submitted'
    );
    expect(translateAutomationEvent('request.created', 'fr')).toBe(
      'Nouvelle demande soumise'
    );

    const scored = computeDeterministicAlignment(
      {
        title: 'Export farmer national ID scan to external sheet',
        problem: 'Export personal data to external partner spreadsheet.',
        team: 'BD',
      },
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(scored.engine).toBe('Vitara Alignment Engine');
    expect(scored.complianceHint).not.toContain('PII');
  });

  it('normalizes French West Africa team names accurately during CSV/Excel import', () => {
    expect(normalizeTeam('Logistique')).toBe('Logistics');
    expect(normalizeTeam('Opérations')).toBe('Ops');
    expect(normalizeTeam('Ingénierie')).toBe('Engineering');
    expect(normalizeTeam('Conservation')).toBe('Conservation');
    expect(normalizeTeam('Environnement')).toBe('Conservation');
    expect(normalizeTeam('Comité produit')).toBe('Product Committee');
    expect(normalizeTeam('Développement commercial')).toBe('BD');
    expect(normalizeTeam('Autre')).toBe('Other');
  });

  it('does not trigger false-positive team filters on substring matches in Chatbot search', async () => {
    const ctx = makeChatContext();
    const res1 = await runAssistantTurn(
      'Show all open requests about another warehouse issue',
      [],
      ctx
    );
    expect(res1.toolName).toBe('search_requests');
    expect(res1.requestRefs?.length ?? 0).toBeGreaterThan(0);

    const res2 = await runAssistantTurn(
      'Show all open requests for laptops',
      [],
      ctx
    );
    expect(res2.toolName).toBe('search_requests');
    expect(res2.requestRefs?.length ?? 0).toBeGreaterThan(0);

    const res3 = await runAssistantTurn(
      'Show all open requests about subdivision tracking',
      [],
      ctx
    );
    expect(res3.toolName).toBe('search_requests');
    expect(res3.requestRefs?.length ?? 0).toBeGreaterThan(0);
  });

  it('includes sharedSecret in JSON body for Google Sheets Apps Script connectors and handles validated 302 redirects', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: {
            location: 'https://script.googleusercontent.com/macros/echo?user_content_key=abc',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 })
      );
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const fakeDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          set: vi.fn(async () => {}),
        })),
      })),
      runTransaction: vi.fn(async () => {}),
    } as unknown as Parameters<typeof dispatchToSingleConnector>[0];

    try {
      const result = await dispatchToSingleConnector(
        fakeDb,
        {
          id: 'conn-sheets',
          name: 'Vitara Live Sheet',
          provider: 'google_sheets',
          enabled: true,
          webhookUrl: 'https://script.google.com/macros/s/AKfycb123/exec',
          signingSecret: 'vitara-top-secret-key',
          events: ['request.created'],
          teamFilter: 'ALL',
        },
        'request.created',
        {
          displayId: 'REQ-107',
          title: 'French receipt sync',
          team: 'Ops',
          status: 'Submitted',
          timing: 'Not estimated',
          summary: 'Submitted via Google Form',
          visibility: 'team',
          portalUrl: 'https://vitararequestportal-staging.web.app',
        }
      );

      expect(result.ok).toBe(true);
      expect(result.statusCode).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstInit = fetchMock.mock.calls[0][1] as RequestInit;
      expect(firstInit.redirect).toBe('manual');
      const sentBody = JSON.parse(String(firstInit.body));
      expect(sentBody.sharedSecret).toBe('vitara-top-secret-key');
      expect(sentBody.portalUrl).toBe(
        'https://vitararequestportal-staging.web.app/?req=REQ-107'
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('N1, N2, N3, F2: Deep Confidentiality, Bootstrap Demotion & Watcher Authorization', () => {
  it('N1: excludes restricted requests from Executive Digest generation', async () => {
    const publicReq = {
      ...SEED_REQUESTS[0],
      id: 'pub-1',
      displayId: 'REQ-901',
      title: 'Public warehouse scan update',
      status: 'Planned' as const,
      timingType: 'committed' as const,
      timingLabel: '15 Jan 2027',
      visibility: 'team' as const,
    };
    const secretReq = {
      ...SEED_REQUESTS[0],
      id: 'sec-1',
      displayId: 'REQ-902',
      title: 'TOP SECRET executive salary threshold',
      status: 'Planned' as const,
      timingType: 'committed' as const,
      timingLabel: '20 Jan 2027',
      visibility: 'restricted' as const,
    };
    const res = await generateExecutiveDigestWithFirebaseAi(
      [publicReq, secretReq],
      SEED_VISION,
      SEED_AI_SETTINGS,
      false
    );
    expect(res.digest).toContain('REQ-901');
    expect(res.digest).toContain('Open Requests: *1*');
    expect(res.digest).not.toContain('REQ-902');
    expect(res.digest).not.toContain('TOP SECRET');
  });

  it('N2: enforces Primary Super Admin always, but promotes secondary bootstrap Super Admins only on first sync', () => {
    const bootstrapSet = new Set<string>(
      BOOTSTRAP_SUPER_ADMIN_EMAILS.map((e) => e.toLowerCase())
    );
    // Primary Super Admin always enforced even if rtRole was somehow downgraded
    expect(
      shouldBootstrapPromoteSuperAdmin(
        PRIMARY_SUPER_ADMIN_EMAIL,
        bootstrapSet,
        { rtRole: 'employee' },
        'employee'
      )
    ).toBe(true);

    // Secondary bootstrap Super Admin promoted on first sync (no rtRole claim yet)
    expect(
      shouldBootstrapPromoteSuperAdmin(
        'francisca@vitara.ag',
        bootstrapSet,
        {},
        'employee'
      )
    ).toBe(true);

    // Secondary bootstrap Super Admin NOT re-promoted if Primary Super Admin demoted them
    expect(
      shouldBootstrapPromoteSuperAdmin(
        'francisca@vitara.ag',
        bootstrapSet,
        { rtRole: 'admin' },
        'admin'
      )
    ).toBe(false);
    expect(
      shouldBootstrapPromoteSuperAdmin(
        'benjamin@vitara.ag',
        bootstrapSet,
        { rtRole: 'employee' },
        'employee'
      )
    ).toBe(false);
  });

  it('N3: recognizes rtInvited=true for pre-invited external employees', () => {
    expect(
      hasExplicitPortalClaim({ rtRole: 'employee', rtInvited: true })
    ).toBe(true);
    expect(hasExplicitPortalClaim({ rtRole: 'employee' })).toBe(false);
    expect(hasExplicitPortalClaim({ rtRole: 'unit_lead' })).toBe(true);
  });

  it('F2: authorizes only requester, admins, and unit leads of remaining impacted units on restricted requests', () => {
    expect(
      isWatcherAuthorizedForRestricted('req-uid', 'req-uid', ['Finance'], {
        role: 'employee',
        unit: 'Ops',
      })
    ).toBe(true);
    expect(
      isWatcherAuthorizedForRestricted('emp-other', 'req-uid', ['Finance'], {
        role: 'employee',
        unit: 'Finance',
      })
    ).toBe(false);
    expect(
      isWatcherAuthorizedForRestricted('admin-1', 'req-uid', ['Finance'], {
        role: 'admin',
        unit: null,
      })
    ).toBe(true);
    expect(
      isWatcherAuthorizedForRestricted('ul-fin', 'req-uid', ['Finance'], {
        role: 'unit_lead',
        unit: 'Finance',
      })
    ).toBe(true);
    // Removed unit lead must be pruned
    expect(
      isWatcherAuthorizedForRestricted('ul-log', 'req-uid', ['Finance'], {
        role: 'unit_lead',
        unit: 'Logistics',
      })
    ).toBe(false);
  });
});

describe('F7, F8, N4, N5, PRD §8, F13: French Chatbot, French AI Scoring, Spec Lookup, Closed Guard & Under Review Timing', () => {
  it('F7: routes French search verbs (montrer, voir, trouver, filtrer) and plural demandes to search_requests', async () => {
    const ctx = makeChatContext({ lang: 'fr', locale: 'fr-CI' });
    const res1 = await runAssistantTurn('Montrer les demandes Finance', [], ctx);
    expect(res1.toolName).toBe('search_requests');
    const res2 = await runAssistantTurn('Voir les demandes ouvertes', [], ctx);
    expect(res2.toolName).toBe('search_requests');
    const res3 = await runAssistantTurn('Trouver les demandes en cours', [], ctx);
    expect(res3.toolName).toBe('search_requests');
    const res4 = await runAssistantTurn('Filtrer les demandes Logistique', [], ctx);
    expect(res4.toolName).toBe('search_requests');
  });

  it('N4: handles PRD-001 and SPEC-001 queries as Product Spec lookups instead of missing requests', async () => {
    const ctx = makeChatContext();
    const resPrd = await runAssistantTurn('PRD-001', [], ctx);
    expect(resPrd.reply).toContain('SPEC-001');
    expect(ctx.navigateTab).toHaveBeenCalledWith('product');

    const resSpec = await runAssistantTurn('SPEC-002', [], ctx);
    expect(resSpec.reply).toContain('SPEC-002');
  });

  it('N5: rejects drafting a Product Spec for Declined or Withdrawn requests', async () => {
    const declinedReq = {
      ...SEED_REQUESTS[0],
      id: 'dec-1',
      displayId: 'REQ-555',
      status: 'Declined' as const,
    };
    const withdrawnReq = {
      ...SEED_REQUESTS[0],
      id: 'wd-1',
      displayId: 'REQ-556',
      status: 'Withdrawn' as const,
    };
    const ctx = makeChatContext({
      isAdmin: true,
      requests: [declinedReq, withdrawnReq],
    });
    const resDec = await runAssistantTurn('Draft spec for REQ-555', [], ctx);
    expect(resDec.reply.toLowerCase()).toContain('closed');
    expect(ctx.upsertPrd).not.toHaveBeenCalled();

    const resWd = await runAssistantTurn('Draft spec for REQ-556', [], ctx);
    expect(resWd.reply.toLowerCase()).toContain('closed');
    expect(ctx.upsertPrd).not.toHaveBeenCalled();
  });

  it('localizes ALL teamFilter in list_connected_tools for French & English', async () => {
    const ctxFr = makeChatContext({ lang: 'fr', locale: 'fr-CI' });
    const resFr = await runAssistantTurn('outils connectés', [], ctxFr);
    expect(resFr.reply).toContain('Toutes les équipes');
    expect(resFr.reply).not.toContain('(ALL)');

    const ctxEn = makeChatContext({ lang: 'en', locale: 'en' });
    const resEn = await runAssistantTurn('connected tools', [], ctxEn);
    expect(resEn.reply).toContain('All teams');
    expect(resEn.reply).not.toContain('(ALL)');
  });

  it('F8: scores and routes accented French requests accurately across frontend and backend engines', () => {
    const frInput = {
      title: 'Réconciliation des sacs en entrepôt et paiement des commissions',
      problem:
        'Les agents terrain ont besoin d’une synchronisation hors ligne des inventaires et d’un export pour les versements Finance sans feuille externe contenant la carte d’identité nationale.',
      team: 'Logistics' as const,
      priority: 'Requester scored P1',
    };
    const fe = computeDeterministicAlignment(
      frInput,
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    const be = computeBackendAlignment(
      frInput,
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(fe.alignmentScore).toBeGreaterThanOrEqual(65);
    expect(be.alignmentScore).toBeGreaterThanOrEqual(65);
    expect(fe.impactedUnits).toContain('Logistics');
    expect(fe.impactedUnits).toContain('Finance');
    expect(fe.complianceRisk).toBe(true);
    expect(be.complianceRisk).toBe(true);
    expect(
      inferTeamFromText('Paiement des commissions et rapprochement factures')
    ).toBe('Finance');
  });

  it('PRD §8: requires timing or nextReview for Under review requests and flags stale Under review items', () => {
    const needsEn = computeNeedsUpdate(
      {
        status: 'Under review',
        timingType: 'not_estimated',
        timingEndDate: null,
        nextReview: null,
      },
      new Date('2026-12-21T12:00:00Z'),
      'en'
    );
    expect(needsEn.needed).toBe(true);
    const needsFr = computeNeedsUpdate(
      {
        status: 'Under review',
        timingType: 'not_estimated',
        timingEndDate: null,
        nextReview: null,
      },
      new Date('2026-12-21T12:00:00Z'),
      'fr'
    );
    expect(needsFr.needed).toBe(true);
    expect(needsFr.reason).toContain('Aucune estimation');

    const badPayload = {
      requestId: 'req-101',
      status: 'Under review',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      priority: 'P1',
      roadmapLink: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      reason: 'Moving into review for scoping.',
    };
    expect(frontendUpdateRequestSchema.safeParse(badPayload).success).toBe(false);
    expect(backendUpdateRequestSchema.safeParse(badPayload).success).toBe(false);
  });

  it('F13: keeps Field Issues clusters and Product Specs free of technical jargon', () => {
    expect(SEED_PRDS.every((p) => p.code.startsWith('SPEC-'))).toBe(true);

    const analysis = buildIssuesAnalysis({
      env: 'production',
      days: 30,
      sourceMode: 'sandbox',
      collectionsRead: {
        userReports: 'reports',
        networkErrors: 'errors',
        storageBucket: 'bucket',
      },
      userReports: [],
      networkErrors: [
        {
          id: 'ne-1',
          timestamp: '2026-12-20T10:00:00Z',
          endpoint: '/api/v1/inventory/bags',
          normalizedEndpoint: '/api/v1/inventory/bags',
          method: 'POST',
          errorCode: 500,
          responseMessage: 'Server timeout while saving bag count',
          userName: 'Kofi',
          userId: 'u1',
          organisationName: 'Vitara Ghana',
          platform: 'Android',
          model: 'Samsung A14',
          osVersion: '14',
          status: 'pending',
          isArchived: false,
          downloadUrl: null,
          agentName: null,
        },
        {
          id: 'ne-2',
          timestamp: '2026-12-20T11:00:00Z',
          endpoint: '/api/v1/inventory/bags',
          normalizedEndpoint: '/api/v1/inventory/bags',
          method: 'POST',
          errorCode: 500,
          responseMessage: 'Server timeout while saving bag count',
          userName: 'Ama',
          userId: 'u2',
          organisationName: 'Vitara Ghana',
          platform: 'Android',
          model: 'Samsung A14',
          osVersion: '14',
          status: 'pending',
          isArchived: false,
          downloadUrl: null,
          agentName: null,
        },
      ],
    });
    expect(analysis.clusters.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(analysis.clusters);
    expect(serialized).not.toContain('API Failure:');
    expect(serialized).not.toContain('HTTP status');
    expect(serialized).not.toContain('POST /api/v1/');
    expect(serialized).not.toContain('Firestore');
    expect(serialized).not.toContain('Firebase Storage');
  });

  it('localizes Zod validation errors cleanly to French', () => {
    expect(
      formatValidationError('Title must be at least 5 characters.', 'fr')
    ).toContain('au moins 5 caractères');
  });

  it('localizes every actual showToast message from usePortalState into French', () => {
    const samples = [
      'Request updated and watchers notified.',
      'Request updated (Preview) & watchers notified.',
      'Request declined with recorded reason.',
      'Request declined (Preview).',
      'Request withdrawn; history retained.',
      'Request withdrawn (Preview).',
      'Watching request — you will be notified of status updates.',
      'Stopped watching request.',
      'Watching request — notifications enabled (Preview).',
      'Stopped watching request (Preview).',
      'Finance unit check recorded.',
      'Finance unit confirmed (Preview).',
      'Finance unit flagged (Preview).',
      'Company vision & priorities updated.',
      'Company vision & priorities updated (Preview).',
      'SPEC-001 saved to Product Specs.',
      'SPEC-001 saved (Preview).',
      'Imported 4 roadmap items from "Q1.md".',
      'Imported 4 roadmap items (Preview).',
      'Decision-making framework saved.',
      'AI assistant settings updated.',
      'Tool "Google Chat" saved.',
      'Tool "Google Chat" saved (Preview).',
      'Tool connection removed.',
      'Weekly check complete: 2 item(s) need an update.',
      'Preview data restored to Vitara defaults.',
      'Security key updated — copy it now!',
      'Google Form intake settings updated.',
    ];
    for (const msg of samples) {
      const fr = localizeToastMessage(msg, 'fr');
      expect(fr, `Expected French translation for: ${msg}`).not.toBe(msg);
      expect(fr).not.toContain('(Preview)');
    }
  });

  it('F13: formatPlainServiceArea translates raw API routes to plain EN and FR business labels', () => {
    const routes = [
      '/api/v1/inventory/bags/:id/sync',
      '/api/v1/pre/export',
      '/api/v1/auth/refresh',
      '/api/v1/farmers/:id/photos',
    ];
    for (const route of routes) {
      const en = formatPlainServiceArea(route, 'en');
      const fr = formatPlainServiceArea(route, 'fr');
      expect(en).not.toContain('/api/');
      expect(fr).not.toContain('/api/');
      expect(fr).not.toBe(en);
    }
  });

  it('N4 French: translates Product Spec status to French in SPEC-001 chatbot reply', async () => {
    const ctx = makeChatContext({ lang: 'fr', locale: 'fr-CI' });
    const res = await runAssistantTurn('SPEC-001', [], ctx);
    expect(res.reply).toContain('SPEC-001');
    expect(res.reply).not.toMatch(/Statut\s*:\s*\*\*(Draft|In Review|Approved|Archived)\*\*/);
  });

  it('PRD §8 & SSRF hardening: requires timing or nextReview for Submitted updates, blocks bare internal hosts, and normalizes empty signingSecret', () => {
    const submittedWithoutReview = {
      requestId: 'req-sub-1',
      status: 'Submitted',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      priority: 'Not yet assigned',
      roadmapLink: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      reason: 'Keeping in Submitted without setting a review cycle.',
    };
    const feSub = frontendUpdateRequestSchema.safeParse(submittedWithoutReview);
    const beSub = backendUpdateRequestSchema.safeParse(submittedWithoutReview);
    expect(feSub.success).toBe(false);
    expect(beSub.success).toBe(false);
    if (!feSub.success) {
      expect(formatValidationError(feSub.error.issues[0]?.message, 'fr')).toContain(
        'demandes ouvertes'
      );
    }

    for (const badUrl of [
      'https://metadata/computeMetadata/v1/',
      'https://metadata./computeMetadata/v1/',
      'https://metadata.google.internal./computeMetadata/v1/',
      'https://localhost./hook',
      'https://printer.local./hook',
      'https://redis/webhook',
      'https://intranet/hooks/test',
      'https://255.255.255.255/hook',
      'https://224.0.0.1/hook',
      'https://198.18.0.1/hook',
      'https://[ff02::1]/hook',
    ]) {
      expect(
        frontendValidateConnectorWebhookUrl(badUrl, 'generic_webhook').ok,
        badUrl
      ).toBe(false);
      expect(
        backendValidateConnectorWebhookUrl(badUrl, 'generic_webhook').ok,
        badUrl
      ).toBe(false);
    }

    // Non-443 ports blocked on allowlisted providers & Google Sheets redirect
    expect(
      frontendValidateConnectorWebhookUrl(
        'https://chat.googleapis.com:8443/v1/spaces/x/messages',
        'google_chat'
      ).ok
    ).toBe(false);
    expect(
      backendValidateConnectorWebhookUrl(
        'https://hooks.slack.com:8443/services/x',
        'slack'
      ).ok
    ).toBe(false);
    expect(
      validateGoogleSheetsRedirectLocation(
        'https://script.googleusercontent.com:8443/macros/echo'
      ).ok
    ).toBe(false);

    const connPayload = {
      name: 'Ops Webhook',
      provider: 'generic_webhook',
      enabled: true,
      webhookUrl: 'https://hooks.zapier.com/hooks/catch/1234/abcd/',
      signingSecret: '   ',
      events: ['request.created'],
      teamFilter: 'ALL',
    };
    const feConn = frontendUpsertConnectorSchema.safeParse(connPayload);
    const beConn = backendUpsertConnectorSchema.safeParse(connPayload);
    expect(feConn.success).toBe(true);
    expect(beConn.success).toBe(true);
    if (feConn.success) expect(feConn.data.signingSecret).toBeNull();
    if (beConn.success) expect(beConn.data.signingSecret).toBeNull();
  });

  it('DNS SSRF hardening: blocks public domains that resolve to private/metadata IPs before outbound fetch', async () => {
    const blockedDns = await validateConnectorResolvedIps(
      'https://rebind.example.com/hook',
      async () => [{ address: '169.254.169.254' }]
    );
    expect(blockedDns.ok).toBe(false);

    const mixedDns = await validateConnectorResolvedIps(
      'https://dual-stack.example.com/hook',
      async () => [{ address: '93.184.216.34' }, { address: '::1' }]
    );
    expect(mixedDns.ok).toBe(false);

    const okDns = await validateConnectorResolvedIps(
      'https://hooks.zapier.com/hooks/catch/1/2',
      async () => [{ address: '54.230.10.20' }]
    );
    expect(okDns.ok).toBe(true);

    const fetchSpy = vi.fn();
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const fakeDb = {
      collection: vi.fn(),
      runTransaction: vi.fn(),
    } as unknown as Parameters<typeof dispatchToSingleConnector>[0];

    try {
      const res = await dispatchToSingleConnector(
        fakeDb,
        {
          id: 'conn-rebind',
          name: 'Rebind Attempt',
          provider: 'generic_webhook',
          enabled: true,
          webhookUrl: 'https://rebind.example.com/hook',
          signingSecret: null,
          events: ['request.created'],
          teamFilter: 'ALL',
        },
        'request.created',
        {
          displayId: 'REQ-104',
          title: 'Test',
          team: 'Ops',
          status: 'Submitted',
          timing: 'Not estimated',
          summary: 'Test',
          visibility: 'team',
        },
        { lookupHost: async () => [{ address: '127.0.0.1' }] }
      );
      expect(res.ok).toBe(false);
      expect(res.statusCode).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
