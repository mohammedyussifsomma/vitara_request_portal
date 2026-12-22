import { describe, expect, it, vi } from 'vitest';
import { scoreRequestWithAi } from '../../../functions/src/aiEngine';
import {
  formatPlainServiceArea as backendFormatPlainServiceArea,
  inferEndpointSuggestedTeam as backendInferEndpointSuggestedTeam,
} from '../../../functions/src/issuesAnalytics';
import { canBindWebhookRequester } from '../../../functions/src/rbacHelpers';
import {
  googleFormWebhookSchema as backendGoogleFormWebhookSchema,
  normalizeChatStatusQueryId as backendNormalizeChatStatusQueryId,
  normalizeOptionalWebhookTeam as backendNormalizeOptionalWebhookTeam,
  resolveTeamAlias as backendResolveTeamAlias,
  setUserRoleSchema as backendSetUserRoleSchema,
  updateRequestSchema as backendUpdateRequestSchema,
  validateConnectorWebhookUrl as backendValidateConnectorUrl,
  validateGoogleDocFetchUrl as backendValidateGoogleDocFetchUrl,
} from '../../../functions/src/schemas';
import {
  analyzeIssuesWithFirebaseAi,
  draftPrdWithFirebaseAi,
  draftRequestWithFirebaseAi,
  generateExecutiveDigestWithFirebaseAi,
} from '@/lib/firebaseAi';
import { buildSandboxIssuesReport } from '../seedIssuesData';
import {
  executePortalTool,
  getAvailablePortalTools,
  runAssistantTurn,
  type PortalToolContext,
} from '@/lib/portalMcp';
import { localizeToastMessage } from '@/hooks/usePortalState';
import { formatHistoryChangeValue } from '../i18n';
import { buildIssuesAnalysis, formatPlainServiceArea } from '../issuesAnalysis';
import {
  SEED_AI_SETTINGS,
  SEED_CONNECTORS,
  SEED_FRAMEWORK,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_VISION,
} from '../seedData';
import { computeNeedsUpdate } from '../staleness';
import type { RequestRecord } from '../types';
import {
  formatAuthError,
  formatValidationError,
  googleFormWebhookSchema,
  normalizeChatStatusQueryId,
  normalizeOptionalWebhookTeam,
  PRE_PLANNED_STATUSES,
  resolveTeamAlias,
  setUserRoleSchema,
  updateRequestSchema,
  validateConnectorWebhookUrl,
} from '../validation';

function makeBaseUpdatePayload(
  overrides: Partial<{
    status: RequestRecord['status'];
    timingType: 'committed' | 'provisional' | 'not_estimated';
    timingLabel: string | null;
    timingEndDate: string | null;
    nextReview: string | null;
  }> = {}
) {
  return {
    requestId: 'req-104',
    status: 'Backlog' as const,
    timingType: 'not_estimated' as const,
    timingLabel: null,
    timingEndDate: null,
    nextReview: 'January planning cycle',
    priority: 'Priority 2',
    roadmapLink: null,
    complianceCheck: false,
    complianceNote: null,
    visibility: 'team' as const,
    impactedUnits: ['Ops' as const],
    linkedPrdIds: [],
    linkedRoadmapId: null,
    reason: 'Updated during triage review.',
    ...overrides,
  };
}

function makeChatContext(
  overrides: Partial<PortalToolContext> = {}
): PortalToolContext {
  return {
    uid: 'emp-1',
    displayName: 'Field Officer',
    isLive: false,
    isAdmin: false,
    isSuperAdmin: false,
    canViewVision: false,
    canViewProductHub: false,
    canViewFieldIssues: false,
    canViewAiTools: false,
    canExportData: false,
    allowedTabs: ['requests', 'notifications'],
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

describe('PRD §5.2: Backlog & Pre-Planned Honest Timing Guard (Frontend + Backend Parity)', () => {
  it('blocks committed delivery dates on Submitted, Under review, and Backlog in both schemas', () => {
    for (const status of PRE_PLANNED_STATUSES) {
      const payload = makeBaseUpdatePayload({
        status,
        timingType: 'committed',
        timingLabel: '15 Jan 2027',
        nextReview: null,
      });

      const fe = updateRequestSchema.safeParse(payload);
      const be = backendUpdateRequestSchema.safeParse(payload);

      expect(fe.success).toBe(false);
      expect(be.success).toBe(false);
      if (!fe.success) {
        const msg = fe.error.issues[0]?.message ?? '';
        expect(msg).toContain('Committed delivery dates are only allowed');
        expect(formatValidationError(msg, 'fr')).toContain(
          'engagement de livraison'
        );
      }
    }
  });

  it('allows provisional and not_estimated timing on Backlog, and committed timing on Planned/In progress/Done', () => {
    const backlogProvisional = makeBaseUpdatePayload({
      status: 'Backlog',
      timingType: 'provisional',
      timingLabel: 'Q1 2027 tentative window',
      nextReview: null,
    });
    expect(updateRequestSchema.safeParse(backlogProvisional).success).toBe(true);
    expect(
      backendUpdateRequestSchema.safeParse(backlogProvisional).success
    ).toBe(true);

    for (const status of ['Planned', 'In progress', 'Done'] as const) {
      const committedPayload = makeBaseUpdatePayload({
        status,
        timingType: 'committed',
        timingLabel: '20 Jan 2027',
        nextReview: null,
      });
      expect(updateRequestSchema.safeParse(committedPayload).success).toBe(true);
      expect(
        backendUpdateRequestSchema.safeParse(committedPayload).success
      ).toBe(true);
    }
  });
});

describe('Staleness / Needs-Update Overdue ISO nextReview Detection', () => {
  const baseReq: RequestRecord = {
    ...SEED_REQUESTS[0],
    status: 'Backlog',
    timingType: 'not_estimated',
    timingLabel: null,
    timingEndDate: null,
    nextReview: '2026-01-10',
    latestUpdateAt: '2026-01-12T10:00:00.000Z',
  };

  it('flags not_estimated requests whose ISO nextReview date has strictly passed in EN and FR', () => {
    const now = new Date('2026-01-15T12:00:00.000Z');
    const en = computeNeedsUpdate(baseReq, now, 'en');
    const fr = computeNeedsUpdate(baseReq, now, 'fr');

    expect(en.needed).toBe(true);
    expect(en.reason).toContain('next review date has passed');
    expect(fr.needed).toBe(true);
    expect(fr.reason).toContain('date de prochaine revue');
  });

  it('does not flag ISO nextReview equal to today, in the future, descriptive cycles, or closed statuses', () => {
    const today = new Date('2026-01-10T12:00:00.000Z');
    expect(computeNeedsUpdate(baseReq, today, 'en').needed).toBe(false);

    const descriptive = { ...baseReq, nextReview: 'January planning cycle' };
    expect(
      computeNeedsUpdate(
        descriptive,
        new Date('2026-01-15T12:00:00.000Z'),
        'en'
      ).needed
    ).toBe(false);

    const closed = { ...baseReq, status: 'Done' as const };
    expect(
      computeNeedsUpdate(closed, new Date('2026-02-01T12:00:00.000Z'), 'en')
        .needed
    ).toBe(false);
  });
});

describe('Issues Analytics: Word-Boundary PRE Classification (Frontend + Backend Parity)', () => {
  it('does not misclassify /preferences or /preview endpoints as Finance PRE', () => {
    for (const ep of [
      '/api/v1/preferences',
      '/api/v1/users/preview',
      '/api/v1/pre-flight/check',
    ]) {
      expect(formatPlainServiceArea(ep, 'en')).not.toBe(
        'Purchase & Payment Sync'
      );
      expect(backendFormatPlainServiceArea(ep)).not.toBe(
        'Purchase & Payment Sync'
      );
      expect(backendInferEndpointSuggestedTeam(ep)).toBe('Engineering');
      expect(formatPlainServiceArea(ep, 'fr')).not.toBe(
        'Synchronisation achats et paiements'
      );
    }

    expect(formatPlainServiceArea('/api/v1/pre/export', 'en')).toBe(
      'Purchase & Payment Sync'
    );
    expect(backendFormatPlainServiceArea('/api/v1/pre/export')).toBe(
      'Purchase & Payment Sync'
    );
    expect(backendInferEndpointSuggestedTeam('/api/v1/pre/export')).toBe(
      'Finance'
    );
    expect(formatPlainServiceArea('/api/v1/pres/reconcile', 'fr')).toBe(
      'Synchronisation achats et paiements'
    );

    const netSample = [
      {
        id: 'n1',
        endpoint: 'https://api.treesyt.com/api/v1/preferences',
        normalizedEndpoint: '/api/v1/preferences',
        method: 'GET',
        errorCode: 500,
        responseMessage: 'Preferences timeout',
        timestamp: '2026-01-10T10:00:00.000Z',
        userName: 'Alice',
        userId: 'u1',
        organisationName: 'Org A',
        platform: 'Android',
        model: 'Pixel',
        osVersion: '14',
        status: 'pending' as const,
        isArchived: false,
        downloadUrl: null,
        agentName: null,
      },
      {
        id: 'n2',
        endpoint: 'https://api.treesyt.com/api/v1/pre/export',
        normalizedEndpoint: '/api/v1/pre/export',
        method: 'POST',
        errorCode: 500,
        responseMessage: 'PRE export failed',
        timestamp: '2026-01-10T11:00:00.000Z',
        userName: 'Bob',
        userId: 'u2',
        organisationName: 'Org A',
        platform: 'Android',
        model: 'Pixel',
        osVersion: '14',
        status: 'pending' as const,
        isArchived: false,
        downloadUrl: null,
        agentName: null,
      },
    ];
    const feReport = buildIssuesAnalysis({
      env: 'default',
      days: 30,
      sourceMode: 'sandbox',
      collectionsRead: {
        userReports: 'user_error_reports',
        networkErrors: 'network_errors',
        storageBucket: 'treesyt-3bac7.appspot.com',
      },
      userReports: [],
      networkErrors: netSample,
      bucketPrefixFileCount: null,
    });

    const fePref = feReport.clusters.find((c) =>
      c.summary.includes('Preferences timeout')
    );
    const fePre = feReport.clusters.find((c) =>
      c.summary.includes('PRE export failed')
    );

    expect(fePref?.suggestedTeam).toBe('Engineering');
    expect(fePref?.title).not.toContain('Purchase & Payment');
    expect(fePre?.suggestedTeam).toBe('Finance');
  });
});

describe('Role Assignment Validation & Connector Provider-Switch SSRF Checks', () => {
  it('requires a business unit when assigning unit_lead in both frontend and backend schemas', () => {
    const missingUnit = {
      email: 'lead@vitara.ag',
      role: 'unit_lead' as const,
      unit: null,
      permissions: ['view_vision' as const],
    };
    const fe = setUserRoleSchema.safeParse(missingUnit);
    const be = backendSetUserRoleSchema.safeParse(missingUnit);
    expect(fe.success).toBe(false);
    expect(be.success).toBe(false);
    if (!fe.success) {
      expect(formatValidationError(fe.error.issues[0]?.message, 'fr')).toContain(
        'unité métier'
      );
    }

    const withUnit = { ...missingUnit, unit: 'Finance' as const };
    expect(setUserRoleSchema.safeParse(withUnit).success).toBe(true);
    expect(backendSetUserRoleSchema.safeParse(withUnit).success).toBe(true);
  });

  it('blocks provider-host mismatches and private hosts in both frontend and backend validators', () => {
    for (const validator of [
      validateConnectorWebhookUrl,
      backendValidateConnectorUrl,
    ]) {
      expect(
        validator('https://example.com/hook', 'google_chat').ok
      ).toBe(false);
      expect(
        validator('https://example.com/hook', 'google_sheets').ok
      ).toBe(false);
      expect(
        validator('https://169.254.169.254/latest/meta-data', 'generic_webhook')
          .ok
      ).toBe(false);
      expect(
        validator('https://user:pass@chat.googleapis.com/v1/spaces', 'google_chat')
          .ok
      ).toBe(false);
      expect(
        validator('https://chat.googleapis.com/v1/spaces/AAA/messages', 'google_chat')
          .ok
      ).toBe(true);
    }
  });
});

describe('Auth Error & Audit History Localization', () => {
  it('returns null for cancelled popups and user-friendly EN/FR text for real auth errors', () => {
    expect(formatAuthError({ code: 'auth/popup-closed-by-user' }, 'en')).toBeNull();
    expect(
      formatAuthError({ code: 'auth/cancelled-popup-request' }, 'fr')
    ).toBeNull();

    expect(formatAuthError({ code: 'auth/invalid-credential' }, 'en')).toContain(
      'Incorrect email or password'
    );
    expect(formatAuthError({ code: 'auth/invalid-credential' }, 'fr')).toContain(
      'E-mail ou mot de passe incorrect'
    );
    expect(formatAuthError({ code: 'auth/popup-blocked' }, 'fr')).toContain(
      'fenêtre de connexion Google'
    );
    expect(
      formatAuthError({ code: 'auth/network-request-failed' }, 'en')
    ).toContain('Network error');
  });

  it('localizes audit history diff values in French while keeping English intact', () => {
    expect(formatHistoryChangeValue('status', 'Backlog', 'fr')).toBe(
      'En réserve'
    );
    expect(formatHistoryChangeValue('status', 'Under review', 'fr')).toBe(
      'En examen'
    );
    expect(formatHistoryChangeValue('timing', 'Not estimated', 'fr')).toBe(
      'Non estimée'
    );
    expect(
      formatHistoryChangeValue('timing', 'Committed: 15 Jan 2027', 'fr')
    ).toBe('Confirmée : 15 Jan 2027');
    expect(
      formatHistoryChangeValue('timing', 'Estimate: Sprint S2', 'fr')
    ).toBe('Estimation : Sprint S2');
    expect(formatHistoryChangeValue('complianceCheck', 'Flagged', 'fr')).toBe(
      'À vérifier'
    );
    expect(formatHistoryChangeValue('visibility', 'restricted', 'fr')).toBe(
      'Restreinte'
    );
    expect(
      formatHistoryChangeValue('impactedUnits', 'Finance, Ops', 'fr')
    ).toBe('Finance, Opérations');
    expect(formatHistoryChangeValue('unit:Finance', 'confirmed', 'fr')).toBe(
      'confirmée'
    );
    expect(
      formatHistoryChangeValue('aiScore', '82/100 (Strong)', 'fr')
    ).toBe('82/100 (Fort)');

    // English stays untouched
    expect(formatHistoryChangeValue('status', 'Backlog', 'en')).toBe('Backlog');
  });

  it('translates sign-out and copy-link toast messages into French', () => {
    expect(localizeToastMessage('Request link copied to clipboard.', 'fr')).toBe(
      'Lien de la demande copié.'
    );
    expect(localizeToastMessage('Signed out successfully.', 'fr')).toBe(
      'Déconnexion réussie.'
    );
  });
});

describe('Chatbot RBAC Refusals & Confidentiality Boundaries', () => {
  it('returns clean RBAC refusals instead of falling through to draft_request for unpermitted prompts', async () => {
    const empCtx = makeChatContext();

    const prompts: Array<{ text: string; expectedTool: string }> = [
      {
        text: 'What are our top company priorities right now?',
        expectedTool: 'get_vision_priorities',
      },
      {
        text: 'Export requests to Excel',
        expectedTool: 'export_excel_workbook',
      },
      {
        text: 'Run the weekly timing check now',
        expectedTool: 'run_weekly_check',
      },
      {
        text: 'Show top sprint candidates',
        expectedTool: 'get_sprint_candidates',
      },
      {
        text: 'Draft a PRD for REQ-101',
        expectedTool: 'draft_prd_for_request',
      },
    ];

    for (const p of prompts) {
      const res = await runAssistantTurn(p.text, [], empCtx);
      expect(res.ok).toBe(false);
      expect(res.toolName).toBe(p.expectedTool);
      expect(res.draft).toBeUndefined();
      expect(res.reply).toContain('not enabled for your current role');
    }
  });

  it('routes every Actions catalog examplePrompt (EN and FR) to its own tool for a Super Admin', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const superCtx = makeChatContext({
        isAdmin: true,
        isSuperAdmin: true,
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
          'admin',
        ],
        lang,
      });
      const tools = getAvailablePortalTools(superCtx);
      for (const tool of tools) {
        // Skip create_request (requires an active draft in history) and export_excel_workbook (triggers browser Blob download)
        if (
          tool.name === 'create_request' ||
          tool.name === 'export_excel_workbook'
        ) {
          continue;
        }
        const res = await runAssistantTurn(tool.examplePrompt, [], superCtx);
        expect(res.toolName, `${lang} examplePrompt for ${tool.name}`).toBe(
          tool.name
        );
      }
    }
  });

  it('omits Vision top priority from get_portal_summary when canViewVision is false', async () => {
    const noVision = await executePortalTool(
      'get_portal_summary',
      {},
      makeChatContext({ canViewVision: false }),
      'en'
    );
    expect(noVision.ok).toBe(true);
    expect(noVision.reply).not.toContain('Top priority focus');
    expect(noVision.reply).not.toContain(SEED_VISION.topPriorities[0].title);

    const withVision = await executePortalTool(
      'get_portal_summary',
      {},
      makeChatContext({ canViewVision: true }),
      'en'
    );
    expect(withVision.ok).toBe(true);
    expect(withVision.reply).toContain('Top priority focus');
    expect(withVision.reply).toContain(SEED_VISION.topPriorities[0].title);
  });

  it('localizes needs-update reason in get_request_details when lang is fr', async () => {
    const staleReq: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'stale-fr-test',
      displayId: 'REQ-777',
      status: 'Backlog',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: '2025-01-01',
    };
    const res = await executePortalTool(
      'get_request_details',
      { requestRef: 'REQ-777' },
      makeChatContext({ requests: [staleReq] }),
      'fr'
    );
    expect(res.ok).toBe(true);
    expect(res.reply).toContain('Attention');
    expect(res.reply).toContain('date de prochaine revue');
  });
});

describe('French AI Fallbacks & Restricted Request Exclusion', () => {
  it('generates French executive digest while still excluding restricted requests', async () => {
    const restricted: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'secret-req-fr',
      displayId: 'REQ-909',
      title: 'CONFIDENTIAL_FR_TOKEN_DO_NOT_LEAK',
      visibility: 'restricted',
    };
    const res = await generateExecutiveDigestWithFirebaseAi(
      [...SEED_REQUESTS, restricted],
      SEED_VISION,
      SEED_AI_SETTINGS,
      false,
      'fr'
    );
    expect(res.digest).toContain('Synthèse exécutive VitaraRequestPortal');
    expect(res.digest).not.toContain('CONFIDENTIAL_FR_TOKEN_DO_NOT_LEAK');
    expect(res.digest).not.toContain('REQ-909');
  });

  it('generates French fallback PRD and request drafts', async () => {
    const shortDraft = await draftRequestWithFirebaseAi(
      'Sacs',
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK,
      SEED_AI_SETTINGS,
      false,
      'fr'
    );
    expect(shortDraft.problem).toContain('relances manuelles');

    const prd = await draftPrdWithFirebaseAi(
      SEED_REQUESTS[0],
      SEED_VISION,
      SEED_AI_SETTINGS,
      false,
      'fr'
    );
    expect(prd.content).toContain('Problème opérationnel');
    expect(prd.content).not.toMatch(/Statut actuel :\*\* (In progress|Under review|Backlog|Planned|Submitted)/);
    expect(prd.content).not.toMatch(/\(Strong\)|\(Moderate\)|\(Low\)|\(Misaligned\)/);
  });

  it('localizes analyzeIssuesWithFirebaseAi deterministic fallback completely to French and avoids raw API routes', async () => {
    const report = buildSandboxIssuesReport('default', 30);
    const fr = await analyzeIssuesWithFirebaseAi(
      report,
      SEED_AI_SETTINGS,
      false,
      'fr'
    );
    expect(fr.engine).toBe('Analyseur intégré');
    expect(fr.headline).toMatch(/Priorité (Critique|Haute|Moyenne|Faible)/);
    expect(fr.headline).not.toContain('priority:');
    expect(fr.executiveSummary).toContain('Sur les 30 derniers jours');
    expect(fr.executiveSummary).not.toContain('Over the last');
    expect(fr.rootCauseHypotheses.join(' ')).not.toContain('/api/v1/');
    expect(fr.recommendedSprintActions.join(' ')).not.toContain('/api/v1/');

    const en = await analyzeIssuesWithFirebaseAi(
      report,
      SEED_AI_SETTINGS,
      false,
      'en'
    );
    expect(en.engine).toBe('Built-in Analyzer');
    expect(en.rootCauseHypotheses.join(' ')).not.toContain('/api/v1/');
    expect(en.recommendedSprintActions.join(' ')).not.toContain('/api/v1/');
  });
});

describe('Additional Security, Confidentiality, Chatbot & Parity Regressions', () => {
  it('blocks drafting shared Product Specs for restricted requests in Chatbot (EN & FR)', async () => {
    const restrictedReq: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'res-spec-1',
      displayId: 'REQ-888',
      visibility: 'restricted',
      status: 'Under review',
    };
    const upsertPrd = vi.fn(async () => {});
    const adminCtx = makeChatContext({
      isAdmin: true,
      canViewProductHub: true,
      requests: [restrictedReq],
      upsertPrd,
    });

    const enRes = await executePortalTool(
      'draft_prd_for_request',
      { requestRef: 'REQ-888' },
      adminCtx,
      'en'
    );
    expect(enRes.ok).toBe(false);
    expect(enRes.reply).toContain('Restricted');
    expect(upsertPrd).not.toHaveBeenCalled();

    const frRes = await executePortalTool(
      'draft_prd_for_request',
      { requestRef: 'REQ-888' },
      adminCtx,
      'fr'
    );
    expect(frRes.ok).toBe(false);
    expect(frRes.reply).toContain('Restreinte');
    expect(upsertPrd).not.toHaveBeenCalled();
  });

  it('routes plural Google Sheets / connectors / tools test prompts to test_connected_tool instead of draft_request', async () => {
    const superCtx = makeChatContext({
      isAdmin: true,
      isSuperAdmin: true,
      canViewAiTools: true,
    });
    for (const prompt of [
      'Test the Google Sheets connection',
      'Tester Google Sheets',
      'Test connectors now',
      'Tester les outils connectés',
    ]) {
      const res = await runAssistantTurn(prompt, [], superCtx);
      expect(res.toolName, prompt).toBe('test_connected_tool');
      expect(res.draft).toBeUndefined();
    }
  });

  it('handles overdue/stale synonyms and masculine/feminine accented French statuses in Chatbot search', async () => {
    const ctx = makeChatContext({ lang: 'fr', locale: 'fr-CI' });

    const overdueFr = await runAssistantTurn(
      'Afficher les demandes en retard',
      [],
      ctx
    );
    expect(overdueFr.toolName).toBe('search_requests');
    expect((overdueFr.requestRefs ?? []).length).toBeGreaterThan(0);

    const overdueEn = await runAssistantTurn(
      'Show overdue requests',
      [],
      makeChatContext({ lang: 'en' })
    );
    expect(overdueEn.toolName).toBe('search_requests');
    expect((overdueEn.requestRefs ?? []).length).toBeGreaterThan(0);

    const mascPlanned = await runAssistantTurn(
      'Afficher les demandes planifié',
      [],
      ctx
    );
    expect(mascPlanned.toolName).toBe('search_requests');
    expect(
      mascPlanned.requestRefs?.every((r) => r.status === 'Planned')
    ).toBe(true);
    expect((mascPlanned.requestRefs ?? []).length).toBeGreaterThan(0);

    const mascDeclined = await runAssistantTurn(
      'Afficher les demandes refusé',
      [],
      ctx
    );
    expect(mascDeclined.toolName).toBe('search_requests');
    expect(
      mascDeclined.requestRefs?.every((r) => r.status === 'Declined')
    ).toBe(true);
  });

  it('blocks expanded IPv6 private/link-local/unspecified ranges across frontend & backend SSRF validators', () => {
    for (const validator of [
      validateConnectorWebhookUrl,
      backendValidateConnectorUrl,
    ]) {
      expect(validator('https://[::]/hook', 'generic_webhook').ok).toBe(false);
      expect(validator('https://[fc01::1]/hook', 'generic_webhook').ok).toBe(
        false
      );
      expect(validator('https://[fe90::1]/hook', 'generic_webhook').ok).toBe(
        false
      );
      expect(validator('https://[fd12::1]/hook', 'generic_webhook').ok).toBe(
        false
      );
    }
  });

  it('keeps GPS/Polygon/Refresh/Photo plain service area labels aligned between frontend and backend', () => {
    for (const [ep, expected] of [
      ['/api/v1/plots/gps', 'Farm Map & GPS Sync'],
      ['/api/v1/polygons/upload', 'Farm Map & GPS Sync'],
      ['/api/v1/auth/refresh', 'Account Sign-In'],
      ['/api/v1/field/photo', 'Offline Data & Photo Upload'],
    ] as const) {
      expect(formatPlainServiceArea(ep, 'en')).toBe(expected);
      expect(backendFormatPlainServiceArea(ep)).toBe(expected);
    }
  });
});

describe('Round 2 Audit Fixes: Confidentiality, Webhooks, Redirects & French Parity', () => {
  it('never invokes external Gemini/Vertex HTTP calls when scoring restricted requests in backend aiEngine', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'fake-test-key-must-never-be-sent';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));

    try {
      const restrictedScore = await scoreRequestWithAi(
        {
          title: 'CONFIDENTIAL_STOCK_THRESHOLD',
          problem: 'Sensitive inter-warehouse write-off control threshold.',
          team: 'Finance',
          priority: 'Requester scored P1',
          visibility: 'restricted',
        },
        SEED_VISION,
        SEED_ROADMAP,
        SEED_FRAMEWORK,
        { model: 'gemini-2.5-flash', backend: 'firebase_google_ai' }
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(restrictedScore.engine).toBe('Vitara Alignment Engine');
      expect(restrictedScore.alignmentScore).toBeGreaterThanOrEqual(15);

      const disallowedScore = await scoreRequestWithAi(
        {
          title: 'CONFIDENTIAL_OPTION_FLAG',
          problem: 'Confidential financial threshold update.',
          team: 'Finance',
        },
        SEED_VISION,
        SEED_ROADMAP,
        SEED_FRAMEWORK,
        { allowExternalAi: false }
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(disallowedScore.engine).toBe('Vitara Alignment Engine');
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('only binds Google Form webhook requesterUid/watchers for active, email-verified authorized portal accounts', () => {
    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: true,
        email: 'ama.boateng@vitara.ag',
      })
    ).toBe(true);
    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: true,
        email: 'partner@sommalife.com',
      })
    ).toBe(true);
    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: true,
        email: 'invited@external.org',
        customClaims: { rtInvited: true },
      })
    ).toBe(true);

    // Must reject disabled accounts, unverified emails, or random external accounts without portal claim
    expect(
      canBindWebhookRequester({
        disabled: true,
        emailVerified: true,
        email: 'ama.boateng@vitara.ag',
      })
    ).toBe(false);
    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: false,
        email: 'ama.boateng@vitara.ag',
      })
    ).toBe(false);
    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: true,
        email: 'random@gmail.com',
      })
    ).toBe(false);
    expect(canBindWebhookRequester(null)).toBe(false);
  });

  it('normalizes hyphenless Google Chat status IDs (REQ104 -> REQ-104) while preserving short IDs (L1, F6)', () => {
    for (const fn of [
      normalizeChatStatusQueryId,
      backendNormalizeChatStatusQueryId,
    ]) {
      expect(fn('REQ104')).toBe('REQ-104');
      expect(fn('req-104')).toBe('REQ-104');
      expect(fn('REQ15')).toBe('REQ-015');
      expect(fn('REQ015')).toBe('REQ-015');
      expect(fn('REQ1004')).toBe('REQ-1004');
      expect(fn('L1')).toBe('L1');
      expect(fn('L-1')).toBe('L1');
      expect(fn('f6')).toBe('F6');
    }
  });

  it('normalizes French and English team names across Form, Bulk Import, and Chat validators', () => {
    const cases: Array<[string, string]> = [
      ['Logistique', 'Logistics'],
      ['Opérations', 'Ops'],
      ['Operations', 'Ops'],
      ['Ingénierie', 'Engineering'],
      ['Ingenierie', 'Engineering'],
      ['Comité Produit', 'Product Committee'],
      ['Comite Produit', 'Product Committee'],
      ['Développement commercial', 'BD'],
      ['Dév. Commercial', 'BD'],
      ['Business Development', 'BD'],
      ['Autre', 'Other'],
    ];

    for (const [raw, expected] of cases) {
      expect(resolveTeamAlias(raw)).toBe(expected);
      expect(backendResolveTeamAlias(raw)).toBe(expected);
      expect(normalizeOptionalWebhookTeam(raw)).toBe(expected);
      expect(backendNormalizeOptionalWebhookTeam(raw)).toBe(expected);

      const feForm = googleFormWebhookSchema.safeParse({
        title: 'Test French team webhook',
        team: raw,
        impactedUnits: [raw],
      });
      const beForm = backendGoogleFormWebhookSchema.safeParse({
        title: 'Test French team webhook',
        team: raw,
        impactedUnits: [raw],
      });
      expect(feForm.success, raw).toBe(true);
      expect(beForm.success, raw).toBe(true);
      if (feForm.success && beForm.success) {
        expect(feForm.data.team).toBe(expected);
        expect(beForm.data.team).toBe(expected);
        expect(beForm.data.impactedUnits).toEqual([expected]);
      }
    }
  });

  it('validates Google Docs redirect URLs strictly to Google HTTPS hosts and flags Workspace sign-in redirects', () => {
    expect(
      backendValidateGoogleDocFetchUrl(
        'https://docs.google.com/document/d/1234567890/export?format=txt'
      ).ok
    ).toBe(true);
    expect(
      backendValidateGoogleDocFetchUrl(
        'https://doc-0k-4c-docs.googleusercontent.com/docs/securesc/abc'
      ).ok
    ).toBe(true);
    expect(
      backendValidateGoogleDocFetchUrl(
        '/docs/securesc/relative',
        'https://doc-0k-4c-docs.googleusercontent.com/export'
      ).ok
    ).toBe(true);

    const signIn = backendValidateGoogleDocFetchUrl(
      'https://accounts.google.com/ServiceLogin?continue=...'
    );
    expect(signIn.ok).toBe(false);
    if (!signIn.ok) expect(signIn.restricted).toBe(true);

    for (const bad of [
      'https://evil.example.com/export',
      'https://google.com.evil.com/export',
      'http://docs.google.com/document/d/123/export?format=txt',
      'https://169.254.169.254/latest/meta-data',
      'https://user:pass@docs.google.com/document/d/123/export',
      'https://[::1]/export',
    ]) {
      const res = backendValidateGoogleDocFetchUrl(bad);
      expect(res.ok, bad).toBe(false);
    }
  });

  it('indexes French team names and impactedUnitNames in Chatbot search_requests and localizes catch fallbacks in French', async () => {
    const reqWithImpacted: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'req-fr-search',
      displayId: 'REQ-777',
      title: 'Sync warehouse labels',
      problem: 'Needs smooth handover across teams.',
      team: 'Logistics',
      impactedUnitNames: ['Logistics', 'Engineering'],
    };

    const frCtx = makeChatContext({
      lang: 'fr',
      locale: 'fr-CI',
      requests: [reqWithImpacted],
      toggleWatch: vi.fn(async () => {
        throw 'non-error-failure';
      }),
    });

    // Search by French team name via query param
    const byFrTeam = await executePortalTool(
      'search_requests',
      { query: 'logistique' },
      frCtx,
      'fr'
    );
    expect(byFrTeam.ok).toBe(true);
    expect(byFrTeam.requestRefs?.some((r) => r.id === 'req-fr-search')).toBe(
      true
    );

    // Search by French impacted unit name
    const byFrImpacted = await executePortalTool(
      'search_requests',
      { query: 'ingénierie' },
      frCtx,
      'fr'
    );
    expect(byFrImpacted.ok).toBe(true);
    expect(
      byFrImpacted.requestRefs?.some((r) => r.id === 'req-fr-search')
    ).toBe(true);

    // Search by English impacted unit name
    const byEnImpacted = await executePortalTool(
      'search_requests',
      { query: 'engineering' },
      frCtx,
      'en'
    );
    expect(byEnImpacted.ok).toBe(true);
    expect(
      byEnImpacted.requestRefs?.some((r) => r.id === 'req-fr-search')
    ).toBe(true);

    // Catch fallback in French must return localized toolLabel AND French error message
    const failedWatch = await executePortalTool(
      'toggle_watch_request',
      { requestRef: 'REQ-777' },
      frCtx,
      'fr'
    );
    expect(failedWatch.ok).toBe(false);
    expect(failedWatch.toolLabel).toBe('Suivre ou ne plus suivre');
    expect(failedWatch.reply).toContain('Une erreur est survenue');
    expect(failedWatch.reply).not.toContain('Something went wrong');

    // Hyphenless ID lookup REQ777 works in chatbot too
    const hyphenless = await runAssistantTurn(
      'Quel est le statut de REQ777 ?',
      [],
      frCtx
    );
    expect(hyphenless.toolName).toBe('get_request_details');
    expect(hyphenless.requestRefs?.[0]?.displayId).toBe('REQ-777');
  });

  it('keeps confidential chat drafts local (visibility=restricted), short-circuits restricted ID lookups, and omits Draft Spec suggestions on restricted requests', async () => {
    const restrictedReq: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'req-restricted-106',
      displayId: 'REQ-106',
      title: 'Confidential Write-Off Policy',
      visibility: 'restricted',
      status: 'Under review',
    };
    const adminCtx = makeChatContext({
      isLive: true,
      isAdmin: true,
      canViewProductHub: true,
      requests: [restrictedReq],
    });

    // 1. Confidential prompt drafts with visibility='restricted' and never invokes external AI
    const confDraft = await runAssistantTurn(
      'We need a restricted confidential write-off approval workflow for Finance.',
      [],
      adminCtx
    );
    expect(confDraft.toolName).toBe('draft_request');
    expect(confDraft.draft?.visibility).toBe('restricted');

    // 2. French confidential prompt also forces visibility='restricted'
    const frConfDraft = await runAssistantTurn(
      'Nous avons besoin d’une règle confidentielle et restreinte pour les paiements.',
      [],
      { ...adminCtx, lang: 'fr' }
    );
    expect(frConfDraft.toolName).toBe('draft_request');
    expect(frConfDraft.draft?.visibility).toBe('restricted');

    // 3. Explicit ID lookup for restricted REQ-106 (including spaced "REQ 106") resolves deterministically and does NOT suggest Draft Product Spec
    const lookup = await runAssistantTurn(
      'What is the status of REQ 106?',
      [],
      adminCtx
    );
    expect(lookup.toolName).toBe('get_request_details');
    expect(lookup.requestRefs?.[0]?.displayId).toBe('REQ-106');
    expect(
      (lookup.suggestedPrompts ?? []).some((p) =>
        p.toLowerCase().includes('product spec')
      )
    ).toBe(false);

    // 4. draftPrdWithFirebaseAi defense-in-depth never links restricted request IDs
    const fallbackPrd = await draftPrdWithFirebaseAi(
      restrictedReq,
      SEED_VISION,
      SEED_AI_SETTINGS,
      false,
      'en'
    );
    expect(fallbackPrd.linkedRequestIds).toEqual([]);
  });

  it('localizes team names in French executive digest and handles space-separated IDs, empty formResponseId, strict org email regex, and non-443 Google Doc ports', async () => {
    const frDigest = await generateExecutiveDigestWithFirebaseAi(
      [
        {
          ...SEED_REQUESTS[0],
          id: 'fr-dig-1',
          displayId: 'REQ-501',
          team: 'Logistics',
          status: 'Planned',
          timingType: 'committed',
          timingLabel: '15 Jan 2027',
          visibility: 'team',
        },
      ],
      SEED_VISION,
      SEED_AI_SETTINGS,
      false,
      'fr'
    );
    expect(frDigest.digest).toContain('(Logistique)');
    expect(frDigest.digest).not.toContain('(Logistics)');

    expect(normalizeChatStatusQueryId('REQ 104')).toBe('REQ-104');
    expect(backendNormalizeChatStatusQueryId('REQ 104')).toBe('REQ-104');
    expect(normalizeChatStatusQueryId('L 1')).toBe('L1');

    expect(
      googleFormWebhookSchema.safeParse({
        formResponseId: '',
        title: 'Blank response ID should pass',
      }).success
    ).toBe(true);
    expect(
      backendGoogleFormWebhookSchema.safeParse({
        formResponseId: '   ',
        title: 'Whitespace response ID should pass',
      }).success
    ).toBe(true);

    expect(
      canBindWebhookRequester({
        disabled: false,
        emailVerified: true,
        email: '@vitara.ag',
      })
    ).toBe(false);

    expect(
      backendValidateGoogleDocFetchUrl(
        'https://docs.google.com:8443/document/d/123/export?format=txt'
      ).ok
    ).toBe(false);
  });
});
