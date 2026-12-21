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

export function foldAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const FRENCH_SYNONYM_MAP: Array<[RegExp, string]> = [
  [/\b(entrepots?|magasins?)\b/gi, 'warehouse'],
  [/\b(sacs?|balles?)\b/gi, 'bag'],
  [/\b(stocks?|inventaires?)\b/gi, 'inventory stock'],
  [/\b(expeditions?|livraisons?|transferts?)\b/gi, 'dispatch transfer'],
  [/\b(receptions?|entrees?)\b/gi, 'inbound'],
  [/\b(paiements?|versements?|decaissements?)\b/gi, 'payout payment disbursement'],
  [/\b(commissions?)\b/gi, 'commission'],
  [/\b(factures?|facturation)\b/gi, 'invoice'],
  [/\b(reconciliations?|rapprochements?)\b/gi, 'reconciliation'],
  [/\b(hors[- ]ligne|deconnecte\w*)\b/gi, 'offline'],
  [/\b(synchronisations?|synchro)\b/gi, 'sync'],
  [/\b(terrains?|agents?)\b/gi, 'field agent'],
  [/\b(achats?|demandes? d['’ ]achat)\b/gi, 'purchase request'],
  [/\b(remises?|passations?)\b/gi, 'handover'],
  [/\b(donateurs?|bailleurs?)\b/gi, 'donor'],
  [/\b(partenaires?)\b/gi, 'partner'],
  [/\b(contrats?)\b/gi, 'contract'],
  [/\b(cartes? producteurs?|producteurs?|agriculteurs?)\b/gi, 'farmer card'],
  [/\b(forets?|boisements?)\b/gi, 'forest'],
  [/\b(carbone|durabilite)\b/gi, 'carbon sustainability'],
  [/\b(application mobile|appli mobile)\b/gi, 'mobile app'],
  [/\b(donnees personnelles|carte d['’ ]identite|piece d['’ ]identite|passeports?)\b/gi, 'national id passport personal data'],
  [/\b(feuilles? externes?|tableurs? externes?)\b/gi, 'external sheet'],
  [/\b(ajustements? de stock|ecarts? de stock)\b/gi, 'stock adjustment'],
];

function expandBilingualText(raw: string): string {
  const folded = foldAccents(raw);
  const extras: string[] = [];
  for (const [rx, enEquiv] of FRENCH_SYNONYM_MAP) {
    if (rx.test(folded)) {
      extras.push(enEquiv);
    }
    rx.lastIndex = 0;
  }
  return extras.length > 0 ? `${folded} ${extras.join(' ')}` : folded;
}

const COMPLIANCE_TRIGGERS: Array<{ pattern: RegExp; note: string }> = [
  {
    pattern:
      /\b(national id|id scan|id card|passport|passeport|carte d[' ]?identite|piece d[' ]?identite|pii|personal data|donnees personnelles|external sheet|google sheet|feuille externe|tableur externe)\b/i,
    note: 'Touches personal details or external spreadsheet export — verify Vitara data-handling rules.',
  },
  {
    pattern:
      /\b(stock adjustment|ajustement de stock|warehouse transfer|transfert entrepot|inter-warehouse|inter-entrepot|disbursement|decaissement|payout|versement|paiement|commission)\b/i,
    note: 'Impacts financial or inventory control boundaries — requires audit-trail and dual sign-off review.',
  },
];

// Match standalone PRE / PREs while avoiding hyphenated prefixes like "pre-approval" or "pre-check"
const PRE_TERM_REGEX = /(?<![a-z0-9-])pres?(?![a-z0-9-])/i;

const UNIT_KEYWORDS: Array<{ unit: TeamName; pattern: RegExp }> = [
  {
    unit: 'Logistics',
    pattern:
      /\b(warehouse|entrepot\w*|bag|sac\w*|qr|inbound|reception\w*|dispatch|expedition\w*|transfer\w*|stock\w*|inventory|inventaire\w*|logistique)\b/i,
  },
  {
    unit: 'Logistics',
    pattern: PRE_TERM_REGEX,
  },
  {
    unit: 'Finance',
    pattern:
      /\b(reconcil\w*|rapprochement\w*|commission\w*|payout\w*|payment\w*|paiement\w*|versement\w*|finance\w*|disbursement\w*|decaissement\w*|invoice\w*|factur\w*|aggregator\w*|agregateur\w*)\b/i,
  },
  {
    unit: 'Ops',
    pattern:
      /\b(purchase request|demande d[' ]?achat|handover|remise|offline|hors[- ]ligne|field|terrain|agent\w*|ops|operations?|tally|comptage)\b/i,
  },
  {
    unit: 'BD',
    pattern:
      /\b(donor\w*|donateur\w*|bailleur\w*|partner\w*|partenaire\w*|nfc|farmer card|carte producteur|contract\w*|contrat\w*|bd|commercial\w*)\b/i,
  },
  {
    unit: 'Conservation',
    pattern:
      /\b(green tracker|sustainability|durabilite|conservation|carbon\w*|forest\w*|foret\w*|environnement\w*)\b/i,
  },
  {
    unit: 'Engineering',
    pattern:
      /\b(sync\w*|synchronis\w*|queue|file d[' ]?attente|api|mobile app|application mobile|treesyt|database|base de donnees|schema|retry|ingenier\w*)\b/i,
  },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(text: string, kw: string): boolean {
  const clean = foldAccents(kw.trim());
  if (!clean) return false;
  const foldedText = foldAccents(text);
  if (clean.toLowerCase() === 'pre') {
    return PRE_TERM_REGEX.test(foldedText);
  }
  if (clean.length <= 3) {
    const rx = new RegExp(`(?<![a-z0-9-])${escapeRegex(clean)}(?![a-z0-9-])`, 'i');
    return rx.test(foldedText);
  }
  return foldedText.toLowerCase().includes(clean.toLowerCase());
}

function tokenize(text: string): Set<string> {
  return new Set(
    foldAccents(text)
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
  const combined = expandBilingualText(`${input.title} ${input.problem} ${input.team}`);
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
    : /\b(deadline|echeance|urgent\w*|block\w*|bloqu\w*|mismatch|ecart\w*|loss|perte\w*|reconcil\w*|31 jan|regulatory|reglementaire)\b/i.test(
          combined
        )
      ? 80
      : 55;
  const lowEffortSignal = /\b(export\w*|copy|copie\w*|filter|filtr\w*|csv|small|petit\w*|bounded|flag|alerte)\b/i.test(
    combined
  )
    ? 82
    : /\b(end-to-end|programme|complete|complet\w*|migration|refonte)\b/i.test(combined)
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
