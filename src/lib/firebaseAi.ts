import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  VertexAIBackend,
} from 'firebase/ai';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { translateStatus, translateTeam, translateTier } from '@/domain/i18n';
import { parseRoadmapText } from '@/domain/roadmapParser';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import { formatBytes, formatPlainServiceArea } from '@/domain/issuesAnalysis';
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
  useLiveFirebaseAi: boolean,
  lang: 'en' | 'fr' = 'en'
): Promise<DraftedRequestResult> {
  const clean = roughIdea.trim();
  const isFr = lang === 'fr';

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
Write the title and problem in ${isFr ? 'natural French' : 'clear plain English'}.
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
      : `${isFr ? 'Améliorer' : 'Improve'} ${clean.slice(0, 90)}`;
  const problem =
    clean.length >= 20
      ? clean
      : isFr
        ? `${clean}. Entraîne actuellement des relances manuelles et nécessite un suivi structuré dans TreeSyt / Vitara.`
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
  useLiveFirebaseAi: boolean,
  lang: 'en' | 'fr' = 'en'
): Promise<Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'>> {
  const code = `SPEC-${req.displayId.replace(/[^A-Z0-9]/gi, '').slice(0, 8)}`;
  const isFr = lang === 'fr';

  // N1 Confidentiality: never send restricted requests to external AI models
  if (useLiveFirebaseAi && firebaseApp && req.visibility !== 'restricted') {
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
        const prompt = `Write a concise, production-ready Vitara Product Requirements Document (Markdown) in ${isFr ? 'natural French' : 'clear plain English'} for this request.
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

  const fallbackContent = isFr
    ? `# ${code} : ${req.title}

## 1. Problème opérationnel et contexte
${req.problem}

## 2. Alignement stratégique
- **Score d’alignement IA :** ${req.aiAssessment?.alignmentScore ?? 'En attente'}/100 (${
        req.aiAssessment
          ? translateTier(req.aiAssessment.alignmentTier, 'fr')
          : 'Non évalué'
      })
- **Priorités correspondantes :** ${req.aiAssessment?.matchedPriorities.join(', ') || 'À relier lors du tri'}
- **Unités concernées :** ${
        req.impactedUnitNames.length > 0
          ? req.impactedUnitNames.map((u) => translateTeam(u, 'fr')).join(', ')
          : translateTeam(req.team, 'fr')
      }

## 3. Conformité et garde-fous
${req.complianceNote || 'Les règles standard d’audit TreeSyt et d’approbation par rôle de Vitara s’appliquent.'}

## 4. Délai et préparation à la livraison
- **Statut actuel :** ${translateStatus(req.status, 'fr')}
- **Délai :** ${req.timingLabel || req.nextReview || 'À estimer après validation des chefs d’unité'}`
    : `# ${code}: ${req.title}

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
- **Timing:** ${req.timingLabel || req.nextReview || 'To be estimated after Unit Lead confirmation'}`;

  return {
    code,
    title: `${req.displayId}: ${req.title}`.slice(0, 160),
    ownerTeam: (TEAMS as readonly string[]).includes(req.team)
      ? (req.team as TeamName)
      : 'Product Committee',
    status: 'Draft',
    summary: req.problem.slice(0, 240),
    content: fallbackContent,
    externalUrl: null,
    linkedRequestIds: req.visibility === 'restricted' ? [] : [req.id],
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
  useLiveFirebaseAi: boolean,
  lang: 'en' | 'fr' = 'en'
): Promise<{ digest: string; engine: string }> {
  const isFr = lang === 'fr';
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
        const prompt = `Write a crisp 10-line Vitara executive update in ${isFr ? 'natural French' : 'clear plain English'} for Google Chat summarizing these open requests against ${vision.quarterLabel}:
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

  const lines = isFr
    ? [
        `*Synthèse exécutive VitaraRequestPortal (${vision.quarterLabel})*`,
        `• Demandes ouvertes : *${open.length}* · Confirmées : *${committed.length}* · À actualiser : *${stale.length}* · Validations d’unité en attente : *${pendingUnitChecks.length}*`,
        '',
        ...(committed.length > 0
          ? [
              '*Livraisons confirmées :*',
              ...committed
                .slice(0, 4)
                .map(
                  (r) =>
                    `  • ${r.displayId} (${translateTeam(r.team, 'fr')}) — ${r.title} → *${r.timingLabel}*`
                ),
            ]
          : []),
        ...(stale.length > 0
          ? [
              '',
              '*Estimations à actualiser par l’équipe produit :*',
              ...stale
                .slice(0, 5)
                .map(
                  (r) =>
                    `  • ${r.displayId} (${translateTeam(r.team, 'fr')}) — ${r.title}`
                ),
            ]
          : []),
        '',
        `Portail : ${IS_STAGING ? 'https://vitararequestportal-staging.web.app' : 'https://vitararequestportal.web.app'}`,
      ]
    : [
        `*VitaraRequestPortal Executive Digest (${vision.quarterLabel})*`,
        `• Open Requests: *${open.length}* · Committed: *${committed.length}* · Needs Update: *${stale.length}* · Pending Unit Lead Check: *${pendingUnitChecks.length}*`,
        '',
        ...(committed.length > 0
          ? [
              '*Committed Deliveries:*',
              ...committed
                .slice(0, 4)
                .map(
                  (r) =>
                    `  • ${r.displayId} (${r.team}) — ${r.title} → *${r.timingLabel}*`
                ),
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
  useLiveFirebaseAi: boolean,
  lang: 'en' | 'fr' = 'en'
): Promise<IssuesAiSynthesis> {
  const isFr = lang === 'fr';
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
        const prompt = `You are a Vitara Operations & Mobile Support Analyst reviewing TreeSyt field issue reports (${report.env} workspace, last ${report.days} days). Write in clear, plain business ${isFr ? 'French' : 'English'} with zero engineering jargon.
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

  if (isFr) {
    const severityFr: Record<'Critical' | 'High' | 'Medium' | 'Low', string> = {
      Critical: 'Critique',
      High: 'Haute',
      Medium: 'Moyenne',
      Low: 'Faible',
    };
    const envLabelFr =
      report.env === 'production'
        ? 'Production'
        : report.env === 'dev'
          ? 'Test / Staging'
          : 'Principale';
    const topAreaFr = topEndpoint
      ? formatPlainServiceArea(topEndpoint.endpoint, 'fr')
      : null;

    return {
      headline: topCluster
        ? `Priorité ${severityFr[topCluster.severity]} : ${topCluster.title} (${report.kpis.totalUserReports} signalements, ${report.kpis.totalNetworkErrors} erreurs de connexion)`
        : `TreeSyt Mobile (${envLabelFr}) : ${report.kpis.totalUserReports} signalements et ${report.kpis.totalNetworkErrors} erreurs de connexion`,
      executiveSummary: `Sur les ${report.days} derniers jours à travers ${report.kpis.uniqueOrganisations} organisation(s) et ${report.kpis.uniqueAffectedUsers} agent(s) terrain, ${report.kpis.openUserReports} signalement(s) restent ouverts et ${report.kpis.criticalNetwork5xx} erreur(s) serveur ont été enregistrées. Les pièces jointes comptent ${report.kpis.totalStorageFiles} fichier(s) vérifié(s) (${formatBytes(report.kpis.totalStorageBytes)})${
        report.kpis.missingStorageRefs > 0
          ? ` ainsi que ${report.kpis.missingStorageRefs} envoi(s) incomplet(s)`
          : ''
      }.`,
      rootCauseHypotheses: [
        topEndpoint && topAreaFr
          ? `Connexion la plus touchée : ${topAreaFr} (${topEndpoint.count} échecs, codes ${topEndpoint.errorCodes.join('/')}), provoquant des reprises et des délais.`
          : 'Ralentissements mobiles isolés sans point de défaillance unique dominant.',
        topCluster
          ? `« ${topCluster.title} » regroupe ${topCluster.occurrences} signalement(s) ouvert(s) dans ${topCluster.affectedOrgs.join(', ') || 'les équipes terrain'}.`
          : 'Faible volume d’incidents réparti sur plusieurs versions mobiles.',
        report.kpis.missingStorageRefs > 0
          ? `${report.kpis.missingStorageRefs} référence(s) de pièce jointe sont introuvables, signe d’envois interrompus en zone de faible réseau.`
          : 'Toutes les captures d’écran et journaux de diagnostic référencés ont été chargés correctement.',
      ],
      recommendedSprintActions: [
        topCluster
          ? topCluster.attachmentCount > 0
            ? `Transformer « ${topCluster.title} » en demande prioritaire P1 en joignant ses ${topCluster.attachmentCount} fichier(s).`
            : `Transformer « ${topCluster.title} » en demande prioritaire P1 pour la prochaine planification de cycle.`
          : 'Poursuivre le suivi quotidien des incidents et maintenir la revue régulière des éléments ouverts.',
        topEndpoint && topAreaFr
          ? `Renforcer la gestion des reprises et délais d’expiration sur ${topAreaFr}.`
          : 'Maintenir les alertes actuelles de disponibilité des connexions.',
        report.kpis.authFailures4xx > 0
          ? `Vérifier le renouvellement de session et la persistance hors ligne pour éliminer ${report.kpis.authFailures4xx} erreur(s) d’accès.`
          : 'Vérifier la compression d’images mobiles pour limiter les échecs d’envoi sur les réseaux ruraux faibles.',
      ],
      engine: 'Analyseur intégré',
    };
  }

  return {
    headline: topCluster
      ? `${topCluster.severity} priority: ${topCluster.title} (${report.kpis.totalUserReports} reports, ${report.kpis.totalNetworkErrors} connection errors)`
      : `TreeSyt Mobile (${report.env}): ${report.kpis.totalUserReports} user reports & ${report.kpis.totalNetworkErrors} connection errors`,
    executiveSummary: `Over the last ${report.days} days across ${report.kpis.uniqueOrganisations} organisation(s) and ${report.kpis.uniqueAffectedUsers} unique field user(s), ${report.kpis.openUserReports} user issue reports remain open and ${report.kpis.criticalNetwork5xx} server errors were recorded. Attached files include ${report.kpis.totalStorageFiles} verified screenshot/log file(s) (${formatBytes(report.kpis.totalStorageBytes)})${report.kpis.missingStorageRefs > 0 ? ` alongside ${report.kpis.missingStorageRefs} incomplete upload(s)` : ''}.`,
    rootCauseHypotheses: [
      topEndpoint
        ? `Top affected connection: ${formatPlainServiceArea(topEndpoint.endpoint, 'en')} (${topEndpoint.count} failures, codes ${topEndpoint.errorCodes.join('/')}) causing retries and delays.`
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
        ? `Add safer retry handling and timeout resilience on ${formatPlainServiceArea(topEndpoint.endpoint, 'en')}.`
        : 'Maintain existing connection health alerts.',
      report.kpis.authFailures4xx > 0
        ? `Review sign-in session refresh and offline login persistence to eliminate ${report.kpis.authFailures4xx} sign-in error(s).`
        : 'Verify mobile image compression settings to minimize failed uploads on weak rural connections.',
    ],
    engine: 'Built-in Analyzer',
  };
}
