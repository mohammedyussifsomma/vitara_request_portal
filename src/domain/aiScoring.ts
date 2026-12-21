import type {
  AiAssessment,
  AlignmentTier,
  DecisionFramework,
  FrameworkCriterionScore,
  RoadmapItem,
  TeamName,
  VisionConfig,
} from './types';

export interface ScoringInput {
  title: string;
  problem: string;
  team: TeamName;
  priority?: string;
  requestedImpactedUnits?: TeamName[];
}

const COMPLIANCE_TRIGGERS: Array<{ pattern: RegExp; note: string }> = [
  {
    pattern:
      /\b(national id|id scan|id card|passport|pii|personal data|external sheet|google sheet)\b/i,
    note: 'Touches personal details or external spreadsheet export — verify Vitara data-handling rules.',
  },
  {
    pattern:
      /\b(stock adjustment|warehouse transfer|inter-warehouse|disbursement|payout|commission)\b/i,
    note: 'Impacts financial or inventory control boundaries — requires audit-trail and dual sign-off review.',
  },
];

// Match standalone PRE / PREs while avoiding hyphenated prefixes like "pre-approval" or "pre-check"
const PRE_TERM_REGEX = /(?<![a-z0-9-])pres?(?![a-z0-9-])/i;

const UNIT_KEYWORDS: Array<{ unit: TeamName; pattern: RegExp }> = [
  {
    unit: 'Logistics',
    pattern: /\b(warehouse|bag|qr|inbound|dispatch|transfer|stock|inventory)\b/i,
  },
  {
    unit: 'Logistics',
    pattern: PRE_TERM_REGEX,
  },
  {
    unit: 'Finance',
    pattern:
      /\b(reconcil\w*|commission\w*|payout\w*|payment\w*|finance|disbursement\w*|invoice\w*|aggregator\w*)\b/i,
  },
  {
    unit: 'Ops',
    pattern:
      /\b(purchase request|handover|offline|field|agent|ops|operations|tally)\b/i,
  },
  { unit: 'BD', pattern: /\b(donor|partner|nfc|farmer card|contract|bd)\b/i },
  {
    unit: 'Conservation',
    pattern: /\b(green tracker|sustainability|conservation|carbon|forest)\b/i,
  },
  {
    unit: 'Engineering',
    pattern: /\b(sync|queue|api|mobile app|treesyt|database|schema|retry)\b/i,
  },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(text: string, kw: string): boolean {
  const clean = kw.trim();
  if (!clean) return false;
  if (clean.toLowerCase() === 'pre') {
    return PRE_TERM_REGEX.test(text);
  }
  if (clean.length <= 3) {
    const rx = new RegExp(`(?<![a-z0-9-])${escapeRegex(clean)}(?![a-z0-9-])`, 'i');
    return rx.test(text);
  }
  return text.toLowerCase().includes(clean.toLowerCase());
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function tierFromScore(score: number): AlignmentTier {
  if (score >= 75) return 'Strong';
  if (score >= 52) return 'Moderate';
  if (score >= 30) return 'Low';
  return 'Misaligned';
}

function suggestedPriorityFromScore(score: number, isP1: boolean): string {
  if (score >= 80 || (score >= 70 && isP1)) return 'Do now (AI proposed)';
  if (score >= 58) return 'Do next (AI proposed)';
  if (score >= 35) return 'Later (AI proposed)';
  return 'Needs clarification (AI)';
}

/**
 * Deterministic AI alignment and scoring engine used both in local Sandbox
 * mode and as a zero-dependency fallback in Cloud Functions when GEMINI_API_KEY
 * is not configured.
 */
export function computeDeterministicAlignment(
  input: ScoringInput,
  vision: VisionConfig,
  roadmap: RoadmapItem[],
  framework: DecisionFramework,
  now: Date = new Date()
): AiAssessment {
  const combined = `${input.title} ${input.problem} ${input.team}`;
  const tokens = tokenize(combined);

  // 1. Match against Company Vision Top Priorities
  const matchedPriorities: string[] = [];
  let priorityScoreAccumulator = 0;

  for (const p of vision.topPriorities) {
    const keywordHits = p.keywords.filter((kw) =>
      matchesKeyword(combined, kw)
    ).length;
    const titleOverlap = [...tokenize(p.title)].filter((t) =>
      tokens.has(t)
    ).length;
    const teamBonus = p.ownerTeam === input.team ? 1 : 0;

    if (
      keywordHits >= 2 ||
      (keywordHits >= 1 && (titleOverlap >= 1 || teamBonus === 1))
    ) {
      matchedPriorities.push(p.title);
      priorityScoreAccumulator += Math.min(
        45,
        p.weight + keywordHits * 6 + teamBonus * 5
      );
    } else if (keywordHits === 1 || titleOverlap >= 2) {
      matchedPriorities.push(p.title);
      priorityScoreAccumulator += Math.min(25, Math.round(p.weight * 0.6));
    }
  }

  const visionAlignmentRaw = Math.min(
    96,
    Math.max(22, 24 + priorityScoreAccumulator)
  );

  // 2. Detect Roadmap Overlap
  let bestRoadmap: { item: RoadmapItem; overlap: number } | null = null;
  for (const rm of roadmap) {
    const rmTokens = tokenize(`${rm.title} ${rm.pillar} ${rm.description}`);
    let hits = 0;
    for (const t of rmTokens) {
      if (tokens.has(t)) hits += 1;
    }
    if (!bestRoadmap || hits > bestRoadmap.overlap) {
      bestRoadmap = { item: rm, overlap: hits };
    }
  }
  const roadmapOverlap =
    bestRoadmap && bestRoadmap.overlap >= 2
      ? `${bestRoadmap.item.code} · ${bestRoadmap.item.title} (${bestRoadmap.item.quarter})`
      : null;

  // 3. Detect Compliance Risks
  const complianceHits = COMPLIANCE_TRIGGERS.filter((t) =>
    t.pattern.test(combined)
  );
  const complianceRisk = complianceHits.length > 0;
  const complianceHint = complianceRisk ? complianceHits[0].note : null;

  // 4. Detect Impacted Units (merge explicit + inferred, always exclude duplicates, max 6)
  const impactedSet = new Set<TeamName>(input.requestedImpactedUnits ?? []);
  for (const rule of UNIT_KEYWORDS) {
    if (rule.pattern.test(combined)) {
      impactedSet.add(rule.unit);
    }
  }
  const impactedUnits = Array.from(impactedSet).slice(0, 6);

  // 5. Evaluate Decision-Making Framework Criteria
  const problemSpecificity = Math.min(
    95,
    40 +
      Math.min(40, Math.round(input.problem.trim().length / 8)) +
      (input.title.length > 25 ? 10 : 0)
  );
  const isP1 = (input.priority ?? '').includes('P1');
  const urgencySignal = isP1
    ? 88
    : /\b(deadline|urgent|block|mismatch|loss|reconcil\w*|31 jan|regulatory)\b/i.test(
          combined
        )
      ? 80
      : 55;
  const lowEffortSignal = /\b(export|copy|filter|csv|small|bounded|flag)\b/i.test(
    combined
  )
    ? 82
    : /\b(end-to-end|programme|complete|migration)\b/i.test(combined)
      ? 42
      : 64;
  const complianceReadiness = complianceRisk ? 45 : 88;

  const frameworkBreakdown: FrameworkCriterionScore[] = framework.criteria.map(
    (c) => {
      const lower = c.name.toLowerCase();
      let score = 65;
      if (
        lower.includes('vision') ||
        lower.includes('strategic') ||
        lower.includes('priority')
      ) {
        score = visionAlignmentRaw;
      } else if (
        lower.includes('operational') ||
        lower.includes('impact') ||
        lower.includes('urgency')
      ) {
        score = urgencySignal;
      } else if (
        lower.includes('effort') ||
        lower.includes('feasibility') ||
        lower.includes('complexity')
      ) {
        score = lowEffortSignal;
      } else if (lower.includes('compliance') || lower.includes('risk')) {
        score = complianceReadiness;
      } else {
        score = problemSpecificity;
      }
      return {
        criterion: c.name,
        weight: c.weight,
        score: Math.round(score),
      };
    }
  );

  const totalWeight =
    frameworkBreakdown.reduce((acc, item) => acc + item.weight, 0) || 100;
  const weightedScore = Math.round(
    frameworkBreakdown.reduce((acc, item) => acc + item.score * item.weight, 0) /
      totalWeight
  );

  const alignmentScore = Math.max(15, Math.min(98, weightedScore));
  const alignmentTier = tierFromScore(alignmentScore);
  const suggestedPriority = suggestedPriorityFromScore(alignmentScore, isP1);

  const rationaleParts: string[] = [];
  if (matchedPriorities.length > 0) {
    rationaleParts.push(
      `Aligns with ${matchedPriorities.slice(0, 2).join(' & ')}.`
    );
  } else {
    rationaleParts.push(
      `Weak direct overlap with ${vision.quarterLabel} top priorities; verify strategic fit during triage.`
    );
  }
  if (roadmapOverlap) {
    rationaleParts.push(`Related roadmap item: ${roadmapOverlap}.`);
  }
  if (impactedUnits.length > 1) {
    rationaleParts.push(
      `Cross-unit impact detected (${impactedUnits.join(', ')}) — Unit Lead confirmation recommended.`
    );
  }
  if (complianceRisk && complianceHint) {
    rationaleParts.push(complianceHint);
  }

  return {
    alignmentScore,
    alignmentTier,
    matchedPriorities,
    suggestedPriority,
    impactedUnits,
    complianceRisk,
    complianceHint,
    roadmapOverlap,
    frameworkBreakdown,
    rationale: rationaleParts.join(' '),
    engine: 'Vitara Alignment Engine',
    scoredAt: now.toISOString(),
  };
}
