import { describe, expect, it } from 'vitest';
import { computeDeterministicAlignment } from '../aiScoring';
import { parseRoadmapText } from '../roadmapParser';
import { SEED_FRAMEWORK, SEED_ROADMAP, SEED_VISION } from '../seedData';
import { computeNeedsUpdate } from '../staleness';
import {
  createRequestSchema,
  declineRequestSchema,
  updateDecisionFrameworkSchema,
  updateRequestSchema,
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
});

describe('parseRoadmapText', () => {
  it('parses markdown headings and bulleted items', () => {
    const md = `## Q1 2027\n- [RM-20] Bag Weight Audit | Logistics | Planned | Detect outlier weights\n## Q2 2027\n- [RM-21] Carbon Dashboard | Conservation | Exploring | Monthly metrics`;
    const items = parseRoadmapText(md, 'Roadmap.md');
    expect(items).toHaveLength(2);
    expect(items[0].code).toBe('RM-20');
    expect(items[0].quarter).toBe('Q1 2027');
    expect(items[0].ownerTeam).toBe('Logistics');
    expect(items[1].quarter).toBe('Q2 2027');
    expect(items[1].ownerTeam).toBe('Conservation');
  });

  it('parses CSV roadmap exports', () => {
    const csv = `code,title,quarter,team,status,pillar,description\nF19,Commission Batch Export,Q1 2027,Finance,Committed,Finance Reconciliation,Automated batch sign-off`;
    const items = parseRoadmapText(csv, 'roadmap.csv');
    expect(items).toHaveLength(1);
    expect(items[0].code).toBe('F19');
    expect(items[0].status).toBe('Committed');
    expect(items[0].ownerTeam).toBe('Finance');
  });
});

describe('strict Zod validation schemas', () => {
  it('rejects unknown fields on createRequestSchema', () => {
    const res = createRequestSchema.safeParse({
      title: 'Valid title here',
      problem: 'Detailed problem description over ten characters.',
      team: 'Ops',
      rtRole: 'super_admin',
    });
    expect(res.success).toBe(false);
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
});
