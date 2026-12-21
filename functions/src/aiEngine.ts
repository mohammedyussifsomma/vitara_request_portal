import { z } from 'zod';
import { TEAMS, type TeamName } from './schemas';

export interface VisionPriority {
  id: string;
  title: string;
  description: string;
  ownerTeam: TeamName;
  weight: number;
  keywords: string[];
}

export interface VisionContext {
  visionStatement: string;
  quarterLabel: string;
  topPriorities: VisionPriority[];
}

export interface RoadmapContextItem {
  code: string;
  title: string;
  quarter: string;
  pillar: string;
  description: string;
}

export interface FrameworkContext {
  name: string;
  criteria: Array<{
    name: string;
    weight: number;
    description: string;
  }>;
}

export interface AiAssessment {
  alignmentScore: number;
  alignmentTier: 'Strong' | 'Moderate' | 'Low' | 'Misaligned';
  matchedPriorities: string[];
  suggestedPriority: string;
  impactedUnits: TeamName[];
  complianceRisk: boolean;
  complianceHint: string | null;
  roadmapOverlap: string | null;
  frameworkBreakdown: Array<{
    criterion: string;
    weight: number;
    score: number;
  }>;
  rationale: string;
  engine: string;
  scoredAt: string;
}

const COMPLIANCE_TRIGGERS: Array<{ pattern: RegExp; note: string }> = [
  {
    pattern:
      /\b(national id|id scan|id card|passport|pii|personal data|external sheet|google sheet)\b/i,
    note: 'Touches farmer/personal PII or external spreadsheet export — verify Vitara data-handling rules.',
  },
  {
    pattern:
      /\b(stock adjustment|warehouse transfer|inter-warehouse|disbursement|payout|commission)\b/i,
    note: 'Impacts financial or inventory control boundaries — requires audit-trail and dual sign-off review.',
  },
];

const UNIT_KEYWORDS: Array<{ unit: TeamName; pattern: RegExp }> = [
  {
    unit: 'Logistics',
    pattern: /\b(warehouse|bag|qr|inbound|dispatch|transfer|stock|inventory|pre)\b/i,
  },
  {
    unit: 'Finance',
    pattern:
      /\b(reconcil|commission|payout|payment|finance|disbursement|invoice|aggregator)\b/i,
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

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function tierFromScore(score: number): AiAssessment['alignmentTier'] {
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

export function computeDeterministicAlignment(
  input: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
    requestedImpactedUnits?: TeamName[];
  },
  vision: VisionContext,
  roadmap: RoadmapContextItem[],
  framework: FrameworkContext,
  now: Date = new Date()
): AiAssessment {
  const combined = `${input.title} ${input.problem} ${input.team}`;
  const tokens = tokenize(combined);

  const matchedPriorities: string[] = [];
  let priorityScoreAccumulator = 0;

  for (const p of vision.topPriorities) {
    const keywordHits = p.keywords.filter((kw) =>
      combined.toLowerCase().includes(kw.toLowerCase())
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

  let bestRoadmap: { item: RoadmapContextItem; overlap: number } | null = null;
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

  const complianceHits = COMPLIANCE_TRIGGERS.filter((t) =>
    t.pattern.test(combined)
  );
  const complianceRisk = complianceHits.length > 0;
  const complianceHint = complianceRisk ? complianceHits[0].note : null;

  const impactedSet = new Set<TeamName>(input.requestedImpactedUnits ?? []);
  for (const rule of UNIT_KEYWORDS) {
    if (rule.pattern.test(combined)) {
      impactedSet.add(rule.unit);
    }
  }
  const impactedUnits = Array.from(impactedSet).slice(0, 4);

  const problemSpecificity = Math.min(
    95,
    40 +
      Math.min(40, Math.round(input.problem.trim().length / 8)) +
      (input.title.length > 25 ? 10 : 0)
  );
  const isP1 = (input.priority ?? '').includes('P1');
  const urgencySignal = isP1
    ? 88
    : /\b(deadline|urgent|block|mismatch|loss|reconcil|31 jan|regulatory)\b/i.test(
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

  const frameworkBreakdown = framework.criteria.map((c) => {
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
  });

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
    engine: 'vitara-alignment-v1',
    scoredAt: now.toISOString(),
  };
}

const geminiOutputSchema = z.object({
  alignmentScore: z.number().min(0).max(100),
  alignmentTier: z.enum(['Strong', 'Moderate', 'Low', 'Misaligned']),
  matchedPriorities: z.array(z.string().max(120)).max(5),
  suggestedPriority: z.string().max(80),
  impactedUnits: z.array(z.enum(TEAMS)).max(4),
  complianceRisk: z.boolean(),
  complianceHint: z.string().max(400).nullable(),
  roadmapOverlap: z.string().max(200).nullable(),
  rationale: z.string().max(800),
});

export async function scoreRequestWithAi(
  input: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
    requestedImpactedUnits?: TeamName[];
  },
  vision: VisionContext,
  roadmap: RoadmapContextItem[],
  framework: FrameworkContext
): Promise<AiAssessment> {
  const baseline = computeDeterministicAlignment(
    input,
    vision,
    roadmap,
    framework
  );

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return baseline;
  }

  try {
    const prompt = `You are Vitara's Product Alignment Analyst. Evaluate this employee request against the company vision, top priorities, and roadmap.
Return STRICT JSON matching this schema:
{
  "alignmentScore": number (0-100),
  "alignmentTier": "Strong" | "Moderate" | "Low" | "Misaligned",
  "matchedPriorities": string[],
  "suggestedPriority": string,
  "impactedUnits": ("Logistics"|"Finance"|"Ops"|"BD"|"Conservation"|"Product Committee"|"Engineering"|"Other")[],
  "complianceRisk": boolean,
  "complianceHint": string | null,
  "roadmapOverlap": string | null,
  "rationale": string (max 2 sentences)
}

Vision (${vision.quarterLabel}): ${vision.visionStatement}
Top Priorities: ${vision.topPriorities.map((p) => `${p.title} (${p.weight}%): ${p.description}`).join(' | ')}
Roadmap items: ${roadmap.slice(0, 10).map((r) => `${r.code} ${r.title} (${r.quarter})`).join(' | ')}

Request:
- Title: ${input.title}
- Requesting Team: ${input.team}
- Priority: ${input.priority ?? 'Not yet assigned'}
- Problem: ${input.problem}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      }
    );

    if (!res.ok) {
      return baseline;
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return baseline;

    const parsed = geminiOutputSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return baseline;

    const mergedUnits = Array.from(
      new Set<TeamName>([
        ...(input.requestedImpactedUnits ?? []),
        ...parsed.data.impactedUnits,
      ])
    ).slice(0, 4);

    return {
      ...baseline,
      alignmentScore: Math.round(parsed.data.alignmentScore),
      alignmentTier: parsed.data.alignmentTier,
      matchedPriorities: parsed.data.matchedPriorities,
      suggestedPriority: parsed.data.suggestedPriority,
      impactedUnits: mergedUnits,
      complianceRisk: parsed.data.complianceRisk || baseline.complianceRisk,
      complianceHint: parsed.data.complianceHint ?? baseline.complianceHint,
      roadmapOverlap: parsed.data.roadmapOverlap ?? baseline.roadmapOverlap,
      rationale: parsed.data.rationale,
      engine: 'gemini-2.5-flash',
      scoredAt: new Date().toISOString(),
    };
  } catch {
    return baseline;
  }
}
