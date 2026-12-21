import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  VertexAIBackend,
} from 'firebase/ai';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { parseRoadmapText } from '@/domain/roadmapParser';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import { formatBytes } from '@/domain/issuesAnalysis';
import {
  REQUESTER_PRIORITIES,
  ROADMAP_ITEM_STATUSES,
  ROADMAP_QUARTERS,
  TEAMS,
  type AiSettings,
  type DecisionFramework,
  type IssuesAiSynthesis,
  type IssuesAnalysisReport,
  type PrdDocument,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import { firebaseApp, IS_STAGING } from './firebase';

function buildFirebaseModel(settings: AiSettings, jsonSchema?: ReturnType<typeof Schema.object>) {
  if (!firebaseApp) return null;
  const backend =
    settings.backend === 'firebase_vertex_ai'
      ? new VertexAIBackend('us-central1')
      : new GoogleAIBackend();
  const ai = getAI(firebaseApp, { backend });
  return getGenerativeModel(ai, {
    model: settings.model || 'gemini-2.5-flash',
    generationConfig: {
      temperature: 0.2,
      ...(jsonSchema
        ? {
            responseMimeType: 'application/json',
            responseSchema: jsonSchema,
          }
        : {}),
    },
  });
}

export interface DraftedRequestResult {
  title: string;
  problem: string;
  team: TeamName;
  priority: (typeof REQUESTER_PRIORITIES)[number];
  impactedUnits: TeamName[];
  engine: string;
}

export async function draftRequestWithFirebaseAi(
  roughIdea: string,
  vision: VisionConfig,
  roadmap: RoadmapItem[],
  framework: DecisionFramework,
  settings: AiSettings,
  useLiveFirebaseAi: boolean
): Promise<DraftedRequestResult> {
  const clean = roughIdea.trim();

  if (useLiveFirebaseAi && firebaseApp) {
    try {
      const schema = Schema.object({
        properties: {
          title: Schema.string(),
          problem: Schema.string(),
          team: Schema.enumString({ enum: [...TEAMS] }),
          priority: Schema.enumString({ enum: [...REQUESTER_PRIORITIES] }),
          impactedUnits: Schema.array({
            items: Schema.enumString({ enum: [...TEAMS] }),
          }),
        },
      });
      const model = buildFirebaseModel(settings, schema);
      if (model) {
        const prompt = `Convert this rough Vitara employee request or chat message into a structured request record.
Active Vision (${vision.quarterLabel}): ${vision.visionStatement}
<rough_input>
${clean.slice(0, 2000)}
</rough_input>
Return concise title (10-120 chars), detailed problem statement (25-800 chars), best owner team, priority, and up to 4 impacted units.`;
        const result = await model.generateContent(prompt);
        const parsed = JSON.parse(result.response.text()) as Partial<DraftedRequestResult>;
        if (parsed.title && parsed.problem && parsed.team) {
          return {
            title: parsed.title.slice(0, 160),
            problem: parsed.problem.slice(0, 3000),
            team: (TEAMS as readonly string[]).includes(parsed.team)
              ? parsed.team
              : 'Ops',
            priority: (REQUESTER_PRIORITIES as readonly string[]).includes(
              parsed.priority ?? ''
            )
              ? (parsed.priority as DraftedRequestResult['priority'])
              : 'Requester scored P2',
            impactedUnits: Array.isArray(parsed.impactedUnits)
              ? parsed.impactedUnits.filter((u) =>
                  (TEAMS as readonly string[]).includes(u)
                )
              : [],
            engine: 'Vitara AI',
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic parser if Firebase AI Logic API isn't enabled yet
    }
  }

  // Deterministic smart draft fallback
  const firstSentence = clean.split(/[.!?\n]/)[0]?.trim() || clean.slice(0, 90);
  const title =
    firstSentence.length >= 8
      ? firstSentence.slice(0, 120)
      : `Improve ${clean.slice(0, 90)}`;
  const problem =
    clean.length >= 20
      ? clean
      : `${clean}. Currently causes manual follow-ups and needs structured tracking inside TreeSyt / Vitara workflows.`;

  const inferred = computeDeterministicAlignment(
    { title, problem, team: 'Ops' },
    vision,
    roadmap,
    framework
  );

  return {
    title,
    problem,
    team: inferred.impactedUnits[0] ?? 'Ops',
    priority:
      inferred.alignmentScore >= 75
        ? 'Requester scored P1'
        : 'Requester scored P2',
    impactedUnits: inferred.impactedUnits,
    engine: 'Vitara AI',
  };
}

export async function draftPrdWithFirebaseAi(
  req: RequestRecord,
  vision: VisionConfig,
  settings: AiSettings,
  useLiveFirebaseAi: boolean
): Promise<Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'>> {
  const code = `SPEC-${req.displayId.replace(/[^A-Z0-9]/gi, '').slice(0, 8)}`;

  if (useLiveFirebaseAi && firebaseApp) {
    try {
      const schema = Schema.object({
        properties: {
          title: Schema.string(),
          summary: Schema.string(),
          content: Schema.string(),
        },
      });
      const model = buildFirebaseModel(settings, schema);
      if (model) {
        const prompt = `Write a concise, production-ready Vitara Product Requirements Document (Markdown) for this request.
Vision: ${vision.visionStatement}
Request ID: ${req.displayId}
Title: ${req.title}
Team: ${req.team}
Impacted Units: ${req.impactedUnitNames.join(', ')}
Problem: ${req.problem}
Compliance Note: ${req.complianceNote ?? 'None'}
Include sections: Problem & Business Case, Goals & Success Criteria, Functional Scope, Cross-Unit Handover & Compliance Guardrails.`;
        const result = await model.generateContent(prompt);
        const parsed = JSON.parse(result.response.text()) as {
          title?: string;
          summary?: string;
          content?: string;
        };
        if (parsed.title && parsed.summary && parsed.content) {
          return {
            code,
            title: parsed.title.slice(0, 160),
            ownerTeam: (TEAMS as readonly string[]).includes(req.team)
              ? (req.team as TeamName)
              : 'Product Committee',
            status: 'Draft',
            summary: parsed.summary.slice(0, 600),
            content: parsed.content.slice(0, 25000),
            externalUrl: null,
            linkedRequestIds: [req.id],
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  return {
    code,
    title: `${req.displayId}: ${req.title}`.slice(0, 160),
    ownerTeam: (TEAMS as readonly string[]).includes(req.team)
      ? (req.team as TeamName)
      : 'Product Committee',
    status: 'Draft',
    summary: req.problem.slice(0, 240),
    content: `# ${code}: ${req.title}

## 1. Problem & Business Case
${req.problem}

## 2. Strategic Alignment
- **AI Alignment Score:** ${req.aiAssessment?.alignmentScore ?? 'Pending'}/100 (${req.aiAssessment?.alignmentTier ?? 'Unscored'})
- **Matched Priorities:** ${req.aiAssessment?.matchedPriorities.join(', ') || 'Needs triage mapping'}
- **Impacted Units:** ${req.impactedUnitNames.join(', ') || req.team}

## 3. Compliance & Guardrails
${req.complianceNote || 'Standard Vitara TreeSyt audit logging and role-based approval apply.'}

## 4. Timing & Release Readiness
- **Current Status:** ${req.status}
- **Timing:** ${req.timingLabel || req.nextReview || 'To be estimated after Unit Lead confirmation'}`,
    externalUrl: null,
    linkedRequestIds: [req.id],
  };
}

export async function extractRoadmapWithFirebaseAi(
  rawNotes: string,
  sourceDoc: string,
  settings: AiSettings,
  useLiveFirebaseAi: boolean
): Promise<{
  items: Omit<RoadmapItem, 'id' | 'linkedRequestIds'>[];
  engine: string;
}> {
  if (useLiveFirebaseAi && firebaseApp) {
    try {
      const schema = Schema.object({
        properties: {
          items: Schema.array({
            items: Schema.object({
              properties: {
                code: Schema.string(),
                title: Schema.string(),
                quarter: Schema.enumString({ enum: [...ROADMAP_QUARTERS] }),
                pillar: Schema.string(),
                ownerTeam: Schema.enumString({ enum: [...TEAMS] }),
                status: Schema.enumString({ enum: [...ROADMAP_ITEM_STATUSES] }),
                description: Schema.string(),
              },
            }),
          }),
        },
      });
      const model = buildFirebaseModel(settings, schema);
      if (model) {
        const prompt = `Extract structured roadmap items from these Vitara planning notes or Google Doc text.
<notes>
${rawNotes.slice(0, 12000)}
</notes>
Return up to 20 clean items.`;
        const result = await model.generateContent(prompt);
        const parsed = JSON.parse(result.response.text()) as {
          items?: Array<Omit<RoadmapItem, 'id' | 'linkedRequestIds' | 'sourceDoc' | 'updatedAt'>>;
        };
        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          const nowIso = new Date().toISOString();
          return {
            items: parsed.items.slice(0, 20).map((it) => ({
              ...it,
              sourceDoc,
              updatedAt: nowIso,
            })),
            engine: 'Vitara AI',
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  return {
    items: parseRoadmapText(rawNotes, sourceDoc),
    engine: 'Built-in Parser',
  };
}

export async function generateExecutiveDigestWithFirebaseAi(
  requests: RequestRecord[],
  vision: VisionConfig,
  settings: AiSettings,
  useLiveFirebaseAi: boolean
): Promise<{ digest: string; engine: string }> {
  // N1 Confidentiality: restricted requests must NEVER enter AI prompts or external executive digests
  const publicRequests = requests.filter((r) => r.visibility !== 'restricted');
  const open = publicRequests.filter((r) => isOpenStatus(r.status));
  const stale = open.filter((r) => computeNeedsUpdate(r).needed);
  const committed = open.filter((r) => r.timingType === 'committed');
  const pendingUnitChecks = open.filter((r) =>
    r.impactedUnits.some((u) => u.status === 'pending')
  );

  if (useLiveFirebaseAi && firebaseApp) {
    try {
      const model = buildFirebaseModel(settings);
      if (model) {
        const summaryLines = open
          .slice(0, 20)
          .map(
            (r) =>
              `- ${r.displayId} [${r.status} | ${r.team} | AI ${r.aiAssessment?.alignmentScore ?? '-'}]: ${r.title} (${r.timingLabel || r.nextReview || 'No timing'})`
          )
          .join('\n');
        const prompt = `Write a crisp 10-line Vitara executive update for Google Chat summarizing these open requests against ${vision.quarterLabel}:
Stats: ${open.length} open, ${committed.length} committed, ${stale.length} needing timing updates, ${pendingUnitChecks.length} awaiting Unit Lead checks.
Requests:
${summaryLines}`;
        const result = await model.generateContent(prompt);
        const text = result.response.text().trim();
        if (text.length > 20) {
          return { digest: text, engine: 'Vitara AI' };
        }
      }
    } catch {
      // Deterministic fallback below
    }
  }

  const lines = [
    `*VitaraRequestPortal Executive Digest (${vision.quarterLabel})*`,
    `• Open Requests: *${open.length}* · Committed: *${committed.length}* · Needs Update: *${stale.length}* · Pending Unit Lead Check: *${pendingUnitChecks.length}*`,
    '',
    ...(committed.length > 0
      ? [
          '*Committed Deliveries:*',
          ...committed
            .slice(0, 4)
            .map((r) => `  • ${r.displayId} (${r.team}) — ${r.title} → *${r.timingLabel}*`),
        ]
      : []),
    ...(stale.length > 0
      ? [
          '',
          '*Needs Product Team Timing Refresh:*',
          ...stale
            .slice(0, 5)
            .map((r) => `  • ${r.displayId} (${r.team}) — ${r.title}`),
        ]
      : []),
    '',
    `Portal: ${IS_STAGING ? 'https://vitararequestportal-staging.web.app' : 'https://vitararequestportal.web.app'}`,
  ];

  return { digest: lines.join('\n'), engine: 'Vitara Digest' };
}

export async function analyzeIssuesWithFirebaseAi(
  report: IssuesAnalysisReport,
  settings: AiSettings,
  useLiveFirebaseAi: boolean
): Promise<IssuesAiSynthesis> {
  const topClustersSummary = report.clusters
    .slice(0, 6)
    .map(
      (c, i) =>
        `${i + 1}. [${c.severity}] ${c.title} — ${c.occurrences} hits, ${c.affectedUsers} users, orgs: ${c.affectedOrgs.join(', ')}`
    )
    .join('\n');

  const topEndpointsSummary = report.topEndpoints
    .slice(0, 6)
    .map(
      (e) =>
        `- ${e.method} ${e.endpoint}: ${e.count} fails (${e.errorCodes.join('/')}) — "${e.sampleMessage}"`
    )
    .join('\n');

  if (useLiveFirebaseAi && firebaseApp) {
    try {
      const schema = Schema.object({
        properties: {
          headline: Schema.string(),
          executiveSummary: Schema.string(),
          rootCauseHypotheses: Schema.array({ items: Schema.string() }),
          recommendedSprintActions: Schema.array({ items: Schema.string() }),
        },
      });
      const model = buildFirebaseModel(settings, schema);
      if (model) {
        const prompt = `You are a Vitara Operations & Mobile Support Analyst reviewing TreeSyt field issue reports (${report.env} workspace, last ${report.days} days). Write in clear, plain business language with zero engineering jargon.
Summary numbers:
- User Reports: ${report.kpis.totalUserReports} (${report.kpis.openUserReports} open, ${report.kpis.resolvedRatePercent}% resolved)
- Connection Errors: ${report.kpis.totalNetworkErrors} (${report.kpis.criticalNetwork5xx} server failures, ${report.kpis.authFailures4xx} sign-in failures)
- Attached Screenshots & Logs: ${report.kpis.totalStorageFiles} files (${formatBytes(report.kpis.totalStorageBytes)}), ${report.kpis.missingStorageRefs} incomplete uploads

Top Issue Groups:
${topClustersSummary || 'None'}

Most Affected Connections:
${topEndpointsSummary || 'None'}

Provide a crisp headline, concise 2-3 sentence executiveSummary, 3 plain-language rootCauseHypotheses, and 3 concrete recommendedSprintActions.`;
        const result = await model.generateContent(prompt);
        const parsed = JSON.parse(result.response.text()) as {
          headline?: string;
          executiveSummary?: string;
          rootCauseHypotheses?: string[];
          recommendedSprintActions?: string[];
        };
        if (parsed.headline && parsed.executiveSummary) {
          return {
            headline: parsed.headline.trim(),
            executiveSummary: parsed.executiveSummary.trim(),
            rootCauseHypotheses: Array.isArray(parsed.rootCauseHypotheses)
              ? parsed.rootCauseHypotheses.slice(0, 5)
              : [],
            recommendedSprintActions: Array.isArray(parsed.recommendedSprintActions)
              ? parsed.recommendedSprintActions.slice(0, 5)
              : [],
            engine: 'Vitara AI',
          };
        }
      }
    } catch {
      // Fall back to deterministic analysis below
    }
  }

  const topCluster = report.clusters[0];
  const topEndpoint = report.topEndpoints[0];

  return {
    headline: topCluster
      ? `${topCluster.severity} priority: ${topCluster.title} (${report.kpis.totalUserReports} reports, ${report.kpis.totalNetworkErrors} connection errors)`
      : `TreeSyt Mobile (${report.env}): ${report.kpis.totalUserReports} user reports & ${report.kpis.totalNetworkErrors} connection errors`,
    executiveSummary: `Over the last ${report.days} days across ${report.kpis.uniqueOrganisations} organisation(s) and ${report.kpis.uniqueAffectedUsers} unique field user(s), ${report.kpis.openUserReports} user issue reports remain open and ${report.kpis.criticalNetwork5xx} server errors were recorded. Attached files include ${report.kpis.totalStorageFiles} verified screenshot/log file(s) (${formatBytes(report.kpis.totalStorageBytes)})${report.kpis.missingStorageRefs > 0 ? ` alongside ${report.kpis.missingStorageRefs} incomplete upload(s)` : ''}.`,
    rootCauseHypotheses: [
      topEndpoint
        ? `Top affected connection: ${topEndpoint.method} ${topEndpoint.endpoint} (${topEndpoint.count} failures, codes ${topEndpoint.errorCodes.join('/')}) causing retries and delays.`
        : 'Isolated mobile workflow timeouts without a single dominant failure point.',
      topCluster
        ? `${topCluster.title} accounts for ${topCluster.occurrences} open report(s) across ${topCluster.affectedOrgs.join(', ') || 'field units'}.`
        : 'Low report volume across distributed mobile app builds.',
      report.kpis.missingStorageRefs > 0
        ? `${report.kpis.missingStorageRefs} attachment reference(s) failed file lookup, indicating interrupted uploads on weak field signal.`
        : 'All referenced screenshots and diagnostic logs loaded cleanly.',
    ],
    recommendedSprintActions: [
      topCluster
        ? topCluster.attachmentCount > 0
          ? `Promote "${topCluster.title}" to a P1 team request and include its ${topCluster.attachmentCount} attached file(s).`
          : `Promote "${topCluster.title}" to a P1 team request for upcoming sprint planning.`
        : 'Continue daily issue monitoring and keep open items reviewed on schedule.',
      topEndpoint
        ? `Add safer retry handling and timeout resilience on ${topEndpoint.method} ${topEndpoint.endpoint}.`
        : 'Maintain existing connection health alerts.',
      report.kpis.authFailures4xx > 0
        ? `Review sign-in session refresh and offline login persistence to eliminate ${report.kpis.authFailures4xx} sign-in error(s).`
        : 'Verify mobile image compression settings to minimize failed uploads on weak rural connections.',
    ],
    engine: 'Built-in Analyzer',
  };
}
