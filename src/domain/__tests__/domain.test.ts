import { describe, expect, it } from 'vitest';
import { computeDeterministicAlignment } from '../aiScoring';
import { formatBytes, normalizeEndpointPath } from '../issuesAnalysis';
import {
  computeOnboardingProgress,
  DEFAULT_ONBOARDING_STATE,
  getOnboardingChecklist,
  markChecklistStepDone,
  toggleChecklistStep,
  TUTORIAL_SLIDES,
} from '../onboarding';
import { parseRoadmapText } from '../roadmapParser';
import { SEED_FRAMEWORK, SEED_ROADMAP, SEED_VISION } from '../seedData';
import { buildSandboxIssuesReport } from '../seedIssuesData';
import { computeNeedsUpdate } from '../staleness';
import { hasPortalPermission, USER_ROLES } from '../types';
import {
  analyzeReportedIssuesSchema,
  bulkImportRequestsSchema,
  configureAiSettingsSchema,
  configureIntakeSettingsSchema,
  createRequestSchema,
  declineRequestSchema,
  DOC_ID_REGEX,
  importGoogleDocSchema,
  isValidHttpsUrl,
  respondUnitImpactSchema,
  sanitizeCsvCell,
  sanitizeSpreadsheetValue,
  setUserRoleSchema,
  updateDecisionFrameworkSchema,
  updateRequestSchema,
  updateVisionConfigSchema,
  upsertConnectorSchema,
  upsertPrdSchema,
  validateConnectorWebhookUrl,
} from '../validation';

describe('computeNeedsUpdate', () => {
  const refDate = new Date('2026-12-21T12:00:00Z');

  it('flags passed provisional estimate dates', () => {
    const res = computeNeedsUpdate(
      {
        status: 'Planned',
        timingType: 'provisional',
        timingEndDate: '2026-11-13',
        nextReview: null,
      },
      refDate
    );
    expect(res.needed).toBe(true);
    expect(res.reason).toContain('estimate has passed');
  });

  it('flags passed committed delivery dates distinctly', () => {
    const res = computeNeedsUpdate(
      {
        status: 'Planned',
        timingType: 'committed',
        timingEndDate: '2026-12-10',
        nextReview: null,
      },
      refDate
    );
    expect(res.needed).toBe(true);
    expect(res.reason).toContain('committed delivery date has passed');
  });

  it('does not flag future dates or Backlog items with a nextReview', () => {
    expect(
      computeNeedsUpdate(
        {
          status: 'Planned',
          timingType: 'committed',
          timingEndDate: '2027-01-15',
          nextReview: null,
        },
        refDate
      ).needed
    ).toBe(false);

    expect(
      computeNeedsUpdate(
        {
          status: 'Backlog',
          timingType: 'not_estimated',
          timingEndDate: null,
          nextReview: 'January planning cycle',
        },
        refDate
      ).needed
    ).toBe(false);
  });

  it('flags In progress items missing both timing and nextReview, but never terminal states', () => {
    expect(
      computeNeedsUpdate(
        {
          status: 'In progress',
          timingType: 'not_estimated',
          timingEndDate: null,
          nextReview: null,
        },
        refDate
      ).needed
    ).toBe(true);

    expect(
      computeNeedsUpdate(
        {
          status: 'Done',
          timingType: 'provisional',
          timingEndDate: '2026-10-01',
          nextReview: null,
        },
        refDate
      ).needed
    ).toBe(false);

    expect(
      computeNeedsUpdate(
        {
          status: 'Withdrawn',
          timingType: 'not_estimated',
          timingEndDate: null,
          nextReview: null,
        },
        refDate
      ).needed
    ).toBe(false);
  });
});

describe('computeDeterministicAlignment', () => {
  it('scores core TreeSyt inventory & finance reconciliation requests highly and detects units', () => {
    const res = computeDeterministicAlignment(
      {
        title: 'TreeSyt bag QR inbound inventory reconciliation export',
        problem:
          'Warehouse and finance teams need automated bag-level QR inbound reconciliation and PRE export.',
        team: 'Logistics',
        priority: 'Requester scored P1',
      },
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(res.alignmentScore).toBeGreaterThanOrEqual(70);
    expect(res.alignmentTier).toBe('Strong');
    expect(res.impactedUnits).toContain('Logistics');
    expect(res.impactedUnits).toContain('Finance');
  });

  it('flags PII external spreadsheet exports as compliance risks', () => {
    const res = computeDeterministicAlignment(
      {
        title: 'Export farmer national ID scan to external Google Sheet',
        problem:
          'Bulk export farmer passport and national id scans to external partner sheet.',
        team: 'BD',
      },
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(res.complianceRisk).toBe(true);
    expect(res.complianceHint).toBeTruthy();
  });

  it('does NOT falsely match Logistics or PRE on hyphenated words like pre-approval or pre-check', () => {
    const res = computeDeterministicAlignment(
      {
        title: 'Add pre-approval checklist for donor sustainability visit',
        problem:
          'Run a pre-check questionnaire before annual conservation visits to verify forest canopy targets.',
        team: 'Conservation',
      },
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(res.impactedUnits).not.toContain('Logistics');
    expect(res.matchedPriorities).not.toContain(
      'End-to-End TreeSyt Inventory Integrity'
    );
  });

  it('still matches standalone PRE and PREs properly', () => {
    const res = computeDeterministicAlignment(
      {
        title: 'Allow reviewing PREs before export',
        problem: 'Staff need a summary table of submitted PRE entries.',
        team: 'Finance',
      },
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    expect(res.impactedUnits).toContain('Logistics');
  });
});

describe('parseRoadmapText', () => {
  it('parses markdown headings and bulleted/numbered items while ignoring plain prose paragraphs', () => {
    const md = `## Q1 2027
This introductory paragraph explains our quarterly themes and must NOT become a roadmap item.
Another plain prose line with no bullet prefix.
- [RM-20] Bag Weight Audit | Logistics | Planned | Detect outlier weights
1. [RM-22] SMS Receipt Retry | Finance | Committed | Retry failed SMS deliveries
## Q2 2027
- [RM-21] Carbon Dashboard | Conservation | Exploring | Monthly metrics`;
    const items = parseRoadmapText(md, 'Roadmap.md');
    expect(items).toHaveLength(3);
    expect(items[0].code).toBe('RM-20');
    expect(items[0].quarter).toBe('Q1 2027');
    expect(items[0].ownerTeam).toBe('Logistics');
    expect(items[1].code).toBe('RM-22');
    expect(items[1].ownerTeam).toBe('Finance');
    expect(items[2].quarter).toBe('Q2 2027');
    expect(items[2].ownerTeam).toBe('Conservation');
  });

  it('parses CSV roadmap exports and properly unescapes doubled quotes and commas', () => {
    const csv = `code,title,quarter,team,status,pillar,description
F19,"Commission ""Batch"", Export",Q1 2027,Finance,Committed,Finance Reconciliation,"Automated ""monthly"" batch, sign-off"`;
    const items = parseRoadmapText(csv, 'roadmap.csv');
    expect(items).toHaveLength(1);
    expect(items[0].code).toBe('F19');
    expect(items[0].title).toBe('Commission "Batch", Export');
    expect(items[0].description).toBe('Automated "monthly" batch, sign-off');
    expect(items[0].status).toBe('Committed');
    expect(items[0].ownerTeam).toBe('Finance');
  });

  it('uses word boundaries so "crops" never matches Ops and "onboarding" never matches BD', () => {
    const md = `## Q1 2027
- [RM-30] Seasonal crops monitoring alerts
- [RM-31] Farmer onboarding photo verification
- [RM-32] Operations shift checklist | Operations | Planned
- [RM-33] Business Development partner portal | Business Development | Exploring`;
    const items = parseRoadmapText(md, 'boundaries.md');
    expect(items).toHaveLength(4);
    expect(items[0].ownerTeam).toBe('Engineering'); // NOT Ops
    expect(items[1].ownerTeam).toBe('Engineering'); // NOT BD
    expect(items[2].ownerTeam).toBe('Ops');
    expect(items[3].ownerTeam).toBe('BD');
  });
});

describe('strict Zod validation, URL XSS protection & Firestore doc IDs', () => {
  it('rejects unknown fields on createRequestSchema and enforces max 6 impacted units', () => {
    expect(
      createRequestSchema.safeParse({
        title: 'Valid title here',
        problem: 'Detailed problem description over ten characters.',
        team: 'Ops',
        rtRole: 'super_admin',
      }).success
    ).toBe(false);

    expect(
      createRequestSchema.safeParse({
        title: 'Valid title here',
        problem: 'Detailed problem description over ten characters.',
        team: 'Ops',
        impactedUnits: [
          'Logistics',
          'Finance',
          'Ops',
          'BD',
          'Conservation',
          'Engineering',
          'Other',
        ],
      }).success
    ).toBe(false);
  });

  it('blocks javascript:, data:, and http:// URLs across Vision, PRD, and Intake schemas', () => {
    expect(isValidHttpsUrl('https://docs.google.com/forms/d/abc')).toBe(true);
    expect(isValidHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpsUrl('http://vitara.ag')).toBe(false);
    expect(isValidHttpsUrl('data:text/html,<script>alert(1)</script>')).toBe(
      false
    );

    expect(
      configureIntakeSettingsSchema.safeParse({
        googleFormUrl: 'javascript:alert(document.cookie)',
      }).success
    ).toBe(false);

    expect(
      configureIntakeSettingsSchema.safeParse({
        googleFormUrl: 'https://docs.google.com/forms/d/e/valid/viewform',
      }).success
    ).toBe(true);

    expect(
      upsertPrdSchema.safeParse({
        code: 'PRD-010',
        title: 'Test PRD Specification',
        ownerTeam: 'Ops',
        status: 'Draft',
        summary: 'A summary longer than ten characters.',
        content: '# Markdown content longer than ten characters.',
        externalUrl: 'javascript:alert(1)',
        linkedRequestIds: [],
      }).success
    ).toBe(false);

    expect(
      updateVisionConfigSchema.safeParse({
        visionStatement: 'A clear Vitara vision statement.',
        missionSummary: 'A clear Vitara mission summary.',
        quarterLabel: 'Q1 2027',
        topPriorities: SEED_VISION.topPriorities,
        documentTitle: 'Charter.md',
        documentContent: '# Charter content longer than ten characters.',
        externalDocUrl: 'http://insecure.example.com',
      }).success
    ).toBe(false);
  });

  it('enforces strict Firestore doc ID regex on requestId and PRD IDs', () => {
    expect(DOC_ID_REGEX.test('seed-req-104')).toBe(true);
    expect(DOC_ID_REGEX.test('../meta/counters')).toBe(false);
    expect(DOC_ID_REGEX.test('req/subdoc')).toBe(false);
    expect(DOC_ID_REGEX.test('bad id with spaces')).toBe(false);

    expect(
      declineRequestSchema.safeParse({
        requestId: '../admin/secret',
        reason: 'Detailed valid decline explanation.',
      }).success
    ).toBe(false);

    expect(
      upsertPrdSchema.safeParse({
        id: 'bad/path/id',
        code: 'PRD-010',
        title: 'Test PRD Specification',
        ownerTeam: 'Ops',
        status: 'Draft',
        summary: 'A summary longer than ten characters.',
        content: '# Markdown content longer than ten characters.',
        externalUrl: null,
        linkedRequestIds: [],
      }).success
    ).toBe(false);
  });

  it('requires timingLabel for provisional/committed updates and reason for declines', () => {
    expect(
      updateRequestSchema.safeParse({
        requestId: 'req-1',
        status: 'Planned',
        timingType: 'committed',
        timingLabel: null,
        timingEndDate: '2027-01-15',
        nextReview: null,
        priority: 'P1',
        roadmapLink: null,
        complianceCheck: false,
        complianceNote: null,
        visibility: 'team',
        reason: 'Scheduled for January',
      }).success
    ).toBe(false);

    expect(
      declineRequestSchema.safeParse({
        requestId: 'req-1',
        reason: 'No',
      }).success
    ).toBe(false);
  });

  it('requires DecisionFramework criteria weights to sum to 100', () => {
    expect(
      updateDecisionFrameworkSchema.safeParse({
        name: 'Test Matrix',
        description: 'Testing weight sum enforcement',
        sprintCapacityPoints: 30,
        criteria: [
          {
            id: 'c1',
            name: 'Vision',
            weight: 40,
            description: 'Alignment check',
            scaleGuide: '0-100',
          },
          {
            id: 'c2',
            name: 'Impact',
            weight: 40,
            description: 'Operational impact',
            scaleGuide: '0-100',
          },
        ],
      }).success
    ).toBe(false);
  });

  it('requires a reason (>=5 chars) when flagging a unit concern, while allowing null note for confirm', () => {
    expect(
      respondUnitImpactSchema.safeParse({
        requestId: 'seed-req-104',
        unit: 'Finance',
        decision: 'flagged',
        note: null,
      }).success
    ).toBe(false);

    expect(
      respondUnitImpactSchema.safeParse({
        requestId: 'seed-req-104',
        unit: 'Finance',
        decision: 'flagged',
        note: 'bad',
      }).success
    ).toBe(false);

    expect(
      respondUnitImpactSchema.safeParse({
        requestId: 'seed-req-104',
        unit: 'Finance',
        decision: 'flagged',
        note: 'Requires dual approval before stock adjustment.',
      }).success
    ).toBe(true);

    expect(
      respondUnitImpactSchema.safeParse({
        requestId: 'seed-req-104',
        unit: 'Finance',
        decision: 'confirmed',
        note: null,
      }).success
    ).toBe(true);
  });
});

describe('sanitizeCsvCell', () => {
  it('neutralizes CSV formula injection prefixes and escapes inner quotes', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+1+2')).toBe(`"'+1+2"`);
    expect(sanitizeCsvCell('-2+3')).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe(`"'@SUM(A1:A2)"`);
    expect(sanitizeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell('Normal "quoted" text')).toBe(
      `"Normal ""quoted"" text"`
    );
  });
});

describe('sanitizeSpreadsheetValue', () => {
  it('neutralizes formula prefixes for Excel cells while keeping clean values intact', () => {
    expect(sanitizeSpreadsheetValue('=HYPERLINK("https://evil.com")')).toBe(
      `'=HYPERLINK("https://evil.com")`
    );
    expect(sanitizeSpreadsheetValue('+SUM(A1)')).toBe(`'+SUM(A1)`);
    expect(sanitizeSpreadsheetValue('-10')).toBe(`'-10`);
    expect(sanitizeSpreadsheetValue('@cmd')).toBe(`'@cmd`);
    expect(sanitizeSpreadsheetValue('\t=1')).toBe(`'\t=1`);
    expect(sanitizeSpreadsheetValue('\r=1')).toBe(`'\r=1`);
    expect(sanitizeSpreadsheetValue('Normal Vitara title')).toBe(
      'Normal Vitara title'
    );
  });
});

describe('validateConnectorWebhookUrl SSRF and host rules', () => {
  it('accepts valid HTTPS provider endpoints', () => {
    expect(
      validateConnectorWebhookUrl(
        'https://chat.googleapis.com/v1/spaces/AAA/messages?key=1&token=2',
        'google_chat'
      ).ok
    ).toBe(true);
    expect(
      validateConnectorWebhookUrl(
        'https://hooks.slack.com/services/T000/B000/XXX',
        'slack'
      ).ok
    ).toBe(true);
    expect(
      validateConnectorWebhookUrl(
        'https://vitara.webhook.office.com/webhookb2/abc/IncomingWebhook/def/ghi',
        'microsoft_teams'
      ).ok
    ).toBe(true);
    expect(
      validateConnectorWebhookUrl(
        'https://script.google.com/macros/s/AKfycb123/exec',
        'google_sheets'
      ).ok
    ).toBe(true);
    expect(
      validateConnectorWebhookUrl(
        'https://hooks.zapier.com/hooks/catch/123456/abcdef/',
        'generic_webhook'
      ).ok
    ).toBe(true);
  });

  it('rejects non-HTTPS, loopback, link-local metadata, private IPs, and mismatched provider hosts', () => {
    expect(
      validateConnectorWebhookUrl(
        'http://chat.googleapis.com/v1/spaces/AAA/messages',
        'google_chat'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://localhost:8443/hook',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://127.0.0.1/hook',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://169.254.169.254/latest/meta-data/',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://10.0.0.1/internal',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://192.168.1.1/admin',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://172.16.0.1/admin',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl('https://[::1]/hook', 'generic_webhook').ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://metadata.google.internal/computeMetadata/v1/',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://printer.local/hook',
        'generic_webhook'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl(
        'https://evil.example.com/webhook',
        'google_chat'
      ).ok
    ).toBe(false);
    expect(
      validateConnectorWebhookUrl('https://evil.example.com/webhook', 'slack')
        .ok
    ).toBe(false);
  });
});

describe('AI, connector, Google Docs, and Excel bulk import schemas', () => {
  it('validates configureAiSettingsSchema and upsertConnectorSchema', () => {
    expect(
      configureAiSettingsSchema.safeParse({
        backend: 'firebase_vertex_ai',
        model: 'gemini-2.5-flash',
        autoScoreOnSubmit: true,
        autoDetectImpactedUnits: true,
        autoFlagCompliance: true,
        autoWeeklyDigest: true,
      }).success
    ).toBe(true);

    expect(
      configureAiSettingsSchema.safeParse({
        backend: 'firebase_vertex_ai',
        model: 'gemini-1.5-pro',
        autoScoreOnSubmit: true,
        autoDetectImpactedUnits: true,
        autoFlagCompliance: true,
        autoWeeklyDigest: true,
      }).success
    ).toBe(false);

    expect(
      upsertConnectorSchema.safeParse({
        provider: 'google_chat',
        name: 'Product Ops Room',
        enabled: true,
        webhookUrl: 'https://chat.googleapis.com/v1/spaces/AAA/messages',
        events: ['request.created', 'unit.impact_requested'],
        signingSecret: null,
        teamFilter: 'ALL',
      }).success
    ).toBe(true);
  });

  it('validates importGoogleDocSchema URL format and strict fields', () => {
    expect(
      importGoogleDocSchema.safeParse({
        docUrl:
          'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
        target: 'vision',
      }).success
    ).toBe(true);

    expect(
      importGoogleDocSchema.safeParse({
        docUrl: 'https://example.com/not-a-google-doc',
        target: 'vision',
      }).success
    ).toBe(false);

    expect(
      importGoogleDocSchema.safeParse({
        docUrl:
          'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
        target: 'prd',
        extraField: 'nope',
      }).success
    ).toBe(false);
  });

  it('validates bulkImportRequestsSchema row count bounds', () => {
    const validRow = {
      title: 'Excel bulk warehouse QR scan check',
      problem: 'Warehouse officers need instant QR scan validation on stock receipts.',
      team: 'Logistics' as const,
      requesterName: 'Michael Kyei',
      priority: 'Requester scored P1' as const,
      visibility: 'team' as const,
    };

    expect(
      bulkImportRequestsSchema.safeParse({ rows: [validRow] }).success
    ).toBe(true);
    expect(
      bulkImportRequestsSchema.safeParse({ rows: [] }).success
    ).toBe(false);
    expect(
      bulkImportRequestsSchema.safeParse({
        rows: Array.from({ length: 51 }, () => validRow),
      }).success
    ).toBe(false);
  });
});

describe('tutorial slides and role-based onboarding checklists', () => {
  it('defines 6 unique tutorial slides with guidance for every role', () => {
    expect(TUTORIAL_SLIDES).toHaveLength(6);
    const ids = new Set(TUTORIAL_SLIDES.map((s) => s.id));
    expect(ids.size).toBe(6);

    for (const slide of TUTORIAL_SLIDES) {
      for (const role of USER_ROLES) {
        expect(slide.roleTips[role].trim().length).toBeGreaterThan(10);
      }
    }
  });

  it('defines 4 unique onboarding checklist steps for every role and tracks progress accurately', () => {
    for (const role of USER_ROLES) {
      const steps = getOnboardingChecklist(role);
      expect(steps).toHaveLength(4);
      expect(new Set(steps.map((s) => s.id)).size).toBe(4);
    }

    const empSteps = getOnboardingChecklist('employee');
    let state = DEFAULT_ONBOARDING_STATE;

    // Step from another role should not count toward employee progress
    state = markChecklistStepDone(state, 'sa_users');
    expect(computeOnboardingProgress('employee', state.completedStepIds)).toEqual({
      completed: 0,
      total: 4,
      percent: 0,
      allDone: false,
    });

    // Idempotent step marking
    state = markChecklistStepDone(state, empSteps[0].id);
    const afterRepeat = markChecklistStepDone(state, empSteps[0].id);
    expect(afterRepeat).toBe(state);
    expect(computeOnboardingProgress('employee', state.completedStepIds)).toEqual({
      completed: 1,
      total: 4,
      percent: 25,
      allDone: false,
    });

    // Toggle adds then removes cleanly
    state = toggleChecklistStep(state, empSteps[1].id);
    expect(computeOnboardingProgress('employee', state.completedStepIds).completed).toBe(2);
    state = toggleChecklistStep(state, empSteps[1].id);
    expect(computeOnboardingProgress('employee', state.completedStepIds).completed).toBe(1);

    // Complete all 4 steps
    for (const step of empSteps) {
      state = markChecklistStepDone(state, step.id);
    }
    expect(computeOnboardingProgress('employee', state.completedStepIds)).toEqual({
      completed: 4,
      total: 4,
      percent: 100,
      allDone: true,
    });
  });
});

describe('granular portal permissions and TreeSyt field issues analytics', () => {
  it('enforces hasPortalPermission and setUserRoleSchema permission validation', () => {
    expect(hasPortalPermission('admin', [], 'view_field_issues')).toBe(true);
    expect(hasPortalPermission('super_admin', [], 'view_ai_tools')).toBe(true);
    expect(hasPortalPermission('employee', [], 'view_field_issues')).toBe(false);
    expect(
      hasPortalPermission('unit_lead', ['view_vision', 'view_field_issues'], 'view_field_issues')
    ).toBe(true);
    expect(
      hasPortalPermission('unit_lead', ['view_vision'], 'promote_field_issues')
    ).toBe(false);

    expect(
      setUserRoleSchema.safeParse({
        email: 'lead@vitara.ag',
        role: 'unit_lead',
        unit: 'Logistics',
        permissions: ['view_field_issues', 'promote_field_issues'],
      }).success
    ).toBe(true);

    expect(
      setUserRoleSchema.safeParse({
        email: 'lead@vitara.ag',
        role: 'employee',
        permissions: ['not_a_valid_perm'],
      }).success
    ).toBe(false);
  });

  it('normalizes TreeSyt endpoint URLs and computes Storage + cluster analytics', () => {
    expect(
      normalizeEndpointPath(
        'https://api.treesyt.ag/api/v1/inventory/bags/48921/sync?retry=1'
      )
    ).toBe('/api/v1/inventory/bags/:id/sync');
    expect(
      normalizeEndpointPath(
        '/api/v1/farmers/550e8400-e29b-41d4-a716-446655440000/photos'
      )
    ).toBe('/api/v1/farmers/:id/photos');
    expect(formatBytes(1572864)).toBe('1.50 MB');

    const report = buildSandboxIssuesReport('default', 30);
    expect(report.kpis.totalUserReports).toBe(8);
    expect(report.kpis.totalNetworkErrors).toBe(9);
    expect(report.kpis.criticalNetwork5xx).toBe(5);
    expect(report.kpis.missingStorageRefs).toBe(1);
    expect(report.kpis.totalStorageFiles).toBe(7);
    expect(report.topEndpoints[0].endpoint).toBe(
      '/api/v1/inventory/bags/:id/sync'
    );
    expect(report.clusters.length).toBeGreaterThanOrEqual(3);
    expect(report.clusters[0].draftRequestTitle.length).toBeGreaterThan(5);
    expect(report.clusters[0].draftRequestProblem.length).toBeGreaterThan(20);

    expect(
      analyzeReportedIssuesSchema.safeParse({
        env: 'production',
        days: 30,
        limit: 100,
        includeStorageAudit: true,
      }).success
    ).toBe(true);
    expect(
      analyzeReportedIssuesSchema.safeParse({
        env: 'production',
        days: 999,
      }).success
    ).toBe(false);
  });
});
