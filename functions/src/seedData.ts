import { computeDeterministicAlignment } from './aiEngine';
import type { TeamName, UserRole } from './schemas';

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
        'Deliver auditable farmer card tracking and conservation reporting while protecting personal details under Vitara data-handling rules.',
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
3. **Donor & Compliance Traceability (20%)** — FAA NFC farmer card tracking ahead of 31 Jan deadline, Green Tracker metrics, zero unmasked personal-detail exports.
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
      description: 'Adherence to Vitara personal-details, stock audit, and approval controls.',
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
    id: 'rm-l13',
    code: 'L01',
    title: 'PREs under inventory submitted by Inventory Officers',
    quarter: 'Q4 2026',
    pillar: 'End-to-End TreeSyt Inventory Integrity',
    ownerTeam: 'Logistics' as TeamName,
    status: 'Planned',
    description:
      'Shift post-receipt inventory PRE submission from agents to Warehouse Inventory Officers.',
    sourceDoc: 'Q4 2026 Roadmap Workbook',
    linkedRequestIds: ['seed-l13'],
    updatedAt: '2026-10-02T09:45:00Z',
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
  {
    id: 'rm-ops09',
    code: 'OPS-09',
    title: 'Offline field photo sync retry queue',
    quarter: 'Q1 2027',
    pillar: 'Offline-First Field Agent Reliability',
    ownerTeam: 'Ops' as TeamName,
    status: 'Exploring',
    description:
      'Resilient background upload queue for inspection photos in low-connectivity zones.',
    sourceDoc: 'Q1 2027 Candidate Backlog',
    linkedRequestIds: ['seed-req-011'],
    updatedAt: '2026-12-20T14:10:00Z',
  },
  {
    id: 'rm-l02',
    code: 'L02',
    title: 'Inbound bag-level QR deduplication',
    quarter: 'Q4 2026',
    pillar: 'End-to-End TreeSyt Inventory Integrity',
    ownerTeam: 'Logistics' as TeamName,
    status: 'Shipped',
    description:
      'Prevent duplicate bag tag scans across warehouse inbound receipts.',
    sourceDoc: 'Q4 2026 Roadmap Workbook',
    linkedRequestIds: ['seed-req-004'],
    updatedAt: '2026-12-10T17:00:00Z',
  },
];

export const SEED_PRDS = [
  {
    id: 'prd-001',
    code: 'SPEC-001',
    title: 'TreeSyt End-to-End Inventory & Bag QR Architecture',
    ownerTeam: 'Logistics' as TeamName,
    status: 'In Review',
    summary:
      'Unified bag-level QR lifecycle from farm-gate sourcing through warehouse inbound, inter-warehouse transfers, and finance reconciliation.',
    content:
      '# SPEC-001: TreeSyt End-to-End Inventory\n\n## Scope\n- Bag-level QR registration at sourcing\n- Mandatory Inventory Officer confirmation on warehouse inbound\n- Dual-approval workflow for inter-warehouse transfers and stock adjustments\n\n## Compliance Guardrail\nInter-warehouse adjustments require Finance + Ops Unit Lead sign-off.',
    externalUrl: null,
    linkedRequestIds: ['seed-l1', 'seed-l13', 'seed-l7', 'seed-req-004'],
    updatedAt: '2026-12-08T11:00:00Z',
    updatedBy: 'Product Lead',
  },
  {
    id: 'prd-002',
    code: 'SPEC-002',
    title: 'VitaraRequestPortal & Honest Timing Standard',
    ownerTeam: 'Product Committee' as TeamName,
    status: 'Approved',
    summary:
      'Self-service request tracker distinguishing provisional estimates from committed dates, logging change reasons, and alerting unit leads.',
    content:
      '# SPEC-002: Request Tracking Tool\n\n## Core Questions Answered\n1. Was my request logged?\n2. What is happening with it?\n3. When should I expect it or the next decision about it?\n\n## Timing Honesty\nProvisional windows use dashed pills; committed dates are explicitly marked; unestimated requests carry a Next Review cycle.',
    externalUrl: null,
    linkedRequestIds: ['seed-req-104'],
    updatedAt: '2026-12-21T09:30:00Z',
    updatedBy: 'Mohammed Yussif',
  },
  {
    id: 'prd-003',
    code: 'SPEC-003',
    title: 'Aggregator PRE Multi-Stage Approval & Export Spec',
    ownerTeam: 'Finance' as TeamName,
    status: 'Approved',
    summary:
      'Sequential Logistics → Finance Officer → Head of Finance Ops sign-off flow plus full PRE data export for HR commissions.',
    content:
      '# SPEC-003: Aggregator PRE Approvals & Export\n\n## Approval Chain\n1. Logistics Officer verifies physical receipt.\n2. Finance Officer reconciles aggregator rate & weight.\n3. Head of Finance Ops releases payment.\n\n## Export\nMirrors Sourcing Data export schema with commission breakdown columns.',
    externalUrl: null,
    linkedRequestIds: ['seed-f6', 'seed-req-015'],
    updatedAt: '2026-12-09T14:30:00Z',
    updatedBy: 'Senyo Dordzi',
  },
  {
    id: 'prd-004',
    code: 'SPEC-004',
    title: 'FAA NFC Farmer Card Assignment Tracking',
    ownerTeam: 'BD' as TeamName,
    status: 'Draft',
    summary:
      'Farmer profile extension to record issued NFC card UIDs and replacement history ahead of the 31 Jan donor audit.',
    content:
      '# SPEC-004: FAA NFC Farmer Card Tracking\n\n## Deliverable\n- Attach NFC UID to farmer profile\n- Audit log of lost/reissued cards\n- Donor compliance export without raw national ID scans.',
    externalUrl: null,
    linkedRequestIds: ['seed-req-014'],
    updatedAt: '2026-12-09T13:55:00Z',
    updatedBy: 'Abena Siaw Kyeremeh',
  },
];

export interface SeedHistoryRecord {
  id: string;
  type: 'created' | 'updated' | 'declined' | 'withdrawn' | 'unit_impact' | 'ai_rescored';
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  changes: Array<{ field: string; from: string; to: string }>;
  createdAt: string;
}

export const SEED_HISTORY_MAP: Record<string, SeedHistoryRecord[]> = {
  'seed-l1': [
    {
      id: 'h-l1-2',
      type: 'updated',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason: 'Work has started according to the Q4 roadmap workbook (2 Oct 2026).',
      changes: [
        { field: 'status', from: 'Planned', to: 'In progress' },
        {
          field: 'complianceCheck',
          from: 'Clear',
          to: 'Flagged for stock adjustments & inter-warehouse transfers',
        },
      ],
      createdAt: '2026-10-02T10:30:00Z',
    },
    {
      id: 'h-l1-1',
      type: 'created',
      actorUid: 'seed-joost',
      actorName: 'Joost Westerhout',
      actorRole: 'employee',
      reason: 'Submitted via Team request form',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-04-30T09:00:00Z',
    },
  ],
  'seed-req-104': [
    {
      id: 'h-104-3',
      type: 'updated',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason:
        'Deferred out of December sprint after urgent donor deadline (REQ-014) and finance commission items took priority.',
      changes: [
        {
          field: 'timing',
          from: 'Estimate: Late December 2026',
          to: 'Not estimated',
        },
        { field: 'nextReview', from: '—', to: 'January planning cycle' },
      ],
      createdAt: '2026-12-12T11:30:00Z',
    },
    {
      id: 'h-104-2',
      type: 'updated',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason: 'Accepted into Backlog after Ops walkthrough.',
      changes: [
        { field: 'status', from: 'Under review', to: 'Backlog' },
        {
          field: 'timing',
          from: 'Not estimated',
          to: 'Estimate: Late December 2026',
        },
      ],
      createdAt: '2026-11-25T14:00:00Z',
    },
    {
      id: 'h-104-1',
      type: 'created',
      actorUid: 'seed-ops',
      actorName: 'Ama Boateng',
      actorRole: 'employee',
      reason: 'Submitted via Google Form',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-11-18T09:15:00Z',
    },
  ],
  'seed-req-015': [
    {
      id: 'h-015-2',
      type: 'updated',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason:
        "Prioritised as 'Do now' on 9 Dec 2026 (proposal, not yet confirmed by the product team). Copies an existing export, small and low risk.",
      changes: [
        { field: 'status', from: 'Submitted', to: 'Under review' },
        { field: 'priority', from: 'Not yet assigned', to: 'Do now (proposed)' },
        {
          field: 'timing',
          from: 'Not estimated',
          to: 'Estimate: Proposed: next sprint (from 14 Dec 2026)',
        },
      ],
      createdAt: '2026-12-09T14:20:00Z',
    },
    {
      id: 'h-015-1',
      type: 'created',
      actorUid: 'seed-senyo',
      actorName: 'Senyo Dordzi',
      actorRole: 'employee',
      reason: 'Logged from December request register',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-12-08T10:15:00Z',
    },
  ],
  'seed-req-012': [
    {
      id: 'h-012-2',
      type: 'updated',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason: 'Committed for release on 15 Jan 2027 following SMS gateway sign-off.',
      changes: [
        { field: 'status', from: 'Backlog', to: 'Planned' },
        {
          field: 'timing',
          from: 'Estimate: Q1 2027',
          to: 'Committed: 15 Jan 2027',
        },
      ],
      createdAt: '2026-12-16T16:45:00Z',
    },
    {
      id: 'h-012-1',
      type: 'created',
      actorUid: 'seed-senyo',
      actorName: 'Senyo Dordzi',
      actorRole: 'employee',
      reason: 'Submitted via Q1 planning lock',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-11-10T10:00:00Z',
    },
  ],
  'seed-req-009': [
    {
      id: 'h-009-2',
      type: 'declined',
      actorUid: 'seed-product-admin',
      actorName: 'Product Team',
      actorRole: 'admin',
      reason:
        'Declined: Cannot proceed under Vitara data-handling rules; raw ID imagery cannot leave controlled storage.',
      changes: [
        { field: 'status', from: 'Under review', to: 'Declined' },
        { field: 'complianceCheck', from: 'Clear', to: 'Flagged' },
      ],
      createdAt: '2026-12-14T15:30:00Z',
    },
    {
      id: 'h-009-1',
      type: 'created',
      actorUid: 'seed-abena',
      actorName: 'Abena Siaw Kyeremeh',
      actorRole: 'employee',
      reason: 'Submitted via Google Form',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-12-04T09:00:00Z',
    },
  ],
  'seed-req-007': [
    {
      id: 'h-007-2',
      type: 'withdrawn',
      actorUid: 'seed-ops',
      actorName: 'Ama Boateng',
      actorRole: 'employee',
      reason:
        'Team resolved this using the existing TreeSyt Sourcing Data export filter.',
      changes: [{ field: 'status', from: 'Backlog', to: 'Withdrawn' }],
      createdAt: '2026-12-15T11:05:00Z',
    },
    {
      id: 'h-007-1',
      type: 'created',
      actorUid: 'seed-ops',
      actorName: 'Ama Boateng',
      actorRole: 'employee',
      reason: 'Submitted via Team request form',
      changes: [{ field: 'status', from: '—', to: 'Submitted' }],
      createdAt: '2026-11-28T10:30:00Z',
    },
  ],
};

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
      id: 'seed-o5',
      displayId: 'O5',
      title:
        'Block new purchase requests until prior goods are handed over and inbound confirmed',
      problem:
        'Agents can submit overlapping purchase requests before goods from a prior request are physically handed over and confirmed at the warehouse, creating reconciliation gaps and unverified stock exposure.',
      team: 'Ops',
      requesterUid: 'seed-rashida',
      requesterName: 'Rashida',
      source: 'Team request form',
      status: 'In progress',
      priority: 'Requester scored P1',
      roadmapLink: 'O5 · Purchase request handover gate',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Work has started according to the Q4 roadmap workbook (2 Oct 2026).',
      latestUpdateAt: '2026-10-02T10:15:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-02-23T11:00:00Z',
      updatedAt: '2026-10-02T10:15:00Z',
      impactedUnitNames: ['Ops', 'Logistics'],
      linkedPrdIds: [],
      linkedRoadmapId: 'rm-o5',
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
      linkedRoadmapId: 'rm-l13',
    },
    {
      id: 'seed-l7',
      displayId: 'L7',
      title: 'Stock balances by warehouse, agent, commodity, weight and bag size',
      problem:
        'Warehouse leads need a live breakdown of stock balances segmented by warehouse, agent, commodity, weight, and bag size instead of aggregating daily exports manually.',
      team: 'Logistics',
      requesterUid: 'seed-michael',
      requesterName: 'Michael Kyei',
      source: 'Team request form',
      status: 'Planned',
      priority: 'Requester scored P1',
      roadmapLink: 'L07 · Live stock balance breakdown',
      timingType: 'provisional',
      timingLabel: 'Sprint S3 to S4, 2 Nov 2026 to 27 Nov 2026',
      timingEndDate: '2026-11-27',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Scheduled in sprint S3 to S4 in the Q4 roadmap workbook (2 Oct 2026). Not re-confirmed since.',
      latestUpdateAt: '2026-10-02T09:30:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-09-28T13:20:00Z',
      updatedAt: '2026-10-02T09:30:00Z',
      impactedUnitNames: ['Logistics'],
      linkedPrdIds: ['prd-001'],
      linkedRoadmapId: null,
    },
    {
      id: 'seed-f6',
      displayId: 'F6',
      title:
        'Aggregator PRE approvals: Logistics → Finance Officer → Head of Finance Ops',
      problem:
        'Aggregator payment request approvals currently skip sequential sign-off between Logistics and Finance Officer before reaching Head of Finance Ops, causing back-and-forth verification delays.',
      team: 'Finance',
      requesterUid: 'seed-senyo',
      requesterName: 'Senyo Dordzi',
      source: 'Team request form',
      status: 'Planned',
      priority: 'Requester scored P1',
      roadmapLink: 'F06 · Multi-stage aggregator PRE sign-off',
      timingType: 'provisional',
      timingLabel: 'Sprint S2, 19 Oct 2026 to 30 Oct 2026',
      timingEndDate: '2026-10-30',
      nextReview: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Scheduled in sprint S2 in the Q4 roadmap workbook (2 Oct 2026). Not re-confirmed since.',
      latestUpdateAt: '2026-10-02T09:00:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-09-22T15:00:00Z',
      updatedAt: '2026-10-02T09:00:00Z',
      impactedUnitNames: ['Finance', 'Logistics'],
      linkedPrdIds: ['prd-003'],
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
      linkedPrdIds: ['prd-004'],
      linkedRoadmapId: 'rm-bd04',
    },
    {
      id: 'seed-req-001',
      displayId: 'REQ-001',
      title: 'Green Tracker Enhancements',
      problem:
        'Conservation and Product Committee requested sustainability metrics enhancements in Green Tracker, pending clarification on exact field definitions and data owners.',
      team: 'Conservation',
      requesterUid: 'seed-committee',
      requesterName: 'Product Committee / Conservation team',
      source: 'December request register',
      status: 'Under review',
      priority: 'Later (proposed)',
      roadmapLink: null,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'After the questions are answered',
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        "Prioritised as 'Later' on 9 Dec 2026 (proposal, not yet confirmed by the product team). Needs clear requirements before engineering can scope it.",
      latestUpdateAt: '2026-12-09T12:00:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-11-25T16:10:00Z',
      updatedAt: '2026-12-09T12:00:00Z',
      impactedUnitNames: ['Conservation'],
      linkedPrdIds: [],
      linkedRoadmapId: null,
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
      id: 'seed-req-011',
      displayId: 'REQ-011',
      title: 'Mobile offline photo sync retry queue',
      problem:
        'Field agents in low-connectivity zones occasionally lose inspection photos when the app closes before an upload finishes. Need a persistent background retry queue.',
      team: 'Ops',
      requesterUid: 'seed-ops',
      requesterName: 'Ama Boateng',
      source: 'VitaraRequestPortal',
      status: 'Submitted',
      priority: 'Requester scored P2',
      roadmapLink: 'OPS-09 · Offline field photo sync retry queue',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'Weekly triage (Thu 24 Dec)',
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate: 'Received by Product Ops; queued for Thursday triage.',
      latestUpdateAt: '2026-12-20T14:10:00Z',
      latestUpdateBy: 'Ama Boateng',
      createdAt: '2026-12-20T14:10:00Z',
      updatedAt: '2026-12-20T14:10:00Z',
      impactedUnitNames: ['Ops', 'Engineering'],
      linkedPrdIds: [],
      linkedRoadmapId: 'rm-ops09',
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
      linkedRoadmapId: 'rm-l02',
    },
    {
      id: 'seed-req-106',
      displayId: 'REQ-106',
      title: 'Restricted dual-approval threshold for inter-warehouse stock write-offs',
      problem:
        'Finance leadership requested a confidential approval threshold and audit alert whenever inter-warehouse write-offs exceed seasonal variance limits.',
      team: 'Finance',
      requesterUid: 'seed-senyo',
      requesterName: 'Senyo Dordzi',
      source: 'VitaraRequestPortal',
      status: 'Under review',
      priority: 'Requester scored P1',
      roadmapLink: 'L1 · Complete inventory management system in TreeSyt',
      timingType: 'provisional',
      timingLabel: 'Proposed: Mid-January 2027',
      timingEndDate: '2027-01-22',
      nextReview: null,
      complianceCheck: true,
      complianceNote:
        'Restricted financial control change — requires Finance & Ops Unit Lead confirmation before build.',
      visibility: 'restricted',
      latestUpdate:
        'Restricted to Finance, Ops Unit Leads, and Product Admins while control thresholds are finalized.',
      latestUpdateAt: '2026-12-19T15:00:00Z',
      latestUpdateBy: 'Product Team',
      createdAt: '2026-12-17T10:20:00Z',
      updatedAt: '2026-12-19T15:00:00Z',
      impactedUnitNames: ['Finance', 'Ops', 'Logistics'],
      linkedPrdIds: ['prd-001', 'prd-003'],
      linkedRoadmapId: 'rm-l1',
    },
    {
      id: 'seed-req-107',
      displayId: 'REQ-107',
      title: 'Offline French receipts & XOF currency summaries for West Africa hubs',
      problem:
        'Field hubs in Côte d’Ivoire, Burkina Faso, Benin, and Togo need offline mobile purchase receipts formatted in French with XOF totals.\n\nExpected outcome: Instant bilingual receipt preview and print/SMS summary without connectivity.',
      team: 'Ops',
      requesterUid: 'google-form-intake',
      requesterName: 'Kouadio Yao',
      source: 'Google Form',
      status: 'Submitted',
      priority: 'Requester scored P2',
      roadmapLink: null,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'Next weekly triage',
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      latestUpdate:
        'Submitted via TREESYT Feature Request Google Form and queued for triage.',
      latestUpdateAt: '2026-12-21T08:40:00Z',
      latestUpdateBy: 'Kouadio Yao',
      createdAt: '2026-12-21T08:40:00Z',
      updatedAt: '2026-12-21T08:40:00Z',
      impactedUnitNames: ['Ops', 'Finance'],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    },
  ];

  const customImpacts: Record<
    string,
    Array<{
      unit: TeamName;
      status: 'pending' | 'confirmed' | 'flagged';
      leadName: string | null;
      leadUid: string | null;
      note: string | null;
      updatedAt: string | null;
    }>
  > = {
    'seed-l1': [
      {
        unit: 'Logistics',
        status: 'confirmed',
        leadName: 'Michael Kyei',
        leadUid: 'seed-michael',
        note: 'Warehouse SOP aligned for bag QR inbound.',
        updatedAt: '2026-10-03T09:00:00Z',
      },
      {
        unit: 'Finance',
        status: 'flagged',
        leadName: 'Senyo Dordzi',
        leadUid: 'seed-senyo',
        note: 'Need dual sign-off rules defined for inter-warehouse stock adjustments.',
        updatedAt: '2026-10-04T11:20:00Z',
      },
      {
        unit: 'Ops',
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      },
    ],
    'seed-o5': [
      {
        unit: 'Ops',
        status: 'confirmed',
        leadName: 'Rashida',
        leadUid: 'seed-rashida',
        note: 'Field supervisor override flow agreed.',
        updatedAt: '2026-10-03T14:00:00Z',
      },
      {
        unit: 'Logistics',
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      },
    ],
    'seed-req-106': [
      {
        unit: 'Finance',
        status: 'confirmed',
        leadName: 'Senyo Dordzi',
        leadUid: 'seed-senyo',
        note: 'Thresholds approved by Finance Ops.',
        updatedAt: '2026-12-19T16:10:00Z',
      },
      {
        unit: 'Ops',
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      },
      {
        unit: 'Logistics',
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      },
    ],
  };

  return base.map((item) => ({
    ...item,
    watchers: [] as string[],
    impactedUnits:
      customImpacts[item.id] ??
      item.impactedUnitNames.map((unit) => ({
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

export const SEED_AI_SETTINGS_DOC = {
  model: 'gemini-2.5-flash',
  backend: 'firebase_google_ai',
  autoScoreOnSubmit: true,
  autoDetectImpactedUnits: true,
  autoFlagCompliance: true,
  autoWeeklyDigest: true,
  updatedAt: '2026-12-21T09:30:00Z',
  updatedBy: 'Mohammed Yussif',
};

export const SEED_CONNECTORS_PUBLIC_DOC = {
  items: [
    {
      id: 'conn-gchat-product',
      name: 'Vitara Product & Ops Space',
      provider: 'google_chat',
      enabled: true,
      maskedUrl: 'https://chat.googleapis.com/v1/spaces/AAQ.../messages?***',
      events: [
        'request.created',
        'request.updated',
        'request.declined',
        'unit.impact_requested',
        'digest.stale_requests',
      ],
      teamFilter: 'ALL',
      hasSigningSecret: false,
      lastStatus: 'ok',
      lastDispatchedAt: '2026-12-21T09:15:00Z',
      updatedAt: '2026-12-21T09:15:00Z',
    },
    {
      id: 'conn-gsheets-mirror',
      name: 'Master Request Register Sheet',
      provider: 'google_sheets',
      enabled: true,
      maskedUrl: 'https://script.google.com/macros/s/AKfycb***.../exec',
      events: [
        'request.created',
        'request.updated',
        'request.declined',
        'request.withdrawn',
      ],
      teamFilter: 'ALL',
      hasSigningSecret: true,
      lastStatus: 'ok',
      lastDispatchedAt: '2026-12-20T14:10:00Z',
      updatedAt: '2026-12-20T14:10:00Z',
    },
  ],
  updatedAt: '2026-12-21T09:30:00Z',
};

export const SEED_INTAKE_LOGS_LIST = [
  {
    id: 'seed-intake-1',
    source: 'Google Form',
    displayId: 'REQ-107',
    title: 'Offline French receipts & XOF currency summaries for West Africa hubs',
    team: 'Ops',
    requesterName: 'Kouadio Yao',
    aiScore: 78,
    status: 'accepted',
    createdAt: '2026-12-21T08:40:00Z',
  },
  {
    id: 'seed-intake-2',
    source: 'Portal',
    displayId: 'REQ-011',
    title: 'Mobile offline photo sync retry queue',
    team: 'Ops',
    requesterName: 'Ama Boateng',
    aiScore: 72,
    status: 'accepted',
    createdAt: '2026-12-20T14:10:00Z',
  },
  {
    id: 'seed-intake-3',
    source: 'Google Form',
    displayId: 'REQ-104',
    title: 'Improve inventory reconciliation across TreeSyt and Finance sheets',
    team: 'Ops',
    requesterName: 'Ama Boateng',
    aiScore: 81,
    status: 'accepted',
    createdAt: '2026-11-18T09:15:00Z',
  },
];

export const SEED_AUTOMATION_LOGS_LIST = [
  {
    id: 'seed-alog-1',
    connectorId: 'conn-gchat-product',
    connectorName: 'Vitara Product & Ops Space',
    provider: 'google_chat',
    event: 'request.created',
    status: 'sent',
    detail: 'Delivered Google Chat notification for REQ-107.',
    requestDisplayId: 'REQ-107',
    createdAt: '2026-12-21T08:40:08Z',
  },
  {
    id: 'seed-alog-2',
    connectorId: 'conn-gsheets-mirror',
    connectorName: 'Master Request Register Sheet',
    provider: 'google_sheets',
    event: 'request.updated',
    status: 'sent',
    detail: 'Updated row REQ-012 (Status: Planned · Committed 15 Jan 2027).',
    requestDisplayId: 'REQ-012',
    createdAt: '2026-12-16T16:45:10Z',
  },
  {
    id: 'seed-alog-3',
    connectorId: 'scheduled_sweep',
    connectorName: 'Weekly Monday Check',
    provider: 'scheduled_sweep',
    event: 'digest.stale_requests',
    status: 'sent',
    detail: 'Flagged 4 open requests needing a timing update & alerted Unit Leads.',
    requestDisplayId: null,
    createdAt: '2026-12-21T09:00:00Z',
  },
];
