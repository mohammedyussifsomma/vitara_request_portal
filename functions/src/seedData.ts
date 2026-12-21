import { computeDeterministicAlignment } from './aiEngine';
import type { TeamName } from './schemas';

export const SEED_VISION_DOC = {
  visionStatement:
    'Build one trusted, audit-ready operational backbone in TreeSyt so every bag, disbursement, and donor commitment is traceable in real time without spreadsheet reconciliation.',
  missionSummary:
    'Eliminate manual cross-tool reconciliations across Logistics, Finance, Ops, and BD while enforcing strict Vitara data-handling and compliance safeguards.',
  quarterLabel: 'Q1 2027 Focus',
  topPriorities: [
    {
      id: 'vp-1',
      title: 'End-to-End TreeSyt Inventory Integrity',
      description:
        'Unify sourcing, bag-level QR tracking, warehouse inbound, transfers, and stock balances inside TreeSyt.',
      ownerTeam: 'Logistics' as TeamName,
      weight: 35,
      keywords: [
        'inventory',
        'treesyt',
        'bag',
        'qr',
        'warehouse',
        'stock',
        'inbound',
        'transfer',
        'pre',
      ],
    },
    {
      id: 'vp-2',
      title: 'Finance & Commission Reconciliation Accuracy',
      description:
        'Automate PRE exports, multi-stage approvals, and farmer payout receipts so Finance closes without manual spreadsheet stitching.',
      ownerTeam: 'Finance' as TeamName,
      weight: 30,
      keywords: [
        'reconciliation',
        'finance',
        'commission',
        'payout',
        'sms',
        'aggregator',
        'export',
        'approval',
        'pre',
      ],
    },
    {
      id: 'vp-3',
      title: 'Donor & Compliance-Grade Field Traceability',
      description:
        'Deliver auditable farmer card tracking and conservation reporting while protecting PII under Vitara data-handling rules.',
      ownerTeam: 'BD' as TeamName,
      weight: 20,
      keywords: [
        'donor',
        'nfc',
        'farmer card',
        'faa',
        'green tracker',
        'conservation',
        'compliance',
        'audit',
      ],
    },
    {
      id: 'vp-4',
      title: 'Offline-First Field Agent Reliability',
      description:
        'Keep mobile capture resilient in low-connectivity zones with retry queues and strict handover gates.',
      ownerTeam: 'Ops' as TeamName,
      weight: 15,
      keywords: [
        'offline',
        'mobile',
        'sync',
        'retry',
        'photo',
        'handover',
        'agent',
        'purchase request',
      ],
    },
  ],
  documentTitle: 'Vitara 2026–2027 Product Vision & Priority Charter.md',
  documentContent: `# Vitara Product Vision Charter (2026–2027)

## North Star
One single source of truth in TreeSyt from farm-gate purchase request to warehouse dispatch and finance settlement.

## Ranked Priority Pillars
1. **Inventory Integrity (35%)** — Bag-level QR traceability, Inventory Officer PRE ownership, and live warehouse stock balances.
2. **Finance Reconciliation (30%)** — Complete PRE exports, sequential Logistics → Finance → Head of Finance Ops approvals, and farmer payout SMS confirmation.
3. **Donor & Compliance Traceability (20%)** — FAA NFC farmer card tracking ahead of 31 Jan deadline, Green Tracker metrics, zero unmasked PII exports.
4. **Offline Field Reliability (15%)** — Durable offline photo sync queues and purchase-request handover gates.`,
  externalDocUrl: null,
  updatedAt: '2026-12-10T09:00:00Z',
  updatedBy: 'Mohammed Yussif',
};

export const SEED_FRAMEWORK_DOC = {
  name: 'Vitara Sprint & Roadmap Scoring Matrix',
  description:
    'Weighted 100-point rubric used during weekly triage and quarterly sprint planning to rank competing requests transparently.',
  sprintCapacityPoints: 40,
  criteria: [
    {
      id: 'crit-vision',
      name: 'Vision & Priority Alignment',
      weight: 35,
      description: 'Direct contribution to Vitara quarterly Top Priorities.',
      scaleGuide: '90+ Core pillar · 60 Supports pillar · 25 Tangential',
    },
    {
      id: 'crit-impact',
      name: 'Operational Impact & Urgency',
      weight: 25,
      description:
        'Reduction in manual reconciliation, revenue risk, or donor deadlines.',
      scaleGuide:
        '90+ Hard deadline / blocker · 60 High time savings · 30 Nice-to-have',
    },
    {
      id: 'crit-effort',
      name: 'Implementation Feasibility',
      weight: 15,
      description:
        'Inverse complexity — bounded, low-risk changes score higher.',
      scaleGuide:
        '85 Small / reuses existing module · 50 Moderate · 30 Multi-sprint programme',
    },
    {
      id: 'crit-compliance',
      name: 'Compliance & Data-Handling Safety',
      weight: 15,
      description: 'Adherence to Vitara PII, stock audit, and approval controls.',
      scaleGuide: '90 Clean · 50 Needs compliance gate · <20 Violates policy',
    },
    {
      id: 'crit-clarity',
      name: 'Problem Clarity & Readiness',
      weight: 10,
      description:
        'Clear problem statement, named owner, and agreed acceptance criteria.',
      scaleGuide: '90 Ready to build · 50 Needs scoping questions answered',
    },
  ],
  updatedAt: '2026-12-10T09:00:00Z',
  updatedBy: 'Mohammed Yussif',
};

export const SEED_ROADMAP_ITEMS = [
  {
    id: 'rm-l1',
    code: 'L1',
    title: 'Complete inventory management system in TreeSyt',
    quarter: 'Q4 2026',
    pillar: 'End-to-End TreeSyt Inventory Integrity',
    ownerTeam: 'Logistics' as TeamName,
    status: 'In Progress',
    description:
      'Bag-level QR tracking, inbound confirmation, warehouse transfers, and finance reconciliation.',
    sourceDoc: 'Q4 2026 Roadmap Workbook',
    linkedRequestIds: ['seed-l1'],
    updatedAt: '2026-10-02T10:30:00Z',
  },
  {
    id: 'rm-o5',
    code: 'O5',
    title: 'Purchase request handover gate before new requests',
    quarter: 'Q4 2026',
    pillar: 'Offline-First Field Agent Reliability',
    ownerTeam: 'Ops' as TeamName,
    status: 'In Progress',
    description:
      'Block overlapping agent purchase requests until prior goods are confirmed inbound.',
    sourceDoc: 'Q4 2026 Roadmap Workbook',
    linkedRequestIds: ['seed-o5'],
    updatedAt: '2026-10-02T10:15:00Z',
  },
  {
    id: 'rm-f11',
    code: 'F11',
    title: 'HR commissions reporting & PRE reconciliation export',
    quarter: 'Q1 2027',
    pillar: 'Finance & Commission Reconciliation Accuracy',
    ownerTeam: 'Finance' as TeamName,
    status: 'Planned',
    description:
      'Full TreeSyt PRE data export supporting commission calculations and finance reconciliation.',
    sourceDoc: 'December Product Triage',
    linkedRequestIds: ['seed-req-015'],
    updatedAt: '2026-12-09T14:20:00Z',
  },
  {
    id: 'rm-f14',
    code: 'F14',
    title: 'Automated farmer disbursement SMS receipts',
    quarter: 'Q1 2027',
    pillar: 'Finance & Commission Reconciliation Accuracy',
    ownerTeam: 'Finance' as TeamName,
    status: 'Committed',
    description:
      'Send verified SMS payout confirmations immediately upon mobile money disbursement.',
    sourceDoc: 'Q1 2027 Planning Lock',
    linkedRequestIds: ['seed-req-012'],
    updatedAt: '2026-12-16T16:45:00Z',
  },
  {
    id: 'rm-bd04',
    code: 'BD-04',
    title: 'FAA NFC farmer card assignment tracking',
    quarter: 'Q1 2027',
    pillar: 'Donor & Compliance-Grade Field Traceability',
    ownerTeam: 'BD' as TeamName,
    status: 'Planned',
    description:
      'Track NFC card issuance on farmer profiles ahead of the 31 Jan donor milestone.',
    sourceDoc: 'December Product Triage',
    linkedRequestIds: ['seed-req-014'],
    updatedAt: '2026-12-09T13:50:00Z',
  },
];

export const SEED_PRDS = [
  {
    id: 'prd-001',
    code: 'PRD-001',
    title: 'TreeSyt End-to-End Inventory & Bag QR Architecture',
    ownerTeam: 'Logistics' as TeamName,
    status: 'In Review',
    summary:
      'Unified bag-level QR lifecycle from farm-gate sourcing through warehouse inbound, inter-warehouse transfers, and finance reconciliation.',
    content:
      '# PRD-001: TreeSyt End-to-End Inventory\n\n## Scope\n- Bag-level QR registration at sourcing\n- Mandatory Inventory Officer confirmation on warehouse inbound\n- Dual-approval workflow for inter-warehouse transfers and stock adjustments',
    externalUrl: null,
    linkedRequestIds: ['seed-l1', 'seed-l13', 'seed-l7', 'seed-req-004'],
    updatedAt: '2026-12-08T11:00:00Z',
    updatedBy: 'Product Lead',
  },
  {
    id: 'prd-002',
    code: 'PRD-002',
    title: 'VitaraRequestPortal & Honest Timing Standard',
    ownerTeam: 'Product Committee' as TeamName,
    status: 'Approved',
    summary:
      'Self-service request tracker distinguishing provisional estimates from committed dates, logging change reasons, and alerting unit leads.',
    content:
      '# PRD-002: Request Tracking Tool\n\n## Timing Honesty\nProvisional windows use dashed pills; committed dates are explicitly marked; unestimated requests carry a Next Review cycle.',
    externalUrl: null,
    linkedRequestIds: ['seed-req-104'],
    updatedAt: '2026-12-21T09:30:00Z',
    updatedBy: 'Mohammed Yussif',
  },
  {
    id: 'prd-003',
    code: 'PRD-003',
    title: 'Aggregator PRE Multi-Stage Approval & Export Spec',
    ownerTeam: 'Finance' as TeamName,
    status: 'Approved',
    summary:
      'Sequential Logistics → Finance Officer → Head of Finance Ops sign-off flow plus full PRE data export for HR commissions.',
    content:
      '# PRD-003: Aggregator PRE Approvals & Export\n\n## Approval Chain\n1. Logistics Officer verifies physical receipt.\n2. Finance Officer reconciles aggregator rate & weight.\n3. Head of Finance Ops releases payment.',
    externalUrl: null,
    linkedRequestIds: ['seed-f6', 'seed-req-015'],
    updatedAt: '2026-12-09T14:30:00Z',
    updatedBy: 'Senyo Dordzi',
  },
];

export function buildSeedRequestsWithScores() {
  const base: Array<{
    id: string;
    displayId: string;
    title: string;
    problem: string;
    team: TeamName;
    requesterUid: string;
    requesterName: string;
    source: string;
    status: string;
    priority: string;
    roadmapLink: string | null;
    timingType: string;
    timingLabel: string | null;
    timingEndDate: string | null;
    nextReview: string | null;
    complianceCheck: boolean;
    complianceNote: string | null;
    visibility: 'team' | 'restricted';
    latestUpdate: string;
    latestUpdateAt: string;
    latestUpdateBy: string;
    createdAt: string;
    updatedAt: string;
    impactedUnitNames: TeamName[];
    linkedPrdIds: string[];
    linkedRoadmapId: string | null;
  }> = [
    {
      id: 'seed-l1',
      displayId: 'L1',
      title:
        'End-to-end inventory management in TreeSyt (bag-level QR, balances, transfers, reconciliation)',
      problem:
        "Vitara's inventory process is currently split across TreeSyt, Google Sheets, and finance reporting tools. This creates manual data entry, duplicate records, mismatches between outbound and inbound stock movements, unclear stock ownership by agent, and limited real-time visibility of stock by warehouse, commodity, agent, and bag.",
      team: 'Logistics',
      requesterUid: 'seed-joost',
      requesterName: 'Joost Westerhout',
      source: 'Team request form',
      status: 'In progress',
      priority: 'Requester scored P1',
      roadmapLink: 'L1 · Complete inventory management system in TreeSyt',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      complianceCheck: true,
      complianceNote:
        'Review: A large inventory programme that also asks for stock adjustments and transfers between warehouses. Only those parts are a concern.',
      visibility: 'team',
      latestUpdate:
        'Work has started according to the Q4 roadmap workbook (2 Oct 2026).',
      latestUpdateAt: '2026-10-02T10:30:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-04-30T09:00:00Z',
      updatedAt: '2026-10-02T10:30:00Z',
      impactedUnitNames: ['Logistics', 'Finance', 'Ops'],
      linkedPrdIds: ['prd-001'],
      linkedRoadmapId: 'rm-l1',
    },
    {
      id: 'seed-l13',
      displayId: 'L13',
      title: 'PREs under inventory submitted by Inventory Officers, not agents',
      problem:
        'PREs under inventory should be submitted by Inventory Officers (Warehouse officers) instead of agents. The reason is that PREs submitted at this stage covers for activities post stock receipt at the warehouse.',
      team: 'Logistics',
      requesterUid: 'seed-michael',
      requesterName: 'Michael Kyei',
      source: 'Team request form',
      status: 'Planned',
      priority: 'Requester scored P1',
      roadmapLink:
        'L01 · PREs under inventory should be submitted by Inventory Officers',
      timingType: 'provisional',
      timingLabel: 'Sprint S3, 2 Nov 2026 to 13 Nov 2026',
      timingEndDate: '2026-11-13',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Scheduled in sprint S3 in the Q4 roadmap workbook (2 Oct 2026). Not re-confirmed since.',
      latestUpdateAt: '2026-10-02T09:45:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-09-29T08:30:00Z',
      updatedAt: '2026-10-02T09:45:00Z',
      impactedUnitNames: ['Logistics', 'Finance'],
      linkedPrdIds: ['prd-001'],
      linkedRoadmapId: null,
    },
    {
      id: 'seed-req-015',
      displayId: 'REQ-015',
      title: 'PRE Data Export for Commission and Reconciliation Reporting',
      problem:
        'Add a PRE data export, similar to the existing Sourcing Data export, so users can download full details of PREs recorded on TreeSyt for commission calculations and payment reconciliation.',
      team: 'Finance',
      requesterUid: 'seed-senyo',
      requesterName: 'Senyo Dordzi',
      source: 'December request register',
      status: 'Under review',
      priority: 'Do now (proposed)',
      roadmapLink:
        'Roadmap F11 (HR commissions reporting) and the reconciliation items',
      timingType: 'provisional',
      timingLabel: 'Proposed: next sprint (from 14 Dec 2026)',
      timingEndDate: '2026-12-28',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        "Prioritised as 'Do now' on 9 Dec 2026 (proposal, not yet confirmed by the product team). Copies an existing export, small and low risk.",
      latestUpdateAt: '2026-12-09T14:20:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-12-08T10:15:00Z',
      updatedAt: '2026-12-09T14:20:00Z',
      impactedUnitNames: ['Finance', 'Engineering'],
      linkedPrdIds: ['prd-003'],
      linkedRoadmapId: 'rm-f11',
    },
    {
      id: 'seed-req-014',
      displayId: 'REQ-014',
      title: 'FAA NFC Farmer Card Assignment Tracking',
      problem:
        "A donor-funded project's central tool needs NFC farmer card assignment tracking ahead of the 31 Jan reporting deadline so field teams can trace issued cards directly on farmer profiles.",
      team: 'BD',
      requesterUid: 'seed-abena',
      requesterName: 'Abena Siaw Kyeremeh',
      source: 'December request register',
      status: 'Under review',
      priority: 'Do next (proposed)',
      roadmapLink: 'BD-04 · FAA NFC farmer card assignment tracking',
      timingType: 'provisional',
      timingLabel: 'Proposed: January 2027',
      timingEndDate: '2027-01-31',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        "Prioritised as 'Do next' on 9 Dec 2026 (proposal, not yet confirmed by the product team). Donor deadline is 31 Jan.",
      latestUpdateAt: '2026-12-09T13:50:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-12-01T11:00:00Z',
      updatedAt: '2026-12-09T13:50:00Z',
      impactedUnitNames: ['BD', 'Ops'],
      linkedPrdIds: [],
      linkedRoadmapId: 'rm-bd04',
    },
    {
      id: 'seed-req-104',
      displayId: 'REQ-104',
      title: 'Improve inventory reconciliation across TreeSyt and Finance sheets',
      problem:
        'Staff reconcile inventory manually across two sources every week, resulting in delayed month-end close and recurring follow-ups with the product team.',
      team: 'Ops',
      requesterUid: 'seed-ops',
      requesterName: 'Ama Boateng',
      source: 'Google Form',
      status: 'Backlog',
      priority: 'Not yet assigned',
      roadmapLink: null,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'January planning cycle',
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Not selected for the current quarter; remains in the backlog pending January planning.',
      latestUpdateAt: '2026-12-12T11:30:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-11-18T09:15:00Z',
      updatedAt: '2026-12-12T11:30:00Z',
      impactedUnitNames: ['Ops', 'Finance'],
      linkedPrdIds: ['prd-002'],
      linkedRoadmapId: null,
    },
    {
      id: 'seed-req-012',
      displayId: 'REQ-012',
      title: 'Automated farmer payout SMS receipts',
      problem:
        'Farmers ask field officers for payment confirmation slips after mobile money disbursements. Automated SMS receipts will provide an immediate, auditable confirmation.',
      team: 'Finance',
      requesterUid: 'seed-senyo',
      requesterName: 'Senyo Dordzi',
      source: 'Q1 planning lock',
      status: 'Planned',
      priority: 'P1 · Committed Q1',
      roadmapLink: 'F14 · Farmer disbursement transparency',
      timingType: 'committed',
      timingLabel: '15 Jan 2027',
      timingEndDate: '2027-01-15',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Committed for release on 15 Jan 2027 following SMS gateway sign-off.',
      latestUpdateAt: '2026-12-16T16:45:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-12-16T16:45:00Z',
      impactedUnitNames: ['Finance'],
      linkedPrdIds: [],
      linkedRoadmapId: 'rm-f14',
    },
    {
      id: 'seed-req-009',
      displayId: 'REQ-009',
      title: 'Export farmer personal ID scans to external partner Google Sheet',
      problem:
        'Partner coordinator asked for a bulk scheduled sync of farmer national ID images into a shared external spreadsheet for rapid spot-checking.',
      team: 'BD',
      requesterUid: 'seed-abena',
      requesterName: 'Abena Siaw Kyeremeh',
      source: 'Google Form',
      status: 'Declined',
      priority: 'Not yet assigned',
      roadmapLink: null,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      complianceCheck: true,
      complianceNote:
        'Declined under Vitara data-handling rules: raw farmer ID documents cannot be exported to external spreadsheets.',
      visibility: 'team',
      latestUpdate:
        'Declined: Cannot proceed under Vitara data-handling rules; raw ID imagery cannot leave controlled storage.',
      latestUpdateAt: '2026-12-14T15:30:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-12-04T09:00:00Z',
      updatedAt: '2026-12-14T15:30:00Z',
      impactedUnitNames: ['BD'],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    },
    {
      id: 'seed-req-007',
      displayId: 'REQ-007',
      title: 'Duplicate manual warehouse tally CSV report',
      problem:
        'Ops coordinators needed a weekly CSV tally of warehouse dispatches broken down by shift supervisor.',
      team: 'Ops',
      requesterUid: 'seed-ops',
      requesterName: 'Ama Boateng',
      source: 'Team request form',
      status: 'Withdrawn',
      priority: 'Requester scored P3',
      roadmapLink: null,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Withdrawn by requester: Team resolved this using the existing TreeSyt Sourcing Data export filter.',
      latestUpdateAt: '2026-12-15T11:05:00Z',
      latestUpdateBy: 'Ama Boateng',
      createdAt: '2026-11-28T10:30:00Z',
      updatedAt: '2026-12-15T11:05:00Z',
      impactedUnitNames: [],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    },
    {
      id: 'seed-req-004',
      displayId: 'REQ-004',
      title: 'Bag-level QR code scanner validation on inbound',
      problem:
        'Warehouse officers needed instant QR validation on inbound arrival to prevent scanning the same bag tag across two separate receipts.',
      team: 'Logistics',
      requesterUid: 'seed-michael',
      requesterName: 'Michael Kyei',
      source: 'Q4 roadmap',
      status: 'Done',
      priority: 'P1',
      roadmapLink: 'L02 · Inbound QR deduplication',
      timingType: 'committed',
      timingLabel: 'Shipped 10 Dec 2026',
      timingEndDate: '2026-12-10',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Deployed to production mobile app v2.14 and verified across 3 warehouses.',
      latestUpdateAt: '2026-12-10T17:00:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-09-15T08:00:00Z',
      updatedAt: '2026-12-10T17:00:00Z',
      impactedUnitNames: ['Logistics'],
      linkedPrdIds: ['prd-001'],
      linkedRoadmapId: null,
    },
  ];

  return base.map((item) => ({
    ...item,
    watchers: [] as string[],
    impactedUnits: item.impactedUnitNames.map((unit) => ({
      unit,
      status: 'pending' as const,
      leadName: null,
      leadUid: null,
      note: null,
      updatedAt: null,
    })),
    aiAssessment: computeDeterministicAlignment(
      {
        title: item.title,
        problem: item.problem,
        team: item.team,
        priority: item.priority,
        requestedImpactedUnits: item.impactedUnitNames,
      },
      SEED_VISION_DOC,
      SEED_ROADMAP_ITEMS,
      SEED_FRAMEWORK_DOC
    ),
  }));
}
