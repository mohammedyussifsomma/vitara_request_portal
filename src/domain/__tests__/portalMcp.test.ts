import { describe, expect, it, vi } from 'vitest';
import { STATUS_EXPLANATIONS } from '../explanations';
import {
  SEED_AI_SETTINGS,
  SEED_CONNECTORS,
  SEED_FRAMEWORK,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_VISION,
} from '../seedData';
import { REQUEST_STATUSES } from '../types';
import {
  executePortalTool,
  getAvailablePortalTools,
  runAssistantTurn,
  type PortalToolContext,
} from '@/lib/portalMcp';

function makeContext(
  overrides: Partial<PortalToolContext> = {}
): PortalToolContext {
  return {
    uid: 'user-1',
    displayName: 'Test User',
    isLive: false,
    isAdmin: false,
    canViewVision: true,
    canViewProductHub: false,
    canViewFieldIssues: false,
    canViewAiTools: false,
    canExportData: true,
    allowedTabs: ['requests', 'vision', 'notifications'],
    requests: SEED_REQUESTS,
    vision: SEED_VISION,
    prds: SEED_PRDS,
    roadmap: SEED_ROADMAP,
    framework: SEED_FRAMEWORK,
    aiSettings: SEED_AI_SETTINGS,
    connectors: SEED_CONNECTORS,
    createRequest: vi.fn(async (input) => ({
      id: 'new-req-1',
      displayId: 'REQ-999',
      aiAssessment: {
        alignmentScore: 84,
        alignmentTier: 'Strong' as const,
        matchedPriorities: [SEED_VISION.topPriorities[0].title],
        suggestedPriority: 'Do now (AI proposed)',
        impactedUnits: [input.team],
        complianceRisk: false,
        complianceHint: null,
        roadmapOverlap: null,
        frameworkBreakdown: [],
        rationale: 'Aligned test response',
        engine: 'Vitara AI',
        scoredAt: new Date().toISOString(),
      },
    })),
    toggleWatch: vi.fn(async () => {}),
    upsertPrd: vi.fn(async () => {}),
    testConnector: vi.fn(async () => ({
      ok: true,
      statusCode: 200,
      detail: 'Test delivery succeeded',
    })),
    runAutomationSweep: vi.fn(async () => ({
      openCount: 5,
      staleCount: 1,
      pendingUnits: ['Finance'],
      summary: '1 open request needs timing review.',
    })),
    navigateTab: vi.fn(),
    openRequest: vi.fn(),
    openSubmitWithPrefill: vi.fn(),
    ...overrides,
  };
}

describe('Hover Explanations & In-Built Portal Tool Registry', () => {
  it('provides plain-English hover explanations for every request status', () => {
    for (const status of REQUEST_STATUSES) {
      expect(STATUS_EXPLANATIONS[status]).toBeDefined();
      expect(STATUS_EXPLANATIONS[status].title).toBe(status);
      expect(STATUS_EXPLANATIONS[status].body.length).toBeGreaterThan(15);
    }
  });

  it('enforces role and permission boundaries on available tools', () => {
    const empCtx = makeContext({
      isAdmin: false,
      canViewProductHub: false,
      canViewAiTools: false,
      canExportData: false,
    });
    const empTools = getAvailablePortalTools(empCtx).map((t) => t.name);
    expect(empTools).toContain('draft_request');
    expect(empTools).toContain('create_request');
    expect(empTools).not.toContain('draft_prd_for_request');
    expect(empTools).not.toContain('run_weekly_check');
    expect(empTools).not.toContain('export_excel_workbook');

    const adminCtx = makeContext({
      isAdmin: true,
      isSuperAdmin: false,
      canViewProductHub: true,
      canViewAiTools: true,
      canExportData: true,
    });
    const adminTools = getAvailablePortalTools(adminCtx).map((t) => t.name);
    expect(adminTools).toContain('draft_prd_for_request');
    expect(adminTools).toContain('run_weekly_check');
    // H4: test_connected_tool is strictly Super Admin only (matches vrpTestConnector)
    expect(adminTools).not.toContain('test_connected_tool');
    expect(adminTools).toContain('export_excel_workbook');

    const superAdminCtx = makeContext({
      isAdmin: true,
      isSuperAdmin: true,
      canViewProductHub: true,
      canViewAiTools: true,
      canExportData: true,
    });
    const superAdminTools = getAvailablePortalTools(superAdminCtx).map(
      (t) => t.name
    );
    expect(superAdminTools).toContain('test_connected_tool');
  });

  it('drafts a structured, AI-scored request when a user explains an issue', async () => {
    const ctx = makeContext();
    const res = await runAssistantTurn(
      'Warehouse officers need offline bag weight alerts in TreeSyt before stock mismatches reach finance reconciliation.',
      [],
      ctx
    );

    expect(res.toolName).toBe('draft_request');
    expect(res.draft).toBeDefined();
    expect(res.draft?.title.length).toBeGreaterThanOrEqual(5);
    expect(res.draft?.problem.length).toBeGreaterThanOrEqual(10);
    expect(res.draft?.assessment.alignmentScore).toBeGreaterThan(0);
    expect(res.draft?.impactedUnits.length).toBeGreaterThan(0);
  });

  it('executes create_request and returns the newly created display ID', async () => {
    const createRequest = vi.fn(async () => ({
      id: 'req-created-1',
      displayId: 'REQ-888',
      aiAssessment: {
        alignmentScore: 88,
        alignmentTier: 'Strong' as const,
        matchedPriorities: [],
        suggestedPriority: 'Do now (AI proposed)',
        impactedUnits: ['Logistics' as const],
        complianceRisk: false,
        complianceHint: null,
        roadmapOverlap: null,
        frameworkBreakdown: [],
        rationale: 'Strong match',
        engine: 'Vitara AI',
        scoredAt: new Date().toISOString(),
      },
    }));
    const ctx = makeContext({ createRequest });

    const res = await executePortalTool(
      'create_request',
      {
        title: 'Offline bag weight mismatch alerts',
        problem:
          'Alert warehouse staff immediately when recorded bag weights deviate beyond tolerance.',
        team: 'Logistics',
        priority: 'Requester scored P1',
        impactedUnits: ['Logistics', 'Finance'],
      },
      ctx
    );

    expect(res.ok).toBe(true);
    expect(createRequest).toHaveBeenCalledTimes(1);
    expect(res.requestRefs?.[0]?.displayId).toBe('REQ-888');
  });

  it('supports request lookup, search, summary, and watch toggling', async () => {
    const toggleWatch = vi.fn(async () => {});
    const ctx = makeContext({ toggleWatch });
    const target = SEED_REQUESTS[0];

    const summary = await executePortalTool('get_portal_summary', {}, ctx);
    expect(summary.ok).toBe(true);
    expect(summary.reply).toContain(String(SEED_REQUESTS.length));

    const lookup = await executePortalTool(
      'get_request_details',
      { requestRef: target.displayId },
      ctx
    );
    expect(lookup.ok).toBe(true);
    expect(lookup.requestRefs?.[0]?.displayId).toBe(target.displayId);

    const search = await executePortalTool(
      'search_requests',
      { team: target.team },
      ctx
    );
    expect(search.ok).toBe(true);
    expect((search.requestRefs ?? []).length).toBeGreaterThan(0);

    const watch = await executePortalTool(
      'toggle_watch_request',
      { requestRef: target.displayId },
      ctx
    );
    expect(watch.ok).toBe(true);
    expect(toggleWatch).toHaveBeenCalledWith(target.id);
  });

  it('drafts a request and responds in French when asked in French', async () => {
    const ctx = makeContext({ lang: 'fr', locale: 'fr-CI' });
    const res = await runAssistantTurn(
      'Nous avons besoin d’alertes hors ligne pour le poids des sacs en entrepôt.',
      [],
      ctx
    );

    expect(res.toolName).toBe('draft_request');
    expect(res.draft).toBeDefined();
    expect(res.reply).toContain('J’ai préparé une demande');
  });
});
