import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  VertexAIBackend,
} from 'firebase/ai';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { exportPortalWorkbook } from '@/domain/excelUtils';
import {
  translateStatus,
  translateTeam,
  translateTier,
  type PortalLang,
  type PortalLocale,
} from '@/domain/i18n';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import {
  REQUEST_STATUSES,
  REQUESTER_PRIORITIES,
  TEAMS,
  type AiAssessment,
  type AiSettings,
  type ConnectorPublicConfig,
  type DecisionFramework,
  type PrdDocument,
  type RequestRecord,
  type RequestStatus,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import { firebaseApp } from './firebase';
import {
  draftPrdWithFirebaseAi,
  draftRequestWithFirebaseAi,
} from './firebaseAi';

export type PortalToolCategory =
  | 'requests'
  | 'strategy'
  | 'product'
  | 'tools';

export interface ChatRequestDraft {
  title: string;
  problem: string;
  team: TeamName;
  priority: (typeof REQUESTER_PRIORITIES)[number];
  impactedUnits: TeamName[];
  visibility: 'team' | 'restricted';
  assessment: AiAssessment;
}

export interface ChatRequestRef {
  id: string;
  displayId: string;
  title: string;
  status: RequestStatus;
  team: string;
  aiScore: number | null;
}

export interface PortalToolSpec {
  name: string;
  label: string;
  category: PortalToolCategory;
  description: string;
  examplePrompt: string;
  adminOnly?: boolean;
}

export type PortalTabTarget =
  | 'requests'
  | 'vision'
  | 'product'
  | 'issues'
  | 'intake'
  | 'notifications'
  | 'admin';

export interface PortalToolContext {
  uid: string;
  displayName: string;
  locale?: PortalLocale;
  lang?: PortalLang;
  isLive: boolean;
  isAdmin: boolean;
  canViewVision: boolean;
  canViewProductHub: boolean;
  canViewFieldIssues: boolean;
  canViewAiTools: boolean;
  canExportData: boolean;
  allowedTabs: PortalTabTarget[];
  requests: RequestRecord[];
  vision: VisionConfig;
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  aiSettings: AiSettings;
  connectors: ConnectorPublicConfig[];
  createRequest: (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source?: string;
  }) => Promise<{
    id: string;
    displayId: string;
    aiAssessment: AiAssessment;
  }>;
  toggleWatch: (requestId: string) => Promise<void>;
  upsertPrd: (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
  ) => Promise<void>;
  testConnector: (connectorId: string) => Promise<{
    ok: boolean;
    statusCode: number;
    detail: string;
  }>;
  runAutomationSweep: () => Promise<{
    openCount: number;
    staleCount: number;
    pendingUnits: string[];
    summary: string;
  }>;
  navigateTab: (tab: PortalTabTarget) => void;
  openRequest: (requestId: string) => void;
  openSubmitWithPrefill: (prefill: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
  }) => void;
}

export interface PortalToolResult {
  toolName: string;
  toolLabel: string;
  ok: boolean;
  reply: string;
  draft?: ChatRequestDraft;
  requestRefs?: ChatRequestRef[];
  suggestedPrompts?: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  toolLabel?: string;
  draft?: ChatRequestDraft;
  draftSubmittedId?: string;
  requestRefs?: ChatRequestRef[];
  suggestedPrompts?: string[];
}

export interface AssistantTurnResult {
  reply: string;
  toolName?: string;
  toolLabel?: string;
  draft?: ChatRequestDraft;
  requestRefs?: ChatRequestRef[];
  suggestedPrompts?: string[];
}

const ALL_TOOL_DEFS: Array<
  PortalToolSpec & { isAllowed: (ctx: PortalToolContext) => boolean }
> = [
  {
    name: 'draft_request',
    label: 'Draft Request from Plain Text',
    category: 'requests',
    description:
      'Turns your explanation into a structured request with predicted AI score and impacted teams.',
    examplePrompt:
      'We need offline bag weight alerts in the warehouse so Inventory Officers catch mismatches immediately.',
    isAllowed: () => true,
  },
  {
    name: 'create_request',
    label: 'Create & Submit Request',
    category: 'requests',
    description:
      'Submits a ready request straight into the portal, runs AI scoring, and notifies impacted Unit Leads.',
    examplePrompt: 'Submit the drafted request now',
    isAllowed: () => true,
  },
  {
    name: 'search_requests',
    label: 'Find & Filter Requests',
    category: 'requests',
    description:
      'Searches visible requests by team, status, update needed, unit check, or keywords.',
    examplePrompt: 'Show open requests that need an update',
    isAllowed: () => true,
  },
  {
    name: 'get_request_details',
    label: 'Inspect Request Details',
    category: 'requests',
    description:
      'Looks up a specific request by ID (such as L1 or REQ-015) with timing, owner, and latest update.',
    examplePrompt: 'What is the status of REQ-015?',
    isAllowed: () => true,
  },
  {
    name: 'toggle_watch_request',
    label: 'Watch or Unwatch Request',
    category: 'requests',
    description:
      'Subscribes or unsubscribes you from notifications when a request evolves.',
    examplePrompt: 'Watch REQ-015 for updates',
    isAllowed: () => true,
  },
  {
    name: 'get_portal_summary',
    label: 'Portfolio Overview',
    category: 'requests',
    description:
      'Summarizes open requests, items needing updates, average alignment score, and urgent priorities.',
    examplePrompt: 'Give me a quick overview of all requests',
    isAllowed: () => true,
  },
  {
    name: 'get_vision_priorities',
    label: 'Company Vision & Priorities',
    category: 'strategy',
    description:
      'Reads the active quarter Vision Statement and ranked company goals.',
    examplePrompt: 'What are our top company priorities right now?',
    isAllowed: (ctx) => ctx.canViewVision,
  },
  {
    name: 'get_sprint_candidates',
    label: 'Sprint Candidate Ranking',
    category: 'product',
    description:
      'Lists highest-scoring open requests ready for the next sprint alongside team capacity.',
    examplePrompt: 'Show top sprint planning candidates',
    isAllowed: (ctx) => ctx.canViewProductHub,
  },
  {
    name: 'draft_prd_for_request',
    label: 'Draft Product Spec',
    category: 'product',
    description:
      'Generates a full Product Spec for a request ID and saves it to the Product Hub.',
    examplePrompt: 'Draft a product spec for REQ-015',
    adminOnly: true,
    isAllowed: (ctx) => ctx.isAdmin && ctx.canViewProductHub,
  },
  {
    name: 'export_excel_workbook',
    label: 'Export Excel Workbook',
    category: 'tools',
    description:
      'Downloads the formatted multi-sheet Excel report covering requests, roadmap, and priorities.',
    examplePrompt: 'Export requests to Excel',
    isAllowed: (ctx) => ctx.canExportData,
  },
  {
    name: 'list_connected_tools',
    label: 'View Connected Tools',
    category: 'tools',
    description:
      'Lists active integrations like Google Chat, Google Sheets, Slack, and Microsoft Teams.',
    examplePrompt: 'Which connected tools are active?',
    isAllowed: (ctx) => ctx.canViewAiTools,
  },
  {
    name: 'test_connected_tool',
    label: 'Test Connected Tool',
    category: 'tools',
    description:
      'Sends a test alert to a configured tool like Google Chat or Slack.',
    examplePrompt: 'Test the Google Chat connection',
    adminOnly: true,
    isAllowed: (ctx) => ctx.isAdmin && ctx.canViewAiTools,
  },
  {
    name: 'run_weekly_check',
    label: 'Run Weekly Timing Check',
    category: 'tools',
    description:
      'Scans open requests for overdue estimates and pending Unit Lead checks immediately.',
    examplePrompt: 'Run the weekly timing check now',
    adminOnly: true,
    isAllowed: (ctx) => ctx.isAdmin && ctx.canViewAiTools,
  },
  {
    name: 'navigate_portal',
    label: 'Open Portal Section',
    category: 'requests',
    description:
      'Switches directly to Vision, Product Hub, Field Issues, AI & Tools, or Notifications.',
    examplePrompt: 'Open the Vision section',
    isAllowed: () => true,
  },
];

const TOOL_FR_META: Record<
  string,
  { label: string; description: string; examplePrompt: string }
> = {
  draft_request: {
    label: 'Rédiger une demande en texte libre',
    description:
      'Transforme votre explication en demande structurée avec score IA et équipes concernées.',
    examplePrompt:
      'Nous avons besoin d’alertes hors ligne sur le poids des sacs en entrepôt.',
  },
  create_request: {
    label: 'Créer et soumettre la demande',
    description:
      'Envoie la demande dans le portail, calcule le score IA et avertit les chefs d’unité.',
    examplePrompt: 'Créer cette demande maintenant',
  },
  search_requests: {
    label: 'Rechercher et filtrer',
    description:
      'Filtre les demandes visibles par équipe, statut, mise à jour ou mot-clé.',
    examplePrompt: 'Afficher les demandes qui nécessitent une mise à jour',
  },
  get_request_details: {
    label: 'Consulter une demande',
    description:
      'Affiche le détail, le statut, les délais et la dernière note d’un identifiant précis.',
    examplePrompt: 'Quel est le statut de REQ-015 ?',
  },
  toggle_watch_request: {
    label: 'Suivre ou ne plus suivre',
    description:
      'Active ou désactive les notifications lors de l’évolution d’une demande.',
    examplePrompt: 'Suivre REQ-015',
  },
  get_portal_summary: {
    label: 'Vue d’ensemble',
    description:
      'Résume les demandes ouvertes, les retards éventuels et le score d’alignement moyen.',
    examplePrompt: 'Donne-moi un résumé global des demandes',
  },
  get_vision_priorities: {
    label: 'Vision & Priorités clés',
    description:
      'Affiche la vision actuelle de Vitara et les priorités trimestrielles classées.',
    examplePrompt: 'Quelles sont les priorités actuelles de l’entreprise ?',
  },
  get_sprint_candidates: {
    label: 'Candidats pour le prochain cycle',
    description:
      'Liste les meilleures demandes ouvertes selon les règles de classement et la capacité.',
    examplePrompt: 'Afficher les meilleurs candidats du cycle',
  },
  draft_prd_for_request: {
    label: 'Rédiger une spécification produit',
    description:
      'Génère une spécification détaillée et l’enregistre dans l’Espace Produit.',
    examplePrompt: 'Rédiger une spécification pour REQ-015',
  },
  export_excel_workbook: {
    label: 'Exporter vers Excel (.xlsx)',
    description:
      'Télécharge le classeur Excel complet (demandes, feuille de route et priorités).',
    examplePrompt: 'Exporter les demandes vers Excel',
  },
  list_connected_tools: {
    label: 'Voir les outils connectés',
    description:
      'Liste les intégrations actives (Google Chat, Sheets, Slack, Microsoft Teams).',
    examplePrompt: 'Quels outils connectés sont actifs ?',
  },
  test_connected_tool: {
    label: 'Tester un outil connecté',
    description:
      'Envoie un message test vers un outil configuré comme Google Chat ou Slack.',
    examplePrompt: 'Tester la connexion Google Chat',
  },
  run_weekly_check: {
    label: 'Lancer le contrôle hebdomadaire',
    description:
      'Analyse immédiatement les estimations dépassées et validations d’unité en attente.',
    examplePrompt: 'Lancer la vérification hebdomadaire maintenant',
  },
  navigate_portal: {
    label: 'Ouvrir une section',
    description:
      'Ouvre directement Vision, Espace Produit, Incidents Terrain, IA & Outils ou Notifications.',
    examplePrompt: 'Ouvrir la section Vision',
  },
};

export function getAvailablePortalTools(
  ctx: PortalToolContext
): PortalToolSpec[] {
  const isFr = ctx.lang === 'fr';
  return ALL_TOOL_DEFS.filter((t) => t.isAllowed(ctx)).map(
    ({ isAllowed: _ignored, ...spec }) => {
      const fr = isFr ? TOOL_FR_META[spec.name] : undefined;
      return fr ? { ...spec, ...fr } : spec;
    }
  );
}

function detectResponseLang(text: string, ctx: PortalToolContext): PortalLang {
  if (
    /\b(bonjour|salut|bonsoir|merci|nous avons besoin|créer|demande|résumé|aperçu|priorités|exporter|suivre|statut|entrepôt|équipe|problème|besoin|outils|vérification|ouvrir|afficher|chercher|quels|quelles)\b/i.test(
      text
    )
  ) {
    return 'fr';
  }
  return ctx.lang === 'fr' ? 'fr' : 'en';
}

function toRequestRef(r: RequestRecord): ChatRequestRef {
  return {
    id: r.id,
    displayId: r.displayId,
    title: r.title,
    status: r.status,
    team: r.team,
    aiScore: r.aiAssessment?.alignmentScore ?? null,
  };
}

function normalizeTeam(raw: string | undefined): TeamName {
  if (!raw) return 'Ops';
  const clean = raw.trim().toLowerCase();
  for (const t of TEAMS) {
    if (t.toLowerCase() === clean) return t;
  }
  if (clean.includes('logi') || clean.includes('warehouse') || clean.includes('stock')) {
    return 'Logistics';
  }
  if (clean.includes('fin') || clean.includes('pay') || clean.includes('commission')) {
    return 'Finance';
  }
  if (clean.includes('bd') || clean.includes('business') || clean.includes('partner')) {
    return 'BD';
  }
  if (clean.includes('conserv') || clean.includes('green') || clean.includes('forest')) {
    return 'Conservation';
  }
  if (clean.includes('eng') || clean.includes('tech') || clean.includes('mobile')) {
    return 'Engineering';
  }
  if (clean.includes('product')) return 'Product Committee';
  return 'Ops';
}

function normalizePriority(
  raw: string | undefined
): (typeof REQUESTER_PRIORITIES)[number] {
  if (!raw) return 'Requester scored P2';
  const upper = raw.toUpperCase();
  if (upper.includes('P1') || upper.includes('URGENT') || upper.includes('HIGH')) {
    return 'Requester scored P1';
  }
  if (upper.includes('P3') || upper.includes('LOW')) {
    return 'Requester scored P3';
  }
  if (upper.includes('P2')) return 'Requester scored P2';
  return 'Not yet assigned';
}

function findRequestByQuery(
  requests: RequestRecord[],
  ref: string
): RequestRecord | undefined {
  const clean = ref.trim().toLowerCase();
  if (!clean) return undefined;
  return (
    requests.find((r) => r.displayId.toLowerCase() === clean) ??
    requests.find((r) => r.id.toLowerCase() === clean) ??
    requests.find((r) => r.title.toLowerCase().includes(clean))
  );
}

export async function executePortalTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: PortalToolContext,
  overrideLang?: PortalLang
): Promise<PortalToolResult> {
  const isFr = (overrideLang ?? ctx.lang) === 'fr';
  const spec = ALL_TOOL_DEFS.find((t) => t.name === toolName);
  const localizedLabel =
    isFr && spec && TOOL_FR_META[spec.name]
      ? TOOL_FR_META[spec.name].label
      : spec?.label;

  if (!spec || !spec.isAllowed(ctx)) {
    return {
      toolName,
      toolLabel: localizedLabel ?? (isFr ? 'Action portail' : 'Portal Action'),
      ok: false,
      reply: isFr
        ? 'Cette action n’est pas activée pour votre rôle. Demandez-moi plutôt de rédiger une demande, rechercher un dossier ou afficher un résumé.'
        : 'That action is not enabled for your current role. You can ask me to draft a request, look up an item, or show an overview.',
      suggestedPrompts: isFr
        ? [
            'Donne-moi un résumé global des demandes',
            'Afficher les demandes qui nécessitent une mise à jour',
          ]
        : [
            'Give me a quick overview of all requests',
            'Show open requests that need an update',
          ],
    };
  }

  try {
    switch (toolName) {
      case 'draft_request': {
        const roughText = String(
          args.description ?? args.text ?? args.problem ?? args.title ?? ''
        ).trim();
        if (roughText.length < 8) {
          return {
            toolName,
            toolLabel: localizedLabel ?? spec.label,
            ok: false,
            reply: isFr
              ? 'Décrivez en une ou deux phrases votre besoin ou le problème rencontré afin que je rédige une demande complète.'
              : 'Please share a sentence or two about what you need or what problem is happening so I can draft the request accurately.',
          };
        }

        const drafted = await draftRequestWithFirebaseAi(
          roughText,
          ctx.vision,
          ctx.roadmap,
          ctx.framework,
          ctx.aiSettings,
          ctx.isLive
        );

        const title = String(args.title ?? drafted.title)
          .trim()
          .slice(0, 160);
        const problem = String(args.problem ?? drafted.problem)
          .trim()
          .slice(0, 3000);
        const safeTitle =
          title.length >= 5
            ? title
            : `${isFr ? 'Améliorer' : 'Improve'} ${title}`.slice(0, 160);
        const safeProblem =
          problem.length >= 10
            ? problem
            : `${problem} — ${
                isFr
                  ? 'Nécessite un suivi structuré dans les processus Vitara.'
                  : 'Needs structured tracking in Vitara workflows.'
              }`;

        const team = args.team
          ? normalizeTeam(String(args.team))
          : drafted.team;
        const priority = args.priority
          ? normalizePriority(String(args.priority))
          : drafted.priority;

        const assessment = computeDeterministicAlignment(
          {
            title: safeTitle,
            problem: safeProblem,
            team,
            priority,
            requestedImpactedUnits: drafted.impactedUnits,
          },
          ctx.vision,
          ctx.roadmap,
          ctx.framework
        );

        const draft: ChatRequestDraft = {
          title: safeTitle,
          problem: safeProblem,
          team,
          priority,
          impactedUnits: assessment.impactedUnits,
          visibility: 'team',
          assessment,
        };

        return {
          toolName,
          toolLabel: localizedLabel ?? spec.label,
          ok: true,
          reply: isFr
            ? `J’ai préparé une demande pour **${translateTeam(draft.team, 'fr')}** avec un score d’alignement IA estimé à **${draft.assessment.alignmentScore}/100 (${translateTier(draft.assessment.alignmentTier, 'fr')})**. Vous pouvez modifier chaque champ ci-dessous puis cliquer sur **Créer la demande**.`
            : `I drafted a request for **${draft.team}** with an estimated AI alignment score of **${draft.assessment.alignmentScore}/100 (${draft.assessment.alignmentTier})**. You can fine-tune any field below and click **Create Request**.`,
          draft,
          suggestedPrompts: isFr
            ? [
                'Créer cette demande maintenant',
                'Quelles sont les priorités actuelles de l’entreprise ?',
              ]
            : [
                'Create this request now',
                'Show active company priorities',
              ],
        };
      }

      case 'create_request': {
        const title = String(args.title ?? '').trim().slice(0, 160);
        const problem = String(args.problem ?? '').trim().slice(0, 3000);
        if (title.length < 5 || problem.length < 10) {
          return {
            toolName,
            toolLabel: localizedLabel ?? spec.label,
            ok: false,
            reply: isFr
              ? 'Une demande nécessite un titre (au moins 5 caractères) et une description du besoin (au moins 10 caractères).'
              : 'A request needs a short title (at least 5 characters) and a description of the problem (at least 10 characters).',
          };
        }
        const team = normalizeTeam(args.team ? String(args.team) : undefined);
        const priority = normalizePriority(
          args.priority ? String(args.priority) : undefined
        );
        const visibility =
          args.visibility === 'restricted' ? 'restricted' : 'team';
        const impactedUnits = Array.isArray(args.impactedUnits)
          ? args.impactedUnits
              .map((u) => String(u))
              .filter((u): u is TeamName =>
                (TEAMS as readonly string[]).includes(u)
              )
              .slice(0, 6)
          : [];

        const res = await ctx.createRequest({
          title,
          problem,
          team,
          priority,
          visibility,
          impactedUnits,
          source: 'Vitara AI Assistant',
        });

        return {
          toolName,
          toolLabel: localizedLabel ?? spec.label,
          ok: true,
          reply: isFr
            ? `Demande **${res.displayId} : ${title}** créée pour **${translateTeam(team, 'fr')}**. Score obtenu : **${res.aiAssessment.alignmentScore}/100 (${translateTier(res.aiAssessment.alignmentTier, 'fr')})**, avec notification aux chefs d’unité concernés.`
            : `Created **${res.displayId}: ${title}** for **${team}**. It scored **${res.aiAssessment.alignmentScore}/100 (${res.aiAssessment.alignmentTier})** and notified any affected Unit Leads.`,
          requestRefs: [
            {
              id: res.id,
              displayId: res.displayId,
              title,
              status: 'Submitted',
              team,
              aiScore: res.aiAssessment.alignmentScore,
            },
          ],
          suggestedPrompts: isFr
            ? [
                `Voir les détails de ${res.displayId}`,
                'Donne-moi un résumé global des demandes',
              ]
            : [
                `Show details for ${res.displayId}`,
                'Give me a quick overview of all requests',
              ],
        };
      }

      case 'search_requests': {
        const queryText = String(args.query ?? '').trim().toLowerCase();
        const teamArg = args.team ? normalizeTeam(String(args.team)) : null;
        const statusArg =
          typeof args.status === 'string' &&
          (REQUEST_STATUSES as readonly string[]).includes(args.status)
            ? (args.status as RequestStatus)
            : null;
        const onlyNeedsUpdate = Boolean(args.needsUpdate);
        const onlyUnitCheck = Boolean(args.unitCheck);
        const onlyOpen = Boolean(args.openOnly);
        const minScore = Number(args.minScore ?? 0) || 0;

        const matches = ctx.requests.filter((r) => {
          if (teamArg && r.team !== teamArg && !r.impactedUnitNames.includes(teamArg)) {
            return false;
          }
          if (statusArg && r.status !== statusArg) return false;
          if (onlyOpen && !isOpenStatus(r.status)) return false;
          if (onlyNeedsUpdate && !computeNeedsUpdate(r).needed) return false;
          if (
            onlyUnitCheck &&
            (!isOpenStatus(r.status) ||
              !r.impactedUnits.some((u) => u.status === 'pending'))
          ) {
            return false;
          }
          if (minScore > 0 && (r.aiAssessment?.alignmentScore ?? 0) < minScore) {
            return false;
          }
          if (queryText) {
            const hay =
              `${r.displayId} ${r.title} ${r.problem} ${r.team} ${r.requesterName}`.toLowerCase();
            if (!hay.includes(queryText)) return false;
          }
          return true;
        });

        const top = matches.slice(0, 6);
        if (top.length === 0) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: true,
            reply:
              'I could not find any visible requests matching those criteria. Would you like to create a new request instead?',
            suggestedPrompts: [
              'Show all open requests',
              'Draft a new request',
            ],
          };
        }

        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Found **${matches.length}** matching request(s)${
            matches.length > 6 ? ' (showing top 6)' : ''
          }. Click any item below to inspect full details:`,
          requestRefs: top.map(toRequestRef),
          suggestedPrompts: [
            `Inspect ${top[0].displayId}`,
            `Watch ${top[0].displayId}`,
          ],
        };
      }

      case 'get_request_details': {
        const refText = String(args.requestRef ?? args.id ?? '').trim();
        const found = findRequestByQuery(ctx.requests, refText);
        if (!found) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: false,
            reply: `I couldn't find a request matching "${refText}". Try an ID like REQ-015 or L1, or ask me to search by keyword.`,
          };
        }
        const stale = computeNeedsUpdate(found);
        const timingDesc =
          found.timingType === 'committed'
            ? `Committed for ${found.timingLabel}`
            : found.timingType === 'provisional'
              ? `Estimated: ${found.timingLabel}`
              : `Not yet estimated (Next review: ${found.nextReview ?? 'Weekly triage'})`;
        const pendingUnits = found.impactedUnits
          .filter((u) => u.status === 'pending')
          .map((u) => u.unit);

        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: [
            `**${found.displayId} — ${found.title}**`,
            `Status: **${found.status}** · Team: **${found.team}** · Timing: **${timingDesc}**`,
            found.aiAssessment
              ? `AI Score: **${found.aiAssessment.alignmentScore}/100 (${found.aiAssessment.alignmentTier})**`
              : null,
            pendingUnits.length > 0
              ? `Waiting on Unit Leads: **${pendingUnits.join(', ')}**`
              : null,
            stale.needed && stale.reason ? `Attention: ${stale.reason}` : null,
            `Latest update: ${found.latestUpdate}`,
          ]
            .filter(Boolean)
            .join('\n'),
          requestRefs: [toRequestRef(found)],
          suggestedPrompts: [
            found.watchers.includes(ctx.uid)
              ? `Stop watching ${found.displayId}`
              : `Watch ${found.displayId}`,
            ctx.isAdmin && ctx.canViewProductHub
              ? `Draft a product spec for ${found.displayId}`
              : 'Show open requests that need an update',
          ],
        };
      }

      case 'toggle_watch_request': {
        const refText = String(args.requestRef ?? args.id ?? '').trim();
        const found = findRequestByQuery(ctx.requests, refText);
        if (!found) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: false,
            reply: `I couldn't find request "${refText}" to update your watch preference.`,
          };
        }
        const wasWatching = found.watchers.includes(ctx.uid);
        await ctx.toggleWatch(found.id);
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: wasWatching
            ? `Stopped watching **${found.displayId}**. You won't receive status alerts for it anymore.`
            : `You are now watching **${found.displayId}**. You'll be notified whenever its status or timing evolves.`,
          requestRefs: [toRequestRef(found)],
        };
      }

      case 'get_portal_summary': {
        const open = ctx.requests.filter((r) => isOpenStatus(r.status));
        const needsUpdate = open.filter((r) => computeNeedsUpdate(r).needed);
        const unitChecks = open.filter((r) =>
          r.impactedUnits.some((u) => u.status === 'pending')
        );
        const scored = ctx.requests.filter((r) => r.aiAssessment != null);
        const avg = scored.length
          ? Math.round(
              scored.reduce(
                (acc, r) => acc + (r.aiAssessment?.alignmentScore ?? 0),
                0
              ) / scored.length
            )
          : 0;
        const topNeedsUpdate = needsUpdate.slice(0, 3);

        return {
          toolName,
          toolLabel: localizedLabel ?? spec.label,
          ok: true,
          reply: isFr
            ? [
                `Voici l’aperçu en direct sur **${ctx.requests.length}** demandes suivies :`,
                `• **${open.length}** ouvertes (**${needsUpdate.length}** nécessitent une mise à jour, **${unitChecks.length}** attendent une validation d’unité)`,
                `• Score d’alignement IA moyen : **${avg}/100**`,
                `• Priorité n°1 : **${ctx.vision.topPriorities[0]?.title ?? ctx.vision.quarterLabel}**`,
              ].join('\n')
            : [
                `Here is the live snapshot across **${ctx.requests.length}** tracked requests:`,
                `• **${open.length}** currently open (**${needsUpdate.length}** need an update, **${unitChecks.length}** waiting on Unit Lead checks)`,
                `• Average AI alignment score: **${avg}/100**`,
                `• Top priority focus: **${ctx.vision.topPriorities[0]?.title ?? ctx.vision.quarterLabel}**`,
              ].join('\n'),
          requestRefs: topNeedsUpdate.map(toRequestRef),
          suggestedPrompts: isFr
            ? [
                'Afficher les demandes qui nécessitent une mise à jour',
                ctx.canExportData
                  ? 'Exporter les demandes vers Excel'
                  : 'Rédiger une nouvelle demande',
              ]
            : [
                'Show open requests that need an update',
                ctx.canExportData ? 'Export requests to Excel' : 'Draft a new request',
              ],
        };
      }

      case 'get_vision_priorities': {
        const lines = ctx.vision.topPriorities.map(
          (p, i) => `${i + 1}. **${p.title}** (${p.weight}% · ${p.ownerTeam})`
        );
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `**${ctx.vision.quarterLabel} Vision:** ${ctx.vision.visionStatement}\n\nTop Priorities:\n${lines.join('\n')}`,
          suggestedPrompts: [
            'Open the Vision section',
            'Show top sprint planning candidates',
          ],
        };
      }

      case 'get_sprint_candidates': {
        const candidates = ctx.requests
          .filter((r) =>
            ['Submitted', 'Under review', 'Backlog', 'Planned'].includes(r.status)
          )
          .sort(
            (a, b) =>
              (b.aiAssessment?.alignmentScore ?? 0) -
              (a.aiAssessment?.alignmentScore ?? 0)
          )
          .slice(0, 5);

        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Top **${candidates.length}** sprint candidates ranked against **${ctx.framework.name}** (${ctx.framework.sprintCapacityPoints} pts sprint capacity):`,
          requestRefs: candidates.map(toRequestRef),
          suggestedPrompts: ['Open Product Hub', 'Export requests to Excel'],
        };
      }

      case 'draft_prd_for_request': {
        const refText = String(args.requestRef ?? '').trim();
        const found = findRequestByQuery(ctx.requests, refText);
        if (!found) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: false,
            reply: `I couldn't find request "${refText}" to draft a product spec for.`,
          };
        }
        const drafted = await draftPrdWithFirebaseAi(
          found,
          ctx.vision,
          ctx.aiSettings,
          ctx.isLive
        );
        await ctx.upsertPrd(drafted);
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Created Product Spec **${drafted.code}: ${drafted.title}** and saved it in Product Hub.`,
          requestRefs: [toRequestRef(found)],
          suggestedPrompts: ['Open Product Hub'],
        };
      }

      case 'export_excel_workbook': {
        await exportPortalWorkbook(ctx.requests, ctx.roadmap, ctx.vision);
        return {
          toolName,
          toolLabel: localizedLabel ?? spec.label,
          ok: true,
          reply: isFr
            ? `Classeur Excel téléchargé avec **${ctx.requests.length}** demandes, la feuille de route et les priorités Vitara.`
            : `Downloaded the Excel workbook covering **${ctx.requests.length}** requests, roadmap items, and company priorities.`,
        };
      }

      case 'list_connected_tools': {
        if (ctx.connectors.length === 0) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: true,
            reply:
              'No external tool connections are configured yet. You can add Google Chat, Google Sheets, Slack, or Teams inside AI & Tools.',
            suggestedPrompts: ['Open AI & Tools'],
          };
        }
        const lines = ctx.connectors.map(
          (c) =>
            `• **${c.name}** (${c.teamFilter}) — ${c.enabled ? 'Active' : 'Paused'}`
        );
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Configured Connected Tools (${ctx.connectors.length}):\n${lines.join('\n')}`,
          suggestedPrompts: ctx.isAdmin
            ? [`Test ${ctx.connectors[0].name}`, 'Run the weekly timing check now']
            : ['Open AI & Tools'],
        };
      }

      case 'test_connected_tool': {
        const hint = String(args.connectorName ?? '').trim().toLowerCase();
        const match =
          ctx.connectors.find((c) => c.name.toLowerCase().includes(hint)) ??
          ctx.connectors.find((c) => c.provider.toLowerCase().includes(hint)) ??
          ctx.connectors[0];
        if (!match) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: false,
            reply: 'There are no connected tools configured to test yet.',
          };
        }
        const res = await ctx.testConnector(match.id);
        return {
          toolName,
          toolLabel: spec.label,
          ok: res.ok,
          reply: res.ok
            ? `Test alert sent to **${match.name}**: ${res.detail}`
            : `Could not reach **${match.name}**: ${res.detail}`,
        };
      }

      case 'run_weekly_check': {
        const res = await ctx.runAutomationSweep();
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Weekly check finished: ${res.summary}`,
        };
      }

      case 'navigate_portal': {
        const raw = String(args.tab ?? 'requests').toLowerCase();
        let target: PortalTabTarget = 'requests';
        if (raw.includes('vision') || raw.includes('priorit')) target = 'vision';
        else if (raw.includes('product') || raw.includes('roadmap') || raw.includes('spec')) {
          target = 'product';
        } else if (raw.includes('issue') || raw.includes('field') || raw.includes('mobile')) {
          target = 'issues';
        } else if (raw.includes('tool') || raw.includes('ai') || raw.includes('chat') || raw.includes('excel')) {
          target = 'intake';
        } else if (raw.includes('notif') || raw.includes('alert')) {
          target = 'notifications';
        } else if (raw.includes('admin') || raw.includes('user') || raw.includes('role')) {
          target = 'admin';
        }

        if (!ctx.allowedTabs.includes(target)) {
          return {
            toolName,
            toolLabel: spec.label,
            ok: false,
            reply: `That section isn't enabled for your account.`,
          };
        }
        ctx.navigateTab(target);
        return {
          toolName,
          toolLabel: spec.label,
          ok: true,
          reply: `Switched view to **${target === 'intake' ? 'AI & Tools' : target.charAt(0).toUpperCase() + target.slice(1)}**.`,
        };
      }

      default:
        return {
          toolName,
          toolLabel: 'Portal Assistant',
          ok: false,
          reply: 'I did not recognize that action.',
        };
    }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Something went wrong running that action.';
    return {
      toolName,
      toolLabel: spec.label,
      ok: false,
      reply: msg,
    };
  }
}

async function planWithLiveAi(
  userInput: string,
  tools: PortalToolSpec[],
  ctx: PortalToolContext
): Promise<{
  toolName: string;
  argsJson: string;
  directReply?: string;
} | null> {
  if (!ctx.isLive || !firebaseApp) return null;
  try {
    const backend =
      ctx.aiSettings.backend === 'firebase_vertex_ai'
        ? new VertexAIBackend('us-central1')
        : new GoogleAIBackend();
    const ai = getAI(firebaseApp, { backend });
    const schema = Schema.object({
      properties: {
        toolName: Schema.string(),
        argsJson: Schema.string(),
        directReply: Schema.string(),
      },
    });
    const model = getGenerativeModel(ai, {
      model: ctx.aiSettings.model || 'gemini-2.5-flash',
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });

    const toolManifest = tools
      .map((t) => `- ${t.name}: ${t.description}`)
      .join('\n');
    const requestIndex = ctx.requests
      .slice(0, 25)
      .map((r) => `${r.displayId} (${r.team}, ${r.status}): ${r.title}`)
      .join('\n');

    const prompt = `You are the Vitara Request Portal assistant. Reply in ${
      detectResponseLang(userInput, ctx) === 'fr'
        ? 'natural French (West Africa / International French)'
        : 'clear plain English'
    } and never mention database or engineering terms. Choose the single best tool from the allowed list below, OR set toolName="none" and write directReply.
If the user describes a problem, feature need, bug, or says "we need..." / "nous avons besoin..." / "create a request...", choose "draft_request" with argsJson={"description": "<user request>"}.

Allowed tools:
${toolManifest}

Active requests snapshot:
${requestIndex}

User message:
${userInput.slice(0, 1500)}

Return JSON with keys: toolName, argsJson (valid JSON object string like "{}" or "{\"query\":\"finance\"}"), and directReply (short fallback if toolName is "none").`;

    const result = await model.generateContent(prompt);
    const parsed = JSON.parse(result.response.text()) as {
      toolName?: string;
      argsJson?: string;
      directReply?: string;
    };
    if (parsed.toolName) {
      return {
        toolName: parsed.toolName,
        argsJson: parsed.argsJson ?? '{}',
        directReply: parsed.directReply,
      };
    }
  } catch {
    // Clean deterministic fallback below
  }
  return null;
}

function detectDeterministicIntent(
  userInput: string,
  history: ChatMessage[],
  tools: PortalToolSpec[],
  ctx: PortalToolContext
): { toolName: string; args: Record<string, unknown> } | { directReply: string; suggestedPrompts: string[] } {
  const text = userInput.trim();
  const lower = text.toLowerCase();
  const allowedNames = new Set(tools.map((t) => t.name));
  const isFr = detectResponseLang(text, ctx) === 'fr';

  // 1. Confirming a recently drafted request in chat
  const lastDraftMsg = [...history]
    .reverse()
    .find((m) => m.role === 'assistant' && m.draft && !m.draftSubmittedId);
  if (
    lastDraftMsg?.draft &&
    /\b(yes|oui|confirm|confirmer|submit|soumettre|create it|create this|créer cette|send it|envoyer|go ahead|looks good|approve|valider)\b/i.test(
      lower
    ) &&
    text.length < 65
  ) {
    return {
      toolName: 'create_request',
      args: {
        title: lastDraftMsg.draft.title,
        problem: lastDraftMsg.draft.problem,
        team: lastDraftMsg.draft.team,
        priority: lastDraftMsg.draft.priority,
        impactedUnits: lastDraftMsg.draft.impactedUnits,
        visibility: lastDraftMsg.draft.visibility,
      },
    };
  }

  // 2. Help / what can you do
  if (
    /^(help|aide|hi|hello|hey|bonjour|salut|bonsoir|what can you do|tools|commands|menu)\b/i.test(
      lower
    ) &&
    text.length < 45
  ) {
    return {
      directReply: isFr
        ? `Bonjour ${ctx.displayName.split(' ')[0]} ! Décrivez votre besoin ou un problème en français et je rédigerai puis créerai une demande évaluée pour vous. Je peux aussi consulter une demande, activer le suivi ou lancer vos outils connectés.`
        : `Hi ${ctx.displayName.split(' ')[0]}! Describe any issue or idea in plain English and I will draft & submit a scored request for you. I can also look up requests, toggle watch alerts, check priorities, and run your connected tools.`,
      suggestedPrompts: tools.slice(0, 4).map((t) => t.examplePrompt),
    };
  }

  // 3. Explicit ID lookup, watch, or PRD draft
  const idMatch = text.match(/\b(REQ-\d+|L\d+|F\d+|O\d+|PRD-\d+)\b/i);
  if (idMatch) {
    const idToken = idMatch[1].toUpperCase();
    if (
      /\b(watch|follow|notify|unwatch|stop watching|suivre|ne plus suivre)\b/i.test(
        lower
      )
    ) {
      return {
        toolName: 'toggle_watch_request',
        args: { requestRef: idToken },
      };
    }
    if (
      allowedNames.has('draft_prd_for_request') &&
      /\b(prd|spec|spécification|cahier|requirement|document)\b/i.test(lower)
    ) {
      return {
        toolName: 'draft_prd_for_request',
        args: { requestRef: idToken },
      };
    }
    return {
      toolName: 'get_request_details',
      args: { requestRef: idToken },
    };
  }

  // 4. Connected tools, Excel export, weekly check
  if (
    allowedNames.has('export_excel_workbook') &&
    /\b(excel|xlsx|spreadsheet|classeur|download workbook|export|exporter)\b/i.test(
      lower
    )
  ) {
    return { toolName: 'export_excel_workbook', args: {} };
  }

  if (
    allowedNames.has('run_weekly_check') &&
    /\b(weekly check|run check|vérification hebdomadaire|contrôle hebdomadaire|overdue check|sweep)\b/i.test(
      lower
    )
  ) {
    return { toolName: 'run_weekly_check', args: {} };
  }

  if (
    allowedNames.has('test_connected_tool') &&
    /\b(test|tester)\b.*\b(chat|slack|teams|sheet|connector|tool|outil)\b/i.test(
      lower
    )
  ) {
    const hint = lower.includes('slack')
      ? 'slack'
      : lower.includes('teams')
        ? 'teams'
        : lower.includes('sheet')
          ? 'sheet'
          : 'google chat';
    return { toolName: 'test_connected_tool', args: { connectorName: hint } };
  }

  if (
    allowedNames.has('list_connected_tools') &&
    /\b(connected tool|outils connectés|integration|google chat|slack|connector)\b/i.test(
      lower
    ) &&
    !/\b(need|besoin|add|create|créer|request|demande|issue|bug|feature|want)\b/i.test(
      lower
    )
  ) {
    return { toolName: 'list_connected_tools', args: {} };
  }

  // 5. Navigation intents
  if (
    /\b(open|ouvrir|go to|aller à|switch to|navigate)\b/i.test(lower) &&
    text.length < 60
  ) {
    return { toolName: 'navigate_portal', args: { tab: lower } };
  }

  // 6. Vision & Sprint Candidates
  if (
    allowedNames.has('get_vision_priorities') &&
    /\b(vision|top priorit|company goal|priorities|priorités)\b/i.test(lower) &&
    !/\b(create|créer|draft|rédiger|submit|soumettre|new request|nouvelle demande)\b/i.test(
      lower
    )
  ) {
    return { toolName: 'get_vision_priorities', args: {} };
  }

  if (
    allowedNames.has('get_sprint_candidates') &&
    /\b(sprint|cycle|candidate|candidat|ranking|classement|capacity|capacité)\b/i.test(
      lower
    ) &&
    !/\b(create|créer|draft|rédiger|submit|soumettre|new request|nouvelle demande)\b/i.test(
      lower
    )
  ) {
    return { toolName: 'get_sprint_candidates', args: {} };
  }

  // 7. Portfolio summary
  if (
    /\b(overview|summary|résumé|aperçu|how many|combien|stats|kpi|status snapshot|dashboard)\b/i.test(
      lower
    ) &&
    text.length < 70
  ) {
    return { toolName: 'get_portal_summary', args: {} };
  }

  // 8. Search / filter existing requests
  if (
    /^(show|find|list|search|which|what requests|filter|afficher|chercher|lister|quelles demandes)\b/i.test(
      lower
    ) &&
    !/\b(create|créer|submit|soumettre|draft|rédiger|new request|nouvelle demande)\b/i.test(
      lower
    )
  ) {
    const args: Record<string, unknown> = {};
    if (lower.includes('update') || lower.includes('mise à jour')) {
      args.needsUpdate = true;
    }
    if (lower.includes('unit') || lower.includes('unité')) {
      args.unitCheck = true;
    }
    if (lower.includes('open') || lower.includes('ouvert')) {
      args.openOnly = true;
    }
    for (const t of TEAMS) {
      if (lower.includes(t.toLowerCase())) {
        args.team = t;
        break;
      }
    }
    if (lower.includes('logistique')) args.team = 'Logistics';
    if (lower.includes('opérations') || lower.includes('operations')) args.team = 'Ops';
    if (lower.includes('ingénierie')) args.team = 'Engineering';

    if (
      Object.keys(args).length === 0 &&
      text.split(/\s+/).length >= 2
    ) {
      args.query = text
        .replace(
          /^(show|find|list|search|which|what|afficher|chercher|lister)\s+(me\s+|moi\s+)?(all\s+|toutes\s+les\s+|les\s+)?/i,
          ''
        )
        .replace(/\b(requests?|demandes?)\b/gi, '')
        .trim();
    }
    return { toolName: 'search_requests', args };
  }

  // 9. Default for natural problem / idea explanation -> draft_request!
  if (text.length >= 12) {
    return {
      toolName: 'draft_request',
      args: { description: text },
    };
  }

  return {
    toolName: 'get_portal_summary',
    args: {},
  };
}

/**
 * Main conversational entry point powering the in-built AI assistant & tool runner.
 */
export async function runAssistantTurn(
  userInput: string,
  history: ChatMessage[],
  ctx: PortalToolContext
): Promise<AssistantTurnResult> {
  const tools = getAvailablePortalTools(ctx);
  const responseLang = detectResponseLang(userInput, ctx);

  // Use deterministic parser directly for short/obvious draft confirmations or ID lookups
  const deterministic = detectDeterministicIntent(userInput, history, tools, ctx);

  // If user is confirming a pending draft or giving a short direct command, run it immediately
  if ('toolName' in deterministic && deterministic.toolName === 'create_request') {
    return executePortalTool(
      deterministic.toolName,
      deterministic.args,
      ctx,
      responseLang
    );
  }

  // When live Firebase AI is active, allow live AI planner to pick tool & arguments
  const livePlan = await planWithLiveAi(userInput, tools, ctx);
  if (livePlan) {
    if (livePlan.toolName === 'none' && livePlan.directReply) {
      return {
        reply: livePlan.directReply,
        suggestedPrompts: tools.slice(0, 3).map((t) => t.examplePrompt),
      };
    }
    if (tools.some((t) => t.name === livePlan.toolName)) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        const raw = JSON.parse(livePlan.argsJson);
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          parsedArgs = raw as Record<string, unknown>;
        }
      } catch {
        parsedArgs = {};
      }
      return executePortalTool(
        livePlan.toolName,
        parsedArgs,
        ctx,
        responseLang
      );
    }
  }

  if ('directReply' in deterministic) {
    return {
      reply: deterministic.directReply,
      suggestedPrompts: deterministic.suggestedPrompts,
    };
  }

  return executePortalTool(
    deterministic.toolName,
    deterministic.args,
    ctx,
    responseLang
  );
}
