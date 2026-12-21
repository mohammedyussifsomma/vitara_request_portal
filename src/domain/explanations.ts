import type { PortalLang } from './i18n';
import type { AlignmentTier, RequestStatus } from './types';

export interface ExplanationEntry {
  title: string;
  body: string;
}

export const STATUS_EXPLANATIONS: Record<RequestStatus, ExplanationEntry> = {
  Submitted: {
    title: 'Submitted',
    body: 'Received by the portal and waiting for the product team to review it in weekly triage.',
  },
  'Under review': {
    title: 'Under review',
    body: 'Currently being scoped, clarified, or checked with impacted Unit Leads before planning.',
  },
  Backlog: {
    title: 'Backlog',
    body: 'Valid request saved for future planning, without a sprint or delivery commitment yet.',
  },
  Planned: {
    title: 'Planned',
    body: 'Scheduled into an upcoming sprint or delivery period.',
  },
  'In progress': {
    title: 'In progress',
    body: 'Work is actively underway by engineering or product.',
  },
  Done: {
    title: 'Done',
    body: 'Completed, verified, and released.',
  },
  Declined: {
    title: 'Declined',
    body: 'Will not be built. The decision reason is preserved for transparency.',
  },
  Withdrawn: {
    title: 'Withdrawn',
    body: 'Cancelled by the requester or no longer needed; full history remains visible.',
  },
};

export const STATUS_EXPLANATIONS_FR: Record<RequestStatus, ExplanationEntry> = {
  Submitted: {
    title: 'Soumise',
    body: 'Reçue sur le portail et en attente de la revue hebdomadaire produit.',
  },
  'Under review': {
    title: 'En examen',
    body: 'En cours d’analyse, de précision ou de validation auprès des chefs d’unité concernés.',
  },
  Backlog: {
    title: 'En réserve',
    body: 'Demande validée et conservée pour une planification future, sans engagement de date.',
  },
  Planned: {
    title: 'Planifiée',
    body: 'Programmée dans un prochain cycle ou une prochaine période de livraison.',
  },
  'In progress': {
    title: 'En cours',
    body: 'Développement ou déploiement activement pris en charge par l’équipe.',
  },
  Done: {
    title: 'Terminée',
    body: 'Livrée, vérifiée et mise à disposition des équipes.',
  },
  Declined: {
    title: 'Refusée',
    body: 'Ne sera pas réalisée. Le motif reste visible pour la transparence.',
  },
  Withdrawn: {
    title: 'Retirée',
    body: 'Annulée par le demandeur ou devenue inutile ; l’historique reste conservé.',
  },
};

export function getStatusExplanation(
  status: RequestStatus,
  lang: PortalLang = 'en'
): ExplanationEntry {
  return lang === 'fr'
    ? STATUS_EXPLANATIONS_FR[status]
    : STATUS_EXPLANATIONS[status];
}

export const TIMING_EXPLANATIONS: Record<
  'committed' | 'provisional' | 'not_estimated',
  ExplanationEntry
> = {
  committed: {
    title: 'Committed Delivery Date',
    body: 'An explicitly agreed target date that the delivery team has committed to meeting.',
  },
  provisional: {
    title: 'Estimate (Provisional)',
    body: 'A rough sprint or month window. It may shift if higher-priority company work arrives.',
  },
  not_estimated: {
    title: 'Not Estimated Yet',
    body: 'Too early for an honest delivery date. Check the Next Review date to see when it will be revisited.',
  },
};

export const TIMING_EXPLANATIONS_FR: Record<
  'committed' | 'provisional' | 'not_estimated',
  ExplanationEntry
> = {
  committed: {
    title: 'Date de livraison confirmée',
    body: 'Échéance validée sur laquelle l’équipe de réalisation s’est engagée.',
  },
  provisional: {
    title: 'Estimation provisoire',
    body: 'Période indicative susceptible d’évoluer si des priorités plus urgentes surviennent.',
  },
  not_estimated: {
    title: 'Pas encore estimée',
    body: 'Trop tôt pour fixer une date fiable. Consultez la prochaine date de revue.',
  },
};

export function getTimingExplanation(
  timing: 'committed' | 'provisional' | 'not_estimated',
  lang: PortalLang = 'en'
): ExplanationEntry {
  return lang === 'fr'
    ? TIMING_EXPLANATIONS_FR[timing]
    : TIMING_EXPLANATIONS[timing];
}

export const SIGNAL_EXPLANATIONS: Record<
  'needs_update' | 'unit_check' | 'compliance' | 'watching' | 'mine',
  ExplanationEntry
> = {
  needs_update: {
    title: 'Needs an update',
    body: 'Automatically flagged when a delivery estimate has passed or an open request is missing timing and a next review date.',
  },
  unit_check: {
    title: 'Unit Lead check',
    body: 'Waiting for one or more affected team leads to confirm or flag cross-team impact before work proceeds.',
  },
  compliance: {
    title: 'Compliance flag',
    body: 'Touches sensitive farmer data, payouts, stock adjustments, or external exports and needs policy sign-off.',
  },
  watching: {
    title: 'Watching',
    body: 'You are subscribed to receive alerts whenever this request changes status, timing, or unit sign-off.',
  },
  mine: {
    title: 'My requests',
    body: 'Requests you submitted directly to the portal.',
  },
};

export const SIGNAL_EXPLANATIONS_FR: Record<
  'needs_update' | 'unit_check' | 'compliance' | 'watching' | 'mine',
  ExplanationEntry
> = {
  needs_update: {
    title: 'Mise à jour requise',
    body: 'Signalée automatiquement lorsque la date estimée est dépassée ou qu’aucune revue n’est définie.',
  },
  unit_check: {
    title: 'Validation chef d’unité',
    body: 'En attente de confirmation ou de remarque d’un ou plusieurs chefs d’unité concernés.',
  },
  compliance: {
    title: 'Alerte conformité',
    body: 'Concerne des données producteurs, paiements, transferts de stock ou exports externes nécessitant validation.',
  },
  watching: {
    title: 'Demandes suivies',
    body: 'Vous recevez une notification à chaque changement de statut, délai ou validation.',
  },
  mine: {
    title: 'Mes demandes',
    body: 'Demandes que vous avez soumises directement.',
  },
};

export function getSignalExplanation(
  signal: 'needs_update' | 'unit_check' | 'compliance' | 'watching' | 'mine',
  lang: PortalLang = 'en'
): ExplanationEntry {
  return lang === 'fr'
    ? SIGNAL_EXPLANATIONS_FR[signal]
    : SIGNAL_EXPLANATIONS[signal];
}

export const CONCEPT_EXPLANATIONS = {
  ai_score: {
    title: 'AI Alignment Score (0-100)',
    body: 'Shows how closely this request supports Vitara company priorities, the active roadmap, and team scoring rules.',
  },
  ai_tier_strong: {
    title: 'Strong Alignment (75-100)',
    body: 'Directly advances top company priorities and fits well within the current planning focus.',
  },
  ai_tier_moderate: {
    title: 'Moderate Alignment (52-74)',
    body: 'Supports important team workflows and partially aligns with active company priorities.',
  },
  ai_tier_low: {
    title: 'Low Alignment (30-51)',
    body: 'Helpful locally, but has limited overlap with the current quarter goals.',
  },
  ai_tier_misaligned: {
    title: 'Needs Clarification (0-29)',
    body: 'Does not yet match active company goals cleanly, or needs more context on business impact.',
  },
  unit_impact: {
    title: 'Impacted Unit Check',
    body: 'When a request affects another team, their Unit Lead reviews it to confirm readiness or flag concerns.',
  },
  watch_button: {
    title: 'Watch this request',
    body: 'Turn notifications on or off for status updates, new estimates, and unit confirmations.',
  },
  vision_weight: {
    title: 'Priority Weight (%)',
    body: 'How strongly this company priority influences the AI Alignment Score when new requests are submitted.',
  },
  sprint_capacity: {
    title: 'Sprint Capacity',
    body: 'Total effort points available per sprint so the team only commits to realistic workloads.',
  },
  decision_framework: {
    title: 'Scoring Rules',
    body: 'Weighted criteria used to rank open requests fairly during sprint and roadmap planning.',
  },
  field_reports: {
    title: 'User Reports',
    body: 'Issues submitted directly by field teams using the TreeSyt mobile app.',
  },
  field_connection_errors: {
    title: 'Connection Errors',
    body: 'Failed sync or sign-in attempts recorded while mobile devices tried to send or load data.',
  },
  field_affected_users: {
    title: 'Affected Users',
    body: 'Distinct field staff and partner organisations impacted within the selected date range.',
  },
  field_files: {
    title: 'Attached Files',
    body: 'Screenshots, photos, and diagnostic logs attached by field users to help explain what happened.',
  },
  field_clusters: {
    title: 'Root-Cause Groups',
    body: 'Similar reports and errors grouped together automatically so product teams can fix the underlying problem once.',
  },
  ai_assistant: {
    title: 'Vitara AI Mode',
    body: 'Controls whether AI drafting and scoring prioritize speed, deeper reasoning, or lightweight efficiency.',
  },
  connected_tools: {
    title: 'Connected Tools',
    body: 'External apps like Google Chat, Excel, Google Docs, and Slack that sync updates and notifications automatically.',
  },
  weekly_checks: {
    title: 'Weekly Checks',
    body: 'Automated Monday morning reminders for overdue estimates and pending Unit Lead checks.',
  },
  charts_insights: {
    title: 'Charts & Visual Insights',
    body: 'Interactive charts and workflow diagrams. Hover over any bar, slice, or stage for details, or click to filter.',
  },
  assistant_chatbot: {
    title: 'Vitara AI Assistant',
    body: 'Describe a problem or idea in plain words to draft and submit a request, inspect items, or trigger connected tools.',
  },
} as const satisfies Record<string, ExplanationEntry>;

export type ConceptKey = keyof typeof CONCEPT_EXPLANATIONS;

export const CONCEPT_EXPLANATIONS_FR: Record<ConceptKey, ExplanationEntry> = {
  ai_score: {
    title: 'Score d’alignement IA (0-100)',
    body: 'Indique dans quelle mesure cette demande soutient les priorités Vitara et la feuille de route.',
  },
  ai_tier_strong: {
    title: 'Alignement fort (75-100)',
    body: 'Soutient directement les priorités clés de l’entreprise pour le trimestre.',
  },
  ai_tier_moderate: {
    title: 'Alignement modéré (52-74)',
    body: 'Améliore un processus important et rejoint partiellement les objectifs en cours.',
  },
  ai_tier_low: {
    title: 'Alignement faible (30-51)',
    body: 'Utile localement, mais avec un impact limité sur les priorités actuelles.',
  },
  ai_tier_misaligned: {
    title: 'À préciser (0-29)',
    body: 'Ne correspond pas encore clairement aux priorités ou manque de contexte opérationnel.',
  },
  unit_impact: {
    title: 'Validation d’unité concernée',
    body: 'Lorsqu’une demande touche une autre équipe, son chef d’unité confirme ou signale un point d’attention.',
  },
  watch_button: {
    title: 'Suivre cette demande',
    body: 'Activez ou désactivez les alertes lors des changements de statut, de délai ou de validation.',
  },
  vision_weight: {
    title: 'Poids de priorité (%)',
    body: 'Part de cette priorité dans le calcul automatique du score d’alignement IA.',
  },
  sprint_capacity: {
    title: 'Capacité du cycle',
    body: 'Charge maximale disponible par cycle pour ne s’engager que sur des objectifs réalistes.',
  },
  decision_framework: {
    title: 'Règles de classement',
    body: 'Critères pondérés utilisés pour classer équitablement les demandes ouvertes.',
  },
  field_reports: {
    title: 'Signalements terrain',
    body: 'Problèmes envoyés directement par les équipes terrain depuis l’application mobile TreeSyt.',
  },
  field_connection_errors: {
    title: 'Erreurs de connexion',
    body: 'Échecs de synchronisation ou d’authentification enregistrés sur le terrain.',
  },
  field_affected_users: {
    title: 'Utilisateurs concernés',
    body: 'Nombre d’agents terrain et d’organisations touchés sur la période sélectionnée.',
  },
  field_files: {
    title: 'Pièces jointes',
    body: 'Captures d’écran et journaux envoyés par les équipes terrain pour illustrer le problème.',
  },
  field_clusters: {
    title: 'Regroupements par cause',
    body: 'Signalements similaires regroupés automatiquement pour résoudre la cause racine.',
  },
  ai_assistant: {
    title: 'Mode IA Vitara',
    body: 'Permet de privilégier la rapidité, l’analyse approfondie ou la sobriété selon vos besoins.',
  },
  connected_tools: {
    title: 'Outils connectés',
    body: 'Google Chat, Excel, Google Docs et Slack synchronisés automatiquement avec le portail.',
  },
  weekly_checks: {
    title: 'Vérifications hebdomadaires',
    body: 'Rappels automatiques chaque lundi matin pour les délais dépassés et validations en attente.',
  },
  charts_insights: {
    title: 'Graphiques et diagrammes',
    body: 'Visuels interactifs : survolez chaque barre, secteur ou étape pour l’explication, ou cliquez pour filtrer.',
  },
  assistant_chatbot: {
    title: 'Assistant IA Vitara',
    body: 'Décrivez un besoin ou un incident en français ou en anglais pour créer et classer une demande automatiquement.',
  },
};

export function getConceptExplanation(
  key: ConceptKey,
  lang: PortalLang = 'en'
): ExplanationEntry {
  return lang === 'fr' ? CONCEPT_EXPLANATIONS_FR[key] : CONCEPT_EXPLANATIONS[key];
}

export function getAlignmentTierExplanation(
  tier: AlignmentTier,
  lang: PortalLang = 'en'
): ExplanationEntry {
  switch (tier) {
    case 'Strong':
      return getConceptExplanation('ai_tier_strong', lang);
    case 'Moderate':
      return getConceptExplanation('ai_tier_moderate', lang);
    case 'Low':
      return getConceptExplanation('ai_tier_low', lang);
    default:
      return getConceptExplanation('ai_tier_misaligned', lang);
  }
}
