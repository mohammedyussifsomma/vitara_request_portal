import type {
  AlignmentTier,
  RequestStatus,
  TeamName,
  UserRole,
} from './types';

export type PortalLocale =
  | 'en'
  | 'fr'
  | 'fr-BJ'
  | 'fr-BF'
  | 'fr-CI'
  | 'fr-GN'
  | 'fr-ML'
  | 'fr-NE'
  | 'fr-SN'
  | 'fr-TG';

export type PortalLang = 'en' | 'fr';

export interface PortalLocaleMeta {
  code: PortalLocale;
  lang: PortalLang;
  label: string;
  regionLabel: string;
  shortTag: string;
  flag: string;
  timeZone: string;
  currency?: 'XOF' | 'GNF' | 'USD';
}

export const PORTAL_LOCALES: readonly PortalLocaleMeta[] = [
  {
    code: 'en',
    lang: 'en',
    label: 'English (International)',
    regionLabel: 'International',
    shortTag: 'EN',
    flag: '🌍',
    timeZone: 'UTC',
    currency: 'USD',
  },
  {
    code: 'fr',
    lang: 'fr',
    label: 'Français (International)',
    regionLabel: 'International',
    shortTag: 'FR',
    flag: '🌍',
    timeZone: 'UTC',
  },
  {
    code: 'fr-BJ',
    lang: 'fr',
    label: 'Français · Bénin',
    regionLabel: 'Bénin',
    shortTag: 'FR-BJ',
    flag: '🇧🇯',
    timeZone: 'Africa/Porto-Novo',
    currency: 'XOF',
  },
  {
    code: 'fr-BF',
    lang: 'fr',
    label: 'Français · Burkina Faso',
    regionLabel: 'Burkina Faso',
    shortTag: 'FR-BF',
    flag: '🇧🇫',
    timeZone: 'Africa/Ouagadougou',
    currency: 'XOF',
  },
  {
    code: 'fr-CI',
    lang: 'fr',
    label: 'Français · Côte d’Ivoire',
    regionLabel: 'Côte d’Ivoire',
    shortTag: 'FR-CI',
    flag: '🇨🇮',
    timeZone: 'Africa/Abidjan',
    currency: 'XOF',
  },
  {
    code: 'fr-GN',
    lang: 'fr',
    label: 'Français · Guinée',
    regionLabel: 'Guinée',
    shortTag: 'FR-GN',
    flag: '🇬🇳',
    timeZone: 'Africa/Conakry',
    currency: 'GNF',
  },
  {
    code: 'fr-ML',
    lang: 'fr',
    label: 'Français · Mali',
    regionLabel: 'Mali',
    shortTag: 'FR-ML',
    flag: '🇲🇱',
    timeZone: 'Africa/Bamako',
    currency: 'XOF',
  },
  {
    code: 'fr-NE',
    lang: 'fr',
    label: 'Français · Niger',
    regionLabel: 'Niger',
    shortTag: 'FR-NE',
    flag: '🇳🇪',
    timeZone: 'Africa/Niamey',
    currency: 'XOF',
  },
  {
    code: 'fr-SN',
    lang: 'fr',
    label: 'Français · Sénégal',
    regionLabel: 'Sénégal',
    shortTag: 'FR-SN',
    flag: '🇸🇳',
    timeZone: 'Africa/Dakar',
    currency: 'XOF',
  },
  {
    code: 'fr-TG',
    lang: 'fr',
    label: 'Français · Togo',
    regionLabel: 'Togo',
    shortTag: 'FR-TG',
    flag: '🇹🇬',
    timeZone: 'Africa/Lome',
    currency: 'XOF',
  },
] as const;

const LOCALE_CODES = new Set<string>(PORTAL_LOCALES.map((l) => l.code));

export function isValidPortalLocale(raw: unknown): raw is PortalLocale {
  return typeof raw === 'string' && LOCALE_CODES.has(raw);
}

export function getLocaleMeta(locale: PortalLocale): PortalLocaleMeta {
  return PORTAL_LOCALES.find((l) => l.code === locale) ?? PORTAL_LOCALES[0];
}

export function getBaseLanguage(locale: PortalLocale): PortalLang {
  return locale === 'en' ? 'en' : 'fr';
}

export function detectBrowserLocale(
  languages?: readonly string[]
): PortalLocale {
  if (!languages || languages.length === 0) return 'en';
  for (const raw of languages) {
    const clean = raw.trim();
    if (!clean) continue;
    const parts = clean.split(/[-_]/);
    const langPart = parts[0]?.toLowerCase();
    const countryPart = parts[1]?.toUpperCase();
    if (langPart === 'fr') {
      if (countryPart) {
        const candidate = `fr-${countryPart}`;
        if (isValidPortalLocale(candidate)) return candidate;
      }
      return 'fr';
    }
    if (langPart === 'en') {
      return 'en';
    }
  }
  return 'en';
}

export function formatPortalDate(
  iso: string,
  locale: PortalLocale,
  withTime = false
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const intlLocale = locale === 'en' ? 'en-GB' : locale;
  const timeZone = getLocaleMeta(locale).timeZone;
  const opts: Intl.DateTimeFormatOptions = withTime
    ? {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone,
      }
    : {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone,
      };
  try {
    return new Intl.DateTimeFormat(intlLocale, opts).format(d);
  } catch {
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}

export function formatHistoryFieldLabel(
  field: string,
  lang: PortalLang
): string {
  if (field.startsWith('unit:')) {
    const unitName = field.slice(5);
    return lang === 'fr'
      ? `Validation unité (${translateTeam(unitName, 'fr')})`
      : `Unit check (${unitName})`;
  }
  const mapEn: Record<string, string> = {
    status: 'Status',
    timing: 'Delivery timing',
    timingEndDate: 'Target end date',
    nextReview: 'Next review',
    nextReviewDate: 'Review by',
    priority: 'Priority',
    roadmapLink: 'Roadmap link',
    complianceCheck: 'Compliance check',
    complianceNote: 'Compliance note',
    visibility: 'Visibility',
    impactedUnits: 'Impacted units',
    linkedPrdIds: 'Linked product specs',
    linkedRoadmapId: 'Linked roadmap item',
    aiScore: 'AI alignment score',
  };
  const mapFr: Record<string, string> = {
    status: 'Statut',
    timing: 'Délai prévu',
    timingEndDate: 'Date de fin estimée',
    nextReview: 'Prochaine revue',
    nextReviewDate: 'Revue au plus tard le',
    priority: 'Priorité',
    roadmapLink: 'Lien feuille de route',
    complianceCheck: 'Vérification conformité',
    complianceNote: 'Note conformité',
    visibility: 'Visibilité',
    impactedUnits: 'Unités concernées',
    linkedPrdIds: 'Spécifications liées',
    linkedRoadmapId: 'Élément feuille de route',
    aiScore: 'Score d’alignement IA',
  };
  return (lang === 'fr' ? mapFr[field] : mapEn[field]) ?? field;
}

export function formatHistoryChangeValue(
  field: string,
  value: string,
  lang: PortalLang
): string {
  if (lang !== 'fr' || !value || value === '—') return value;
  if (field === 'status' && value in STATUS_FR) {
    return STATUS_FR[value as RequestStatus];
  }
  if (field === 'timing') {
    if (value === 'Not estimated') return 'Non estimée';
    if (value.startsWith('Committed: ')) {
      return `Confirmée : ${value.slice('Committed: '.length)}`;
    }
    if (value.startsWith('Estimate: ')) {
      return `Estimation : ${value.slice('Estimate: '.length)}`;
    }
  }
  if (field === 'priority') {
    return translatePriority(value, 'fr');
  }
  if (field === 'complianceCheck') {
    if (value === 'Flagged') return 'À vérifier';
    if (value === 'Clear') return 'Conforme';
  }
  if (field === 'visibility') {
    if (value === 'team') return 'Toute l’équipe';
    if (value === 'restricted') return 'Restreinte';
  }
  if (field === 'impactedUnits') {
    return value
      .split(',')
      .map((item) => translateTeam(item.trim(), 'fr'))
      .join(', ');
  }
  if (field.startsWith('unit:')) {
    const unitStates: Record<string, string> = {
      none: 'aucune',
      pending: 'en attente',
      confirmed: 'confirmée',
      flagged: 'signalée',
    };
    return unitStates[value] ?? value;
  }
  if (field === 'aiScore') {
    return value
      .replace('(Strong)', '(Fort)')
      .replace('(Moderate)', '(Modéré)')
      .replace('(Low)', '(Faible)')
      .replace('(Misaligned)', '(À préciser)');
  }
  return value;
}

export function translateAutomationEvent(
  event: string,
  lang: PortalLang
): string {
  const enMap: Record<string, string> = {
    'request.created': 'New request submitted',
    'request.updated': 'Request updated',
    'request.declined': 'Request declined',
    'request.withdrawn': 'Request withdrawn',
    'unit.impact_requested': 'Unit Lead check requested',
    'unit.impact_responded': 'Unit Lead check recorded',
    'digest.stale_requests': 'Weekly needs-update summary',
    'bulk.import': 'Spreadsheet import',
    'chat.request_created': 'Google Chat submission',
    'gdoc.import.vision': 'Google Doc import (Vision)',
    'gdoc.import.prd': 'Google Doc import (Product Spec)',
    'gdoc.import.roadmap': 'Google Doc import (Roadmap)',
  };
  const frMap: Record<string, string> = {
    'request.created': 'Nouvelle demande soumise',
    'request.updated': 'Demande mise à jour',
    'request.declined': 'Demande refusée',
    'request.withdrawn': 'Demande retirée',
    'unit.impact_requested': 'Validation chef d’unité demandée',
    'unit.impact_responded': 'Validation chef d’unité enregistrée',
    'digest.stale_requests': 'Résumé hebdomadaire des mises à jour',
    'bulk.import': 'Importation de tableur',
    'chat.request_created': 'Demande via Google Chat',
    'gdoc.import.vision': 'Import Google Doc (Vision)',
    'gdoc.import.prd': 'Import Google Doc (Spécification)',
    'gdoc.import.roadmap': 'Import Google Doc (Feuille de route)',
  };
  return (lang === 'fr' ? frMap[event] : enMap[event]) ?? event;
}

const STATUS_FR: Record<RequestStatus, string> = {
  Submitted: 'Soumise',
  'Under review': 'En examen',
  Backlog: 'En réserve',
  Planned: 'Planifiée',
  'In progress': 'En cours',
  Done: 'Terminée',
  Declined: 'Refusée',
  Withdrawn: 'Retirée',
};

export function translateStatus(
  status: RequestStatus,
  lang: PortalLang
): string {
  return lang === 'fr' ? STATUS_FR[status] ?? status : status;
}

const ROLE_FR: Record<UserRole, string> = {
  employee: 'Employé',
  unit_lead: 'Chef d’unité',
  admin: 'Admin Produit',
  super_admin: 'Super Admin',
};

export function translateRole(role: UserRole, lang: PortalLang): string {
  return lang === 'fr' ? ROLE_FR[role] ?? role :
    role === 'employee'
      ? 'Employee'
      : role === 'unit_lead'
        ? 'Unit Lead'
        : role === 'admin'
          ? 'Product Admin'
          : 'Super Admin';
}

const TIER_FR: Record<AlignmentTier, string> = {
  Strong: 'Fort',
  Moderate: 'Modéré',
  Low: 'Faible',
  Misaligned: 'À préciser',
};

export function translateTier(tier: AlignmentTier, lang: PortalLang): string {
  return lang === 'fr' ? TIER_FR[tier] ?? tier : tier;
}

const TEAM_FR: Record<TeamName, string> = {
  Logistics: 'Logistique',
  Finance: 'Finance',
  Ops: 'Opérations',
  BD: 'Dév. Commercial',
  Conservation: 'Conservation',
  'Product Committee': 'Comité Produit',
  Engineering: 'Ingénierie',
  Other: 'Autre',
};

export function translateTeam(team: string, lang: PortalLang): string {
  if (lang !== 'fr') return team;
  return TEAM_FR[team as TeamName] ?? team;
}

export function translatePriority(priority: string, lang: PortalLang): string {
  if (lang !== 'fr') return priority;
  if (priority === 'Not yet assigned') return 'Non encore attribuée';
  if (priority === 'Requester scored P1') return 'Demandeur · P1 (Urgent)';
  if (priority === 'Requester scored P2') return 'Demandeur · P2 (Moyen)';
  if (priority === 'Requester scored P3') return 'Demandeur · P3 (Bas)';
  if (priority === 'Do now (AI proposed)') return 'À faire maintenant (IA)';
  if (priority === 'Do next (AI proposed)') return 'À faire ensuite (IA)';
  if (priority === 'Later (AI proposed)') return 'Plus tard (IA)';
  if (priority === 'Needs clarification (AI)') return 'À préciser (IA)';
  return priority;
}

export const UI_STRINGS = {
  en: {
    loadingPortal: 'Loading Vitara Request Portal...',
    languageLabel: 'Language & Region',
    tabRequests: 'Requests',
    tabVision: 'Vision',
    tabProduct: 'Product Hub',
    tabIssues: 'Field Issues',
    tabIntake: 'AI & Tools',
    tabNotifications: 'Notifications',
    tabAdmin: 'Admin & Users',
    askAi: 'Ask AI',
    newRequest: 'New request',
    searchPlaceholder: 'Search ID, title, or requester...',
    allTeams: 'All teams',
    moreFilters: 'More filters',
    allTiming: 'All timing',
    committedDate: 'Committed date',
    estimateProvisional: 'Estimate (provisional)',
    notEstimated: 'Not estimated',
    allStatuses: 'All statuses',
    minAiScore: 'Min AI score',
    reset: 'Reset',
    theme: 'Theme',
    themeLight: 'Light',
    themeForest: 'Forest',
    themeMoss: 'Moss',
    previewRole: 'Preview Role',
    portalTour: 'Interactive portal tour',
    showChecklist: 'Show Getting Started checklist',
    hideChecklist: 'Hide Getting Started checklist',
    switchToProd: 'Open Vitara Portal',
    signOut: 'Sign out',
    signInStaging: 'Sign in to Staging',
    trackedRequests: 'Tracked requests',
    chartsToggle: 'Charts',
    cardsView: 'Cards',
    tableView: 'Table',
    sortBy: 'Sort by:',
    sortUpdated: 'Last updated',
    sortAiScore: 'Highest AI score',
    sortNewest: 'Newest submitted',
    sortNeedsUpdate: 'Needs update first',
    exportCsv: 'Export CSV',
    exportExcel: 'Excel (.xlsx)',
    sidebarHeadline: 'Track every Vitara request honestly',
    submitNewRequest: 'Submit new request',
    takeTour: 'Take a 60-sec portal tour',
    filters: 'Filters',
    opSignals: 'Operational Signals',
    lifecycleStatus: 'Lifecycle Status',
    sigNeedsUpdate: 'Needs an update',
    sigUnitCheck: 'Unit Lead check',
    sigCompliance: 'Compliance flag',
    sigWatching: 'Watching',
    sigMine: 'My requests',
    details: 'Details',
    committedPrefix: 'Committed:',
    estimatePrefix: 'Estimate:',
    updatedPrefix: 'Updated',
    reviewPrefix: 'Review:',
    updateNeededBadge: 'Update needed',
    complianceBadge: 'Compliance',
    emptyRequests: 'No requests match the current filters.',
    emptyRequestsSub:
      'Try broadening your search, lowering the minimum AI alignment slider, or clearing filters.',
    clearAllFilters: 'Clear all filters',
    authTitle: 'Vitara Request Portal',
    authSub: 'Sign in with your verified @vitara.ag or @sommalife.com account.',
    continueGoogle: 'Continue with Google',
    connecting: 'Connecting...',
    useWorkEmail: 'Use work email & password instead',
    hideEmailForm: 'Hide email form',
    signIn: 'Sign in',
    createAccount: 'Create account',
    fullName: 'Full name',
    workEmail: 'Work email',
    password: 'Password',
    verifySentTitle: 'Verification email sent',
    verifySentBody: 'Open the verification link in your inbox, then sign in again.',
    backToSignIn: 'Back to sign in',
    forgotPassword: 'Forgot password?',
    resetPasswordTitle: 'Reset your password',
    resetPasswordSub: 'Enter your work email and we will send a password reset link.',
    sendResetLink: 'Send reset link',
    resetEmailSent: 'Password reset link sent. Check your inbox and spam folder.',
    stagingTestLogin: 'Staging Test Login',
    stagingTestLoginSub:
      'Pick any test account below or sign in with a test email to experience every role.',
    previewSavedNote:
      'Sample data. Your changes are saved in this browser only and are not sent to the team.',
    allRequests: 'All requests',
    switchTestAccount: 'Switch test account',
    protectedWorkspace: 'Protected Vitara Workspace',
    assistantName: 'Vitara Assistant',
    assistantSub: 'Explain a request or run built-in actions',
    askVitaraAi: 'Ask Vitara AI',
    actionsBtn: 'Actions',
    createRequestBtn: 'Create Request',
    openFullFormBtn: 'Open Full Form',
    chatPlaceholder: 'Explain what you need, ask about a request, or run a tool...',
    notifAll: 'All',
    notifUnread: 'Unread',
    notifUnit: 'Unit Lead Checks',
    notifWatch: 'Watched Request Updates',
    markAllRead: 'Mark all read',
    markRead: 'Mark read',
    openRequest: 'Open request',
    chartStatusTitle: 'Request Status Summary',
    chartStatusSub: 'Hover a ring segment to inspect or click to filter',
    chartTeamTitle: 'Requests by Team & Health',
    chartTeamSub: 'On-track open work, items needing review, and completed requests',
    chartTierTitle: 'AI Alignment & Timing Readiness',
    chartTierSub:
      'How well requests match Vitara priorities and whether they carry committed dates',
    chartJourneyTitle: 'Request Journey Diagram',
    chartJourneySub:
      'Hover any stage to see what it means, or click a stage to filter matching requests.',
    totalRequestsLabel: 'Total requests',
  },
  fr: {
    loadingPortal: 'Chargement du Portail des Demandes Vitara...',
    languageLabel: 'Langue et pays',
    tabRequests: 'Demandes',
    tabVision: 'Vision',
    tabProduct: 'Espace Produit',
    tabIssues: 'Incidents Terrain',
    tabIntake: 'IA & Outils',
    tabNotifications: 'Notifications',
    tabAdmin: 'Admin & Accès',
    askAi: 'Assistant IA',
    newRequest: 'Nouvelle demande',
    searchPlaceholder: 'Rechercher par ID, titre ou demandeur...',
    allTeams: 'Toutes les équipes',
    moreFilters: 'Plus de filtres',
    allTiming: 'Tous les délais',
    committedDate: 'Date confirmée',
    estimateProvisional: 'Estimation (provisoire)',
    notEstimated: 'Non estimée',
    allStatuses: 'Tous les statuts',
    minAiScore: 'Score IA min.',
    reset: 'Réinitialiser',
    theme: 'Thème',
    themeLight: 'Clair',
    themeForest: 'Forêt',
    themeMoss: 'Mousse',
    previewRole: 'Aperçu du rôle',
    portalTour: 'Visite guidée du portail',
    showChecklist: 'Afficher la liste de démarrage',
    hideChecklist: 'Masquer la liste de démarrage',
    switchToProd: 'Ouvrir le Portail Vitara',
    signOut: 'Se déconnecter',
    signInStaging: 'Se connecter en Staging',
    trackedRequests: 'Demandes suivies',
    chartsToggle: 'Graphiques',
    cardsView: 'Cartes',
    tableView: 'Tableau',
    sortBy: 'Trier par :',
    sortUpdated: 'Dernière mise à jour',
    sortAiScore: 'Meilleur score IA',
    sortNewest: 'Plus récentes',
    sortNeedsUpdate: 'À mettre à jour d’abord',
    exportCsv: 'Exporter CSV',
    exportExcel: 'Excel (.xlsx)',
    sidebarHeadline: 'Suivez chaque demande Vitara en toute clarté',
    submitNewRequest: 'Soumettre une demande',
    takeTour: 'Visite guidée en 60 s',
    filters: 'Filtres',
    opSignals: 'Signaux opérationnels',
    lifecycleStatus: 'Statut du cycle',
    sigNeedsUpdate: 'Mise à jour requise',
    sigUnitCheck: 'Validation chef d’unité',
    sigCompliance: 'Alerte conformité',
    sigWatching: 'Suivies',
    sigMine: 'Mes demandes',
    details: 'Détails',
    committedPrefix: 'Confirmée :',
    estimatePrefix: 'Estimation :',
    updatedPrefix: 'Mise à jour :',
    reviewPrefix: 'Revue :',
    updateNeededBadge: 'Mise à jour requise',
    complianceBadge: 'Conformité',
    emptyRequests: 'Aucune demande ne correspond aux filtres actuels.',
    emptyRequestsSub:
      'Élargissez votre recherche, réduisez le seuil IA minimum ou réinitialisez les filtres.',
    clearAllFilters: 'Effacer les filtres',
    authTitle: 'Portail des Demandes Vitara',
    authSub:
      'Connectez-vous avec votre compte vérifié @vitara.ag ou @sommalife.com.',
    continueGoogle: 'Continuer avec Google',
    connecting: 'Connexion en cours...',
    useWorkEmail: 'Utiliser votre e-mail professionnel et mot de passe',
    hideEmailForm: 'Masquer le formulaire e-mail',
    signIn: 'Se connecter',
    createAccount: 'Créer un compte',
    fullName: 'Nom complet',
    workEmail: 'E-mail professionnel',
    password: 'Mot de passe',
    verifySentTitle: 'E-mail de vérification envoyé',
    verifySentBody:
      'Ouvrez le lien reçu dans votre boîte mail, puis reconnectez-vous.',
    backToSignIn: 'Retour à la connexion',
    forgotPassword: 'Mot de passe oublié ?',
    resetPasswordTitle: 'Réinitialiser le mot de passe',
    resetPasswordSub:
      'Saisissez votre e-mail professionnel pour recevoir un lien de réinitialisation.',
    sendResetLink: 'Envoyer le lien',
    resetEmailSent:
      'Lien de réinitialisation envoyé. Vérifiez votre boîte de réception.',
    stagingTestLogin: 'Connexion de test Staging',
    stagingTestLoginSub:
      'Choisissez un compte de test ci-dessous ou connectez-vous pour tester chaque rôle.',
    previewSavedNote:
      'Données d’exemple. Vos modifications sont enregistrées uniquement dans ce navigateur et ne sont pas envoyées à l’équipe.',
    allRequests: 'Toutes les demandes',
    switchTestAccount: 'Changer de compte test',
    protectedWorkspace: 'Espace Vitara protégé',
    assistantName: 'Assistant Vitara',
    assistantSub: 'Expliquez votre besoin ou lancez une action',
    askVitaraAi: 'Demander à l’IA Vitara',
    actionsBtn: 'Actions',
    createRequestBtn: 'Créer la demande',
    openFullFormBtn: 'Ouvrir le formulaire',
    chatPlaceholder:
      'Décrivez votre besoin, posez une question ou lancez un outil...',
    notifAll: 'Toutes',
    notifUnread: 'Non lues',
    notifUnit: 'Validations d’unité',
    notifWatch: 'Demandes suivies',
    markAllRead: 'Tout marquer comme lu',
    markRead: 'Marquer lu',
    openRequest: 'Ouvrir la demande',
    chartStatusTitle: 'Répartition par statut',
    chartStatusSub: 'Survolez un segment pour voir le détail ou cliquez pour filtrer',
    chartTeamTitle: 'Demandes par équipe et état',
    chartTeamSub:
      'Travaux dans les temps, éléments à revoir et demandes terminées',
    chartTierTitle: 'Alignement IA et maturité des délais',
    chartTierSub:
      'Correspondance avec les priorités Vitara et présence de dates confirmées',
    chartJourneyTitle: 'Diagramme du parcours des demandes',
    chartJourneySub:
      'Survolez chaque étape pour l’explication, ou cliquez pour filtrer.',
    totalRequestsLabel: 'Demandes au total',
  },
} as const satisfies Record<PortalLang, Record<string, string>>;

export type UiStringKey = keyof typeof UI_STRINGS.en;
