'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  BookOpenCheck,
  Bug,
  CalendarClock,
  ChevronDown,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  FlaskConical,
  HelpCircle,
  Inbox,
  Layers,
  LogIn,
  LogOut,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { getConceptExplanation } from '@/domain/explanations';
import {
  PORTAL_LOCALES,
  translateRole,
  translateStatus,
  translateTeam,
} from '@/domain/i18n';
import { STAGING_DUMMY_ACCOUNTS } from '@/domain/seedData';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import {
  DEFAULT_ONBOARDING_STATE,
  loadOnboardingState,
  markChecklistStepDone,
  saveOnboardingState,
  toggleChecklistStep,
  type OnboardingState,
  type OnboardingStep,
  type OnboardingTabKey,
} from '@/domain/onboarding';
import {
  AI_MODEL_LABELS,
  getAiModelLabel,
  REQUEST_STATUSES,
  ROLE_LABELS,
  TEAMS,
  type RequestRecord,
  type RequestStatus,
  type TeamName,
  type UserRole,
} from '@/domain/types';
import { usePortalState, type PortalTab } from '@/hooks/usePortalState';
import type { PortalToolContext } from '@/lib/portalMcp';
import { AuthModal } from './AuthModal';
import { DeclineModal } from './DeclineModal';
import { HelpTooltip } from './HelpTooltip';
import { LanguageSelect, useLanguage } from './LanguageProvider';
import { OnboardingChecklist } from './OnboardingChecklist';
import { ProductionAuthGate } from './ProductionAuthGate';
import { RequestsTab } from './RequestsTab';
import { SubmitRequestModal } from './SubmitRequestModal';
import { useTheme, type PortalTheme } from './ThemeProvider';
import { UpdateRequestModal } from './UpdateRequestModal';
import { WithdrawModal } from './WithdrawModal';

function TabPanelLoading() {
  const { lang } = useLanguage();
  return (
    <div className="rounded-3xl surface-card p-10 text-center text-xs text-[var(--text-muted)]">
      {lang === 'fr' ? 'Chargement de la vue...' : 'Loading view...'}
    </div>
  );
}

const VisionTab = dynamic(
  () => import('./VisionTab').then((m) => m.VisionTab),
  { ssr: false, loading: TabPanelLoading }
);
const ProductHubTab = dynamic(
  () => import('./ProductHubTab').then((m) => m.ProductHubTab),
  { ssr: false, loading: TabPanelLoading }
);
const FieldIssuesTab = dynamic(
  () => import('./FieldIssuesTab').then((m) => m.FieldIssuesTab),
  { ssr: false, loading: TabPanelLoading }
);
const IntakeTab = dynamic(
  () => import('./IntakeTab').then((m) => m.IntakeTab),
  { ssr: false, loading: TabPanelLoading }
);
const NotificationsTab = dynamic(
  () => import('./NotificationsTab').then((m) => m.NotificationsTab),
  { ssr: false, loading: TabPanelLoading }
);
const AdminUsersTab = dynamic(
  () => import('./AdminUsersTab').then((m) => m.AdminUsersTab),
  { ssr: false, loading: TabPanelLoading }
);
const OnboardingModal = dynamic(
  () => import('./OnboardingModal').then((m) => m.OnboardingModal),
  { ssr: false }
);
const PortalChatbot = dynamic(
  () => import('./PortalChatbot').then((m) => m.PortalChatbot),
  { ssr: false }
);

export function PortalShell() {
  const state = usePortalState();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale, lang, localeMeta, t } = useLanguage();

  const [activeTab, setActiveTab] = useState<PortalTab>('requests');
  // Start with null so live unseeded DB never triggers PERMISSION_DENIED on history listener
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null
  );
  const [authOpen, setAuthOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitPrefill, setSubmitPrefill] = useState<{
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
    visibility?: 'team' | 'restricted';
    source?: string;
  } | null>(null);
  const [editTarget, setEditTarget] = useState<RequestRecord | null>(null);
  const [declineTarget, setDeclineTarget] = useState<RequestRecord | null>(
    null
  );
  const [withdrawTarget, setWithdrawTarget] = useState<RequestRecord | null>(
    null
  );
  const [onboarding, setOnboarding] = useState<OnboardingState>(
    DEFAULT_ONBOARDING_STATE
  );
  const [onboardingHydrated, setOnboardingHydrated] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const deepLinkAppliedRef = useRef(false);
  const [requestedSignal, setRequestedSignal] = useState<{
    signal: 'needs_update' | 'unit_check';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    const loaded = loadOnboardingState();
    setOnboarding(loaded);
    setOnboardingHydrated(true);
    // M8: Auto-launch onboarding tour once for first-time visitors (unless deep-linked to a specific request)
    if (typeof window !== 'undefined') {
      const hasReqParam = new URLSearchParams(window.location.search).has('req');
      if (!loaded.hasSeenTutorial && !hasReqParam) {
        setTutorialOpen(true);
      }
    }
  }, []);

  // Deep-linking: auto-open /?req=REQ-104 (by displayId or Firestore id) when requests load
  // P0 Fix: On Production, NEVER evaluate or clear ?req= before the user signs in and live requests load!
  // N8: If ?req= is unmatched or restricted, show a non-leaky toast and clear ?req= from URL
  useEffect(() => {
    if (deepLinkAppliedRef.current || typeof window === 'undefined') return;
    if (!state.authReady) return;
    if (!state.isStaging && !state.isLive) return;
    if (state.isStaging && !state.isLive && !state.stagingDummyHydrated) return;
    if (state.isLive && !state.liveRequestsLoaded) return;
    const reqParam = new URLSearchParams(window.location.search)
      .get('req')
      ?.trim();
    if (!reqParam) return;
    if (!state.isLive && state.requests.length === 0) return;
    const lower = reqParam.toLowerCase();
    const matched = state.requests.find(
      (r) =>
        r.displayId.toLowerCase() === lower || r.id.toLowerCase() === lower
    );
    deepLinkAppliedRef.current = true;
    if (matched) {
      setActiveTab('requests');
      setSelectedRequestId(matched.id);
    } else {
      state.showToast(
        lang === 'fr'
          ? 'Demande introuvable ou accès restreint.'
          : 'Request not found or access is restricted.',
        'error'
      );
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('req');
        window.history.replaceState(null, '', url.pathname + url.search);
      } catch {
        // Ignore history errors
      }
    }
  }, [
    lang,
    state.authReady,
    state.isStaging,
    state.isLive,
    state.stagingDummyHydrated,
    state.liveRequestsLoaded,
    state.requests,
    state.showToast,
  ]);

  // Keep URL query ?req=<displayId> cleanly synced when opening/closing Request Details
  const handleSelectRequest = useCallback(
    (reqId: string | null) => {
      setSelectedRequestId(reqId);
      if (typeof window === 'undefined') return;
      try {
        const url = new URL(window.location.href);
        if (reqId) {
          const found = state.requests.find((r) => r.id === reqId);
          url.searchParams.set('req', found ? found.displayId : reqId);
        } else {
          url.searchParams.delete('req');
        }
        window.history.replaceState(null, '', url.pathname + url.search);
      } catch {
        // Ignore history errors in restricted environments
      }
    },
    [state.requests]
  );

  // Clear stale selectedRequestId (and ?req=) if a restricted request disappears
  // after role switch or visibility revocation so chatbot Escape & URL stay clean
  useEffect(() => {
    if (!selectedRequestId) return;
    if (state.isLive && !state.liveRequestsLoaded) return;
    if (!state.requests.some((r) => r.id === selectedRequestId)) {
      handleSelectRequest(null);
    }
  }, [
    selectedRequestId,
    state.isLive,
    state.liveRequestsLoaded,
    state.requests,
    handleSelectRequest,
  ]);

  useEffect(() => {
    if (!menuOpen && !langMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (
        langMenuRef.current &&
        !langMenuRef.current.contains(e.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, langMenuOpen]);

  const updateOnboarding = (
    updater: (prev: OnboardingState) => OnboardingState
  ) => {
    setOnboarding((prev) => {
      const next = updater(prev);
      saveOnboardingState(next);
      return next;
    });
  };

  // Keep checklist synced as user naturally explores key tabs
  useEffect(() => {
    if (!onboardingHydrated) return;
    const role = state.persona.role;
    const stepByTab: Partial<Record<PortalTab, string[]>> = {
      vision: ['emp_vision', 'adm_vision'],
      product: ['adm_product'],
      intake: ['adm_tools', 'sa_ai', 'sa_connectors', 'sa_sweep'],
      notifications: ['ul_notifs'],
      admin: ['sa_users'],
    };
    const candidates = stepByTab[activeTab];
    if (!candidates?.length) return;
    setOnboarding((prev) => {
      let next = prev;
      for (const id of candidates) {
        if (
          (role === 'employee' && id.startsWith('emp_')) ||
          (role === 'unit_lead' && id.startsWith('ul_')) ||
          (role === 'admin' && id.startsWith('adm_')) ||
          (role === 'super_admin' && id.startsWith('sa_'))
        ) {
          next = markChecklistStepDone(next, id);
        }
      }
      if (next !== prev) saveOnboardingState(next);
      return next;
    });
  }, [activeTab, onboardingHydrated, state.persona.role]);

  // Tier-2 integrated search/filter state shared with RequestsTab
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<'ALL' | string>('ALL');
  const [timingFilter, setTimingFilter] = useState<
    'ALL' | 'committed' | 'provisional' | 'not_estimated'
  >('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RequestStatus>('ALL');
  const [minAiScore, setMinAiScore] = useState(0);

  const allowedTabKeys = useMemo<OnboardingTabKey[]>(
    () => [
      'requests',
      ...(state.canViewVision ? (['vision'] as const) : []),
      ...(state.canViewProductHub ? (['product'] as const) : []),
      ...(state.canViewFieldIssues ? (['issues'] as const) : []),
      ...(state.canViewAiTools ? (['intake'] as const) : []),
      'notifications',
      ...(state.isAdmin ? (['admin'] as const) : []),
    ],
    [
      state.canViewVision,
      state.canViewProductHub,
      state.canViewFieldIssues,
      state.canViewAiTools,
      state.isAdmin,
    ]
  );

  // Never leave unpermitted or non-admin users stranded on a restricted tab
  useEffect(() => {
    if (!allowedTabKeys.includes(activeTab)) {
      setActiveTab('requests');
    }
  }, [activeTab, allowedTabKeys]);

  const unreadNotifs = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  const openCount = useMemo(
    () => state.requests.filter((r) => isOpenStatus(r.status)).length,
    [state.requests]
  );

  const needsUpdateCount = useMemo(
    () => state.requests.filter((r) => computeNeedsUpdate(r).needed).length,
    [state.requests]
  );

  const avgAlignment = useMemo(() => {
    const scored = state.requests.filter((r) => r.aiAssessment != null);
    if (!scored.length) return 0;
    return Math.round(
      scored.reduce((acc, r) => acc + (r.aiAssessment?.alignmentScore ?? 0), 0) /
        scored.length
    );
  }, [state.requests]);

  const tabs = useMemo<
    Array<{
      key: PortalTab;
      label: string;
      icon: typeof Inbox;
      badge?: number;
    }>
  >(
    () => [
      {
        key: 'requests',
        label: t('tabRequests'),
        icon: Inbox,
        badge: state.requests.length,
      },
      ...(state.canViewVision
        ? [{ key: 'vision' as const, label: t('tabVision'), icon: Compass }]
        : []),
      ...(state.canViewProductHub
        ? [{ key: 'product' as const, label: t('tabProduct'), icon: BookOpen }]
        : []),
      ...(state.canViewFieldIssues
        ? [{ key: 'issues' as const, label: t('tabIssues'), icon: Bug }]
        : []),
      ...(state.canViewAiTools
        ? [
            {
              key: 'intake' as const,
              label: t('tabIntake'),
              icon: FileSpreadsheet,
            },
          ]
        : []),
      {
        key: 'notifications',
        label: t('tabNotifications'),
        icon: Bell,
        badge: unreadNotifs > 0 ? unreadNotifs : undefined,
      },
      ...(state.isAdmin
        ? [{ key: 'admin' as const, label: t('tabAdmin'), icon: Users }]
        : []),
    ],
    [
      state.requests.length,
      state.canViewVision,
      state.canViewProductHub,
      state.canViewFieldIssues,
      state.canViewAiTools,
      state.isAdmin,
      unreadNotifs,
      t,
    ]
  );

  const objectives = useMemo<
    Record<
      Exclude<PortalTab, 'requests'>,
      {
        title: string;
        subtitle: string;
        kpis: Array<{ label: string; value: string | number }>;
      }
    >
  >(
    () =>
      lang === 'fr'
        ? {
            vision: {
              title: 'Vision d’entreprise et priorités clés',
              subtitle:
                'Cap stratégique Vitara et priorités trimestrielles utilisées pour l’évaluation IA automatique.',
              kpis: [
                { label: 'Cycle actif', value: state.vision.quarterLabel },
                {
                  label: 'Priorités',
                  value: state.vision.topPriorities.length,
                },
                { label: 'Alignement IA moy.', value: `${avgAlignment}/100` },
              ],
            },
            product: {
              title: 'Espace Produit : Spécifications, Feuille de route & Cycles',
              subtitle:
                'Cahiers des charges, plans trimestriels et classement pondéré des demandes pour la planification.',
              kpis: [
                { label: 'Spécifications', value: state.prds.length },
                { label: 'Éléments feuille de route', value: state.roadmap.length },
                {
                  label: 'Capacité cycle',
                  value: `${state.framework.sprintCapacityPoints} pts`,
                },
              ],
            },
            issues: {
              title: 'Incidents Terrain TreeSyt Mobile',
              subtitle:
                'Synthèse en lecture seule des signalements terrain, erreurs de connexion et captures jointes.',
              kpis: [
                { label: 'Source', value: 'TreeSyt Mobile' },
                { label: 'Mode', value: 'Lecture seule' },
                {
                  label: 'Mode IA',
                  value: getAiModelLabel(state.aiSettings.model, 'fr'),
                },
              ],
            },
            intake: {
              title: 'Assistant IA, Outils Connectés & Automatisations',
              subtitle:
                'Gérez l’IA Vitara, Google Chat, Excel, Google Docs, Sheets, Slack, Teams, Forms et rappels.',
              kpis: [
                {
                  label: 'Mode IA',
                  value: getAiModelLabel(state.aiSettings.model, 'fr'),
                },
                {
                  label: 'Outils actifs',
                  value: state.connectors.filter((c) => c.enabled).length,
                },
                { label: 'Journaux', value: state.automationLogs.length },
              ],
            },
            notifications: {
              title: 'Validations d’unités et alertes suivies',
              subtitle:
                'Alertes en temps réel lorsqu’une unité doit confirmer un impact ou qu’une demande suivie évolue.',
              kpis: [
                { label: 'Non lues', value: unreadNotifs },
                { label: 'Total alertes', value: state.notifications.length },
              ],
            },
            admin: {
              title: 'Administration, Rôles et Accès au Portail',
              subtitle:
                'Gérez les accès Employé, Chef d’unité, Admin Produit et Super Admin sur le portail.',
              kpis: [
                { label: 'Membres', value: state.users.length },
                {
                  label: 'Votre rôle',
                  value: translateRole(state.persona.role, 'fr'),
                },
              ],
            },
          }
        : {
            vision: {
              title: 'Company Vision & Top Priorities',
              subtitle:
                'Published Vitara north star and ranked quarterly priorities powering AI auto-scoring.',
              kpis: [
                { label: 'Active cycle', value: state.vision.quarterLabel },
                {
                  label: 'Top priorities',
                  value: state.vision.topPriorities.length,
                },
                { label: 'Avg AI alignment', value: `${avgAlignment}/100` },
              ],
            },
            product: {
              title: 'Product Hub: Specs, Roadmap & Sprint Planning',
              subtitle:
                'Central product specs, quarterly roadmap plans, and weighted sprint candidate ranking.',
              kpis: [
                { label: 'Product specs', value: state.prds.length },
                { label: 'Roadmap items', value: state.roadmap.length },
                {
                  label: 'Sprint capacity',
                  value: `${state.framework.sprintCapacityPoints} pts`,
                },
              ],
            },
            issues: {
              title: 'TreeSyt Mobile Field Issues',
              subtitle:
                'Read-only summary of mobile issue reports, connection errors, and attached screenshots.',
              kpis: [
                { label: 'Source', value: 'TreeSyt Mobile' },
                { label: 'Mode', value: 'Read-only' },
                {
                  label: 'AI mode',
                  value: AI_MODEL_LABELS[state.aiSettings.model],
                },
              ],
            },
            intake: {
              title: 'AI Assistant, Connected Tools & Automations',
              subtitle:
                'Manage Vitara AI settings, Google Chat, Excel, Google Docs, Sheets, Slack, Teams, Forms, and weekly reminders.',
              kpis: [
                {
                  label: 'AI mode',
                  value: AI_MODEL_LABELS[state.aiSettings.model],
                },
                {
                  label: 'Active tools',
                  value: state.connectors.filter((c) => c.enabled).length,
                },
                { label: 'Activity logs', value: state.automationLogs.length },
              ],
            },
            notifications: {
              title: 'Unit Lead Checks & Watched Request Alerts',
              subtitle:
                'Real-time alerts when cross-unit impact requires confirmation or watched items change status.',
              kpis: [
                { label: 'Unread alerts', value: unreadNotifs },
                { label: 'Total alerts', value: state.notifications.length },
              ],
            },
            admin: {
              title: 'Admin, Roles & Portal Access',
              subtitle:
                'Manage Employee, Unit Lead, Product Admin, and Super Admin permissions across the portal.',
              kpis: [
                { label: 'Team members', value: state.users.length },
                { label: 'Your role', value: ROLE_LABELS[state.persona.role] },
              ],
            },
          },
    [
      lang,
      state.vision.quarterLabel,
      state.vision.topPriorities.length,
      avgAlignment,
      state.prds.length,
      state.roadmap.length,
      state.framework.sprintCapacityPoints,
      state.aiSettings.model,
      state.connectors,
      state.automationLogs.length,
      unreadNotifs,
      state.notifications.length,
      state.users.length,
      state.persona.role,
    ]
  );

  const jumpToRequest = useCallback(
    (requestId: string) => {
      setActiveTab('requests');
      handleSelectRequest(requestId);
    },
    [handleSelectRequest]
  );

  const resetTopFilters = useCallback(() => {
    setSearch('');
    setTeamFilter('ALL');
    setTimingFilter('ALL');
    setStatusFilter('ALL');
    setMinAiScore(0);
  }, []);

  const chatbotContext = useMemo<PortalToolContext>(
    () => ({
      uid: state.persona.uid,
      displayName: state.persona.displayName,
      locale,
      lang,
      isLive: state.isLive,
      isAdmin: state.isAdmin,
      isSuperAdmin: state.isSuperAdmin,
      canViewVision: state.canViewVision,
      canViewProductHub: state.canViewProductHub,
      canViewFieldIssues: state.canViewFieldIssues,
      canViewAiTools: state.canViewAiTools,
      canExportData: state.canExportData,
      allowedTabs: allowedTabKeys,
      requests: state.requests,
      vision: state.vision,
      prds: state.prds,
      roadmap: state.roadmap,
      framework: state.framework,
      aiSettings: state.aiSettings,
      connectors: state.connectors,
      createRequest: state.createRequest,
      toggleWatch: state.toggleWatch,
      upsertPrd: state.upsertPrd,
      testConnector: state.testConnector,
      runAutomationSweep: state.runAutomationSweep,
      navigateTab: setActiveTab,
      openRequest: jumpToRequest,
      openSubmitWithPrefill: (prefill) => {
        setSubmitPrefill(prefill);
        setSubmitOpen(true);
      },
    }),
    [
      state.persona.uid,
      state.persona.displayName,
      state.isLive,
      state.isAdmin,
      state.isSuperAdmin,
      state.canViewVision,
      state.canViewProductHub,
      state.canViewFieldIssues,
      state.canViewAiTools,
      state.canExportData,
      allowedTabKeys,
      state.requests,
      state.vision,
      state.prds,
      state.roadmap,
      state.framework,
      state.aiSettings,
      state.connectors,
      state.createRequest,
      state.toggleWatch,
      state.upsertPrd,
      state.testConnector,
      state.runAutomationSweep,
      jumpToRequest,
      locale,
      lang,
    ]
  );

  if (!state.isStaging && !state.authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg-page)] text-[var(--text-muted)]">
        <img
          src="/brand/vitara-app-icon.png"
          alt="Vitara"
          className="h-9 w-9 animate-pulse rounded-xl"
        />
        <p className="text-xs font-medium">{t('loadingPortal')}</p>
      </div>
    );
  }

  if (!state.isStaging && !state.isLive) {
    return (
      <ProductionAuthGate
        errorBanner={state.errorBanner}
        onClearError={state.clearError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Minimal Two-Tier Deep Pine Header */}
      <header className="z-30 border-b border-[var(--header-border)] lg:sticky lg:top-0">
        {/* TIER 1: Brand + Centered Horizontal Tab Nav + Clean Account/Preferences Menu */}
        <div
          className="sticky top-0 z-30 border-b lg:static"
          style={{
            backgroundColor: 'var(--header-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-1 px-2.5 py-2.5 min-[380px]:gap-1.5 min-[380px]:px-3 sm:gap-3 sm:px-6">
            {/* Brand */}
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className="flex min-w-0 shrink-0 items-center gap-1.5 text-left cursor-pointer min-[380px]:gap-2 sm:gap-2.5"
            >
              <img
                src="/brand/vitara-app-icon.png"
                alt="Vitara"
                className="h-7 w-7 shrink-0 rounded-lg"
              />
              <div className="flex items-center gap-1.5 sm:gap-2">
                <img
                  src="/brand/vitara-wordmark-light.png"
                  alt="VITARA"
                  className="h-2.5 w-auto object-contain min-[380px]:h-3 sm:h-3.5"
                />
                {state.isStaging && (
                  <span className="hidden rounded-full bg-amber-300/20 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-200 min-[410px]:inline-block">
                    STAGING
                  </span>
                )}
              </div>
            </button>

            {/* Desktop Centered Tab Nav */}
            <nav
              aria-label="Primary portal sections"
              className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 min-[1400px]:flex"
            >
              {tabs.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      active ? 'text-white' : 'hover:text-white'
                    }`}
                    style={{
                      color: active ? 'var(--header-text)' : 'var(--header-muted)',
                    }}
                  >
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span
                        className="rounded-full px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? 'var(--header-accent)'
                            : 'var(--header-surface)',
                          color: active ? '#082014' : 'var(--header-text)',
                        }}
                      >
                        {tab.badge}
                      </span>
                    )}
                    {active && (
                      <span
                        className="absolute inset-x-2.5 bottom-0 h-0.5 rounded-full"
                        style={{ backgroundColor: 'var(--header-accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Right Controls: Ask AI + Quick Language Selector + Help Tour + Notification Bell + Account Menu */}
            <div className="flex shrink-0 items-center gap-1 min-[380px]:gap-1.5 sm:gap-2">
              <HelpTooltip
                title={getConceptExplanation('assistant_chatbot', lang).title}
                content={getConceptExplanation('assistant_chatbot', lang).body}
                placement="bottom"
                align="end"
              >
                <button
                  type="button"
                  onClick={() => setChatbotOpen((v) => !v)}
                  aria-label={
                    lang === 'fr'
                      ? 'Afficher ou masquer l’Assistant IA Vitara'
                      : 'Toggle Vitara AI Assistant'
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border px-2 text-xs font-semibold transition-opacity hover:opacity-90 btn-tactile cursor-pointer min-[380px]:px-2.5"
                  style={{
                    backgroundColor: chatbotOpen
                      ? 'var(--header-accent)'
                      : 'var(--header-surface)',
                    borderColor: chatbotOpen
                      ? 'var(--header-accent)'
                      : 'var(--header-border)',
                    color: chatbotOpen ? '#072014' : 'var(--header-text)',
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t('askAi')}</span>
                </button>
              </HelpTooltip>

              {/* Clickable Quick Language / Country Pill */}
              <div ref={langMenuRef} className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setLangMenuOpen((v) => !v)}
                  aria-expanded={langMenuOpen}
                  aria-haspopup="menu"
                  aria-label={t('languageLabel')}
                  title={localeMeta.label}
                  className="inline-flex h-8 items-center gap-1 rounded-full border px-2.5 font-mono-tabular text-[10px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-text)',
                  }}
                >
                  <span>
                    {localeMeta.flag} {localeMeta.shortTag}
                  </span>
                  <ChevronDown className="h-3 w-3 opacity-75" />
                </button>
                {langMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-60 max-h-80 overflow-y-auto rounded-2xl surface-card p-1.5 text-xs text-[var(--text-primary)] shadow-lg animate-tooltip-pop"
                  >
                    {PORTAL_LOCALES.map((loc) => (
                      <button
                        key={loc.code}
                        type="button"
                        onClick={() => {
                          setLocale(loc.code);
                          setLangMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          locale === loc.code
                            ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                            : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <span>
                          {loc.flag} {loc.label}
                        </span>
                        <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {loc.shortTag}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Persistent ? Help / Interactive Tour Button (M8) */}
              <button
                type="button"
                onClick={() => setTutorialOpen(true)}
                aria-label={t('portalTour')}
                title={t('portalTour')}
                className="flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--header-surface)',
                  borderColor: 'var(--header-border)',
                  color: 'var(--header-text)',
                }}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                aria-label={
                  lang === 'fr'
                    ? `Notifications${unreadNotifs > 0 ? `, ${unreadNotifs} non lue(s)` : ''}`
                    : `Notifications${unreadNotifs > 0 ? `, ${unreadNotifs} unread` : ''}`
                }
                className="relative flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--header-surface)',
                  borderColor: 'var(--header-border)',
                  color: 'var(--header-text)',
                }}
              >
                <Bell className="h-3.5 w-3.5" />
                {unreadNotifs > 0 && (
                  <span
                    className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                    style={{
                      backgroundColor: 'var(--header-accent)',
                      color: '#072014',
                    }}
                  >
                    {unreadNotifs}
                  </span>
                )}
              </button>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex h-8 items-center gap-1 rounded-full border px-2 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer min-[380px]:gap-1.5 sm:gap-2 sm:px-3"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-text)',
                  }}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      state.isLive ? 'bg-emerald-400' : 'bg-amber-300'
                    }`}
                  />
                  <span className="max-w-[54px] truncate min-[380px]:max-w-[74px] sm:max-w-[115px]">
                    {state.isLive || state.stagingDummyAccount
                      ? state.persona.displayName
                      : translateRole(state.persona.role, lang)}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-75" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-72 space-y-3 rounded-2xl surface-card p-3.5 text-xs text-[var(--text-primary)] shadow-lg animate-tooltip-pop"
                  >
                    <div className="border-b border-[var(--border-subtle)] pb-2.5">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {state.persona.displayName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {translateRole(state.persona.role, lang)}
                        {state.persona.unit
                          ? ` · ${translateTeam(state.persona.unit, lang)}`
                          : ''}
                        {state.isStaging
                          ? state.isLive
                            ? lang === 'fr'
                              ? ' · Staging en direct'
                              : ' · Live Staging'
                            : state.stagingDummyAccount
                              ? lang === 'fr'
                                ? ' · Compte test Staging'
                                : ' · Staging Test Login'
                              : lang === 'fr'
                                ? ' · Aperçu Staging'
                                : ' · Staging Preview'
                          : null}
                      </p>
                    </div>

                    {/* Language & Country Selector (West African & International French + English) */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {t('languageLabel')}
                      </p>
                      <LanguageSelect />
                    </div>

                    {/* Theme Picker */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {t('theme')}
                      </p>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-elevated)] p-1">
                        {(
                          [
                            { id: 'vitara-light', label: t('themeLight') },
                            { id: 'forest-dark', label: t('themeForest') },
                            { id: 'moss-dark', label: t('themeMoss') },
                          ] as Array<{ id: PortalTheme; label: string }>
                        ).map((themeOpt) => {
                          const active = theme === themeOpt.id;
                          return (
                            <button
                              key={themeOpt.id}
                              type="button"
                              onClick={() => setTheme(themeOpt.id)}
                              className={`rounded-lg py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {themeOpt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Staging Role Preview Switcher */}
                    {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
                      !state.isLive && (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="staging-persona-select"
                            className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                          >
                            {t('previewRole')}
                          </label>
                          <select
                            id="staging-persona-select"
                            value={state.sandboxRole}
                            onChange={(e) =>
                              state.setSandboxRole(e.target.value as UserRole)
                            }
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
                          >
                            <option value="employee">
                              {lang === 'fr'
                                ? 'Employé (Opérations)'
                                : 'Employee (Ops)'}
                            </option>
                            <option value="unit_lead">
                              {lang === 'fr'
                                ? 'Chef d’unité (Finance)'
                                : 'Unit Lead (Finance)'}
                            </option>
                            <option value="admin">
                              {translateRole('admin', lang)}
                            </option>
                            <option value="super_admin">
                              {translateRole('super_admin', lang)}
                            </option>
                          </select>
                        </div>
                      )}

                    {/* Quick Guide & Checklist */}
                    <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setTutorialOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                        {t('portalTour')}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          updateOnboarding((prev) => ({
                            ...prev,
                            checklistDismissed: !prev.checklistDismissed,
                            checklistCollapsed: false,
                          }));
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        <BookOpenCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                        {onboarding.checklistDismissed
                          ? t('showChecklist')
                          : t('hideChecklist')}
                      </button>

                      {state.isStaging && (
                        <a
                          href="https://vitararequestportal.web.app"
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <span>{t('switchToProd')}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {/* Sign in / Switch Test Account / Sign out */}
                    <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                      {state.isLive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            void state.signOutUser();
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--status-danger-text)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          {t('signOut')}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              setAuthOpen(true);
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-3 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                          >
                            <LogIn className="h-3.5 w-3.5" />
                            {state.stagingDummyAccount
                              ? t('switchTestAccount')
                              : t('signInStaging')}
                          </button>
                          {state.stagingDummyAccount && (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuOpen(false);
                                state.signOutStagingDummy();
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--status-danger-text)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              {t('signOut')}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile / Tablet Horizontal Tab Strip */}
          <div
            className="flex items-center gap-1 overflow-x-auto border-t px-4 min-[1400px]:hidden sm:px-6"
            style={{ borderColor: 'var(--header-border)' }}
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className="inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--header-accent)' : 'transparent',
                    color: active ? 'var(--header-text)' : 'var(--header-muted)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className="rounded-full px-1.5 py-0.5 font-mono-tabular text-[10px]"
                      style={{
                        backgroundColor: 'var(--header-surface)',
                        color: 'var(--header-text)',
                      }}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* TIER 2: Minimal Integrated Filter Strip (Requests Tab) or Compact Header (Other Tabs) */}
        <div
          className="border-b"
          style={{
            backgroundColor: 'var(--header-tier2-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          {activeTab === 'requests' ? (
            <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6 space-y-2.5">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-0 lg:divide-x lg:divide-[#234f3b]">
                {/* Search */}
                <div className="flex h-9 min-w-0 flex-1 items-center gap-2 lg:pr-4">
                  <Search
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
                  <input
                    type="text"
                    aria-label={t('searchPlaceholder')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[#89ae9b]"
                    style={{ color: 'var(--header-text)' }}
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label={lang === 'fr' ? 'Effacer la recherche' : 'Clear search'}
                      onClick={() => setSearch('')}
                      className="flex h-6 w-6 items-center justify-center rounded-full opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Team Selector */}
                <div className="flex h-9 items-center gap-2 lg:w-52 lg:px-4">
                  <Users
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
                  <select
                    aria-label={t('allTeams')}
                    value={teamFilter}
                    onChange={(e) => setTeamFilter(e.target.value)}
                    className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                    style={{ color: 'var(--header-text)' }}
                  >
                    <option value="ALL" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      {t('allTeams')}
                    </option>
                    {TEAMS.map((teamName) => (
                      <option
                        key={teamName}
                        value={teamName}
                        className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        {translateTeam(teamName, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Selector */}
                <div className="flex h-9 items-center gap-2 lg:w-52 lg:px-4">
                  <Layers
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
                  <select
                    aria-label={t('allStatuses')}
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'ALL' | RequestStatus)
                    }
                    className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                    style={{ color: 'var(--header-text)' }}
                  >
                    <option value="ALL" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      {t('allStatuses')} ({state.requests.length})
                    </option>
                    {REQUEST_STATUSES.map((s) => (
                      <option key={s} value={s} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {translateStatus(s, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* More Filters Toggle (Timing & AI Score) */}
                <div className="flex h-9 items-center justify-end lg:pl-4">
                  <button
                    type="button"
                    onClick={() => setMoreFiltersOpen((v) => !v)}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-colors hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor:
                        moreFiltersOpen ||
                        timingFilter !== 'ALL' ||
                        minAiScore > 0
                          ? 'var(--header-accent)'
                          : 'var(--header-surface)',
                      borderColor: 'var(--header-border)',
                      color:
                        moreFiltersOpen ||
                        timingFilter !== 'ALL' ||
                        minAiScore > 0
                          ? '#072014'
                          : 'var(--header-text)',
                    }}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>{t('filters')}</span>
                    {(timingFilter !== 'ALL' || minAiScore > 0) && (
                      <span className="font-mono-tabular">
                        ({(timingFilter !== 'ALL' ? 1 : 0) + (minAiScore > 0 ? 1 : 0)})
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {moreFiltersOpen && (
                <div className="grid grid-cols-1 gap-3 border-t border-[#234f3b] pt-2.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--header-muted)' }}
                    />
                    <select
                      aria-label={
                        lang === 'fr'
                          ? 'Filtrer par mode de délai'
                          : 'Filter by timing mode'
                      }
                      value={timingFilter}
                      onChange={(e) =>
                        setTimingFilter(e.target.value as typeof timingFilter)
                      }
                      className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                      style={{ color: 'var(--header-text)' }}
                    >
                      <option value="ALL" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {t('allTiming')}
                      </option>
                      <option value="committed" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {t('committedDate')}
                      </option>
                      <option value="provisional" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {t('estimateProvisional')}
                      </option>
                      <option value="not_estimated" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {t('notEstimated')}
                      </option>
                    </select>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className="shrink-0 text-[11px] font-medium"
                      style={{ color: 'var(--header-muted)' }}
                    >
                      {t('minAiScore')}:
                    </span>
                    <input
                      type="range"
                      aria-label={
                        lang === 'fr'
                          ? 'Score d’alignement IA minimum'
                          : 'Minimum AI alignment score'
                      }
                      min={0}
                      max={90}
                      step={5}
                      value={minAiScore}
                      onChange={(e) => setMinAiScore(Number(e.target.value))}
                      className="vitara-range flex-1"
                    />
                    <span className="w-12 text-right font-mono-tabular text-[11px] font-semibold">
                      {minAiScore}+
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <h1 className="font-serif-editorial text-xl font-medium tracking-tight">
                  {objectives[activeTab].title}
                </h1>
                <p
                  className="text-xs"
                  style={{ color: 'var(--header-muted)' }}
                >
                  {objectives[activeTab].subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {objectives[activeTab].kpis.map((k) => (
                  <div
                    key={k.label}
                    className="rounded-full border px-3 py-1 text-[11px]"
                    style={{
                      backgroundColor: 'var(--header-surface)',
                      borderColor: 'var(--header-border)',
                    }}
                  >
                    <span style={{ color: 'var(--header-muted)' }}>
                      {k.label}:{' '}
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      {k.value}
                    </span>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setSubmitOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--header-accent)',
                    color: '#072014',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('newRequest')}
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 pb-24 sm:px-6">
        {/* STAGING-ONLY Dummy Test Login Bar (strictly absent in Production) */}
        {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' && !state.isLive && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)]">
                <FlaskConical className="h-3.5 w-3.5" />
                {t('stagingTestLogin')}:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STAGING_DUMMY_ACCOUNTS.map((acct) => {
                  const active =
                    state.stagingDummyAccount?.id === acct.id ||
                    (!state.stagingDummyAccount &&
                      state.persona.uid === acct.uid);
                  return (
                    <button
                      key={acct.id}
                      type="button"
                      onClick={() => state.signInStagingDummy(acct.id)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all btn-tactile cursor-pointer ${
                        active
                          ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {acct.displayName.split(' ')[0]} ·{' '}
                      {translateRole(acct.role, lang)}
                      {acct.id === 'dummy-custom-tester'
                        ? lang === 'fr'
                          ? ' (Perso.)'
                          : ' (Custom)'
                        : ''}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <LogIn className="h-3 w-3" />
              {lang === 'fr' ? 'Écran de connexion test' : 'Test Login Screen'}
            </button>
            <p className="w-full text-[11px] text-[var(--text-secondary)]">
              {t('previewSavedNote')}
            </p>
          </div>
        )}

        {state.errorBanner && (
          <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs badge-danger">
            <span>{state.errorBanner}</span>
            <button
              type="button"
              onClick={state.clearError}
              aria-label={lang === 'fr' ? 'Fermer l’erreur' : 'Dismiss error'}
              className="shrink-0 rounded-lg p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {onboardingHydrated && !onboarding.checklistDismissed && (
          <OnboardingChecklist
            role={state.persona.role}
            state={onboarding}
            allowedTabs={allowedTabKeys}
            onToggleStep={(stepId) =>
              updateOnboarding((prev) => toggleChecklistStep(prev, stepId))
            }
            onRunStepAction={(step: OnboardingStep) => {
              updateOnboarding((prev) => markChecklistStepDone(prev, step.id));
              setActiveTab(step.targetTab);
              if (step.action === 'open_submit') {
                setSubmitOpen(true);
              } else if (step.action === 'filter_needs_update') {
                resetTopFilters();
                setRequestedSignal({
                  signal: 'needs_update',
                  nonce: Date.now(),
                });
              } else if (step.action === 'filter_unit_check') {
                resetTopFilters();
                setRequestedSignal({
                  signal: 'unit_check',
                  nonce: Date.now(),
                });
              }
            }}
            onOpenTutorial={() => setTutorialOpen(true)}
            onToggleCollapse={() =>
              updateOnboarding((prev) => ({
                ...prev,
                checklistCollapsed: !prev.checklistCollapsed,
              }))
            }
            onDismiss={() =>
              updateOnboarding((prev) => ({
                ...prev,
                checklistDismissed: true,
              }))
            }
          />
        )}

        {/* Active Tab View */}
        <div key={activeTab} className="animate-tab-enter">
        {activeTab === 'requests' && (
          <RequestsTab
            requests={state.requests}
            prds={state.prds}
            roadmap={state.roadmap}
            vision={state.vision}
            aiSettings={state.aiSettings}
            persona={state.persona}
            isAdmin={state.isAdmin}
            isLive={state.isLive}
            requestsReady={!state.isLive || state.liveRequestsLoaded}
            canExportData={state.canExportData}
            openCount={openCount}
            needsUpdateCount={needsUpdateCount}
            avgAlignment={avgAlignment}
            sandboxHistory={state.sandboxHistory}
            sandboxAttachments={state.sandboxAttachments}
            selectedRequestId={selectedRequestId}
            onSelectRequest={handleSelectRequest}
            search={search}
            teamFilter={teamFilter}
            timingFilter={timingFilter}
            statusFilter={statusFilter}
            minAiScore={minAiScore}
            onStatusFilterChange={setStatusFilter}
            onTeamFilterChange={setTeamFilter}
            onResetTopFilters={resetTopFilters}
            onOpenSubmitModal={() => {
              updateOnboarding((prev) =>
                markChecklistStepDone(prev, 'emp_submit')
              );
              setSubmitOpen(true);
            }}
            requestedSignal={requestedSignal}
            onOpenTutorial={() => setTutorialOpen(true)}
            onEdit={setEditTarget}
            onDecline={setDeclineTarget}
            onWithdraw={setWithdrawTarget}
            onToggleWatch={async (requestId) => {
              await state.toggleWatch(requestId);
              updateOnboarding((prev) =>
                markChecklistStepDone(
                  markChecklistStepDone(prev, 'emp_watch'),
                  'ul_watch'
                )
              );
            }}
            onRespondUnit={async (input) => {
              await state.respondUnitImpact(input);
              updateOnboarding((prev) =>
                markChecklistStepDone(prev, 'ul_respond')
              );
            }}
            onRescore={state.rescoreRequest}
            onDraftPrd={state.upsertPrd}
            onShowToast={state.showToast}
            onError={state.reportError}
          />
        )}

        {activeTab === 'vision' && state.canViewVision && (
          <VisionTab
            vision={state.vision}
            requests={state.requests}
            isAdmin={state.isAdmin}
            onSaveVision={state.updateVision}
          />
        )}

        {activeTab === 'product' && state.canViewProductHub && (
          <ProductHubTab
            prds={state.prds}
            roadmap={state.roadmap}
            framework={state.framework}
            requests={state.requests}
            aiSettings={state.aiSettings}
            isLive={state.isLive}
            isAdmin={state.isAdmin}
            onUpsertPrd={state.upsertPrd}
            onIngestRoadmap={state.ingestRoadmap}
            onUpdateFramework={state.updateFramework}
            onJumpToRequest={jumpToRequest}
          />
        )}

        {activeTab === 'issues' && state.canViewFieldIssues && (
          <FieldIssuesTab
            aiSettings={state.aiSettings}
            isLive={state.isLive}
            canPromote={state.canPromoteFieldIssues}
            onAnalyze={state.analyzeReportedIssues}
            onPromoteToRequest={(draft) => {
              setSubmitPrefill(draft);
              setSubmitOpen(true);
            }}
            onError={state.reportError}
          />
        )}

        {activeTab === 'intake' && state.canViewAiTools && (
          <IntakeTab
            intakeSettings={state.intakeSettings}
            intakeLogs={state.intakeLogs}
            aiSettings={state.aiSettings}
            connectors={state.connectors}
            automationLogs={state.automationLogs}
            requests={state.requests}
            roadmap={state.roadmap}
            vision={state.vision}
            isAdmin={state.isAdmin}
            isSuperAdmin={state.isSuperAdmin}
            isLive={state.isLive}
            canExportData={state.canExportData}
            onOpenSubmitModal={() => setSubmitOpen(true)}
            onSimulateGoogleForm={state.createRequest}
            onConfigureIntake={state.configureIntake}
            onConfigureAiSettings={state.configureAiSettings}
            onUpsertConnector={state.upsertConnector}
            onDeleteConnector={state.deleteConnector}
            onTestConnector={state.testConnector}
            onBulkImportRequests={state.bulkImportRequests}
            onImportGoogleDoc={state.importGoogleDoc}
            onRunAutomationSweep={state.runAutomationSweep}
            onError={state.reportError}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsTab
            notifications={state.notifications}
            isStaging={state.isStaging}
            isLive={state.isLive}
            onMarkRead={state.markNotificationsRead}
            onJumpToRequest={jumpToRequest}
            onError={state.reportError}
          />
        )}

        {activeTab === 'admin' && state.isAdmin && (
          <AdminUsersTab
            users={state.users}
            roleInvites={state.roleInvites}
            superAdminEmails={state.superAdminEmails}
            primarySuperAdminEmail={state.primarySuperAdminEmail}
            isSuperAdmin={state.isSuperAdmin}
            isStaging={state.isStaging}
            isLive={state.isLive}
            onAssignRole={state.setUserRole}
            onDeleteInvite={state.deleteRoleInvite}
            onSeedData={state.seedData}
          />
        )}
        </div>
      </main>

      {/* Modals */}
      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        activeDummyAccountId={
          state.isStaging ? state.stagingDummyAccount?.id ?? null : null
        }
        onStagingDummyLogin={
          state.isStaging ? state.signInStagingDummy : undefined
        }
        onStagingDummyEmailLogin={
          state.isStaging ? state.signInStagingDummyByEmail : undefined
        }
      />

      <SubmitRequestModal
        open={submitOpen}
        onClose={() => {
          setSubmitOpen(false);
          setSubmitPrefill(null);
        }}
        vision={state.vision}
        hasLiveVision={state.hasLiveVision}
        roadmap={state.roadmap}
        framework={state.framework}
        aiSettings={state.aiSettings}
        isLive={state.isLive}
        prefill={submitPrefill}
        onSubmit={state.createRequest}
      />

      <UpdateRequestModal
        request={editTarget}
        prds={state.prds}
        roadmap={state.roadmap}
        onClose={() => setEditTarget(null)}
        onSave={state.updateRequest}
      />

      <WithdrawModal
        request={withdrawTarget}
        onClose={() => setWithdrawTarget(null)}
        onConfirm={state.withdrawRequest}
      />

      <DeclineModal
        request={declineTarget}
        onClose={() => setDeclineTarget(null)}
        onConfirm={state.declineRequest}
      />

      <OnboardingModal
        open={tutorialOpen}
        role={state.persona.role}
        isLive={state.isLive}
        checklistDismissed={onboarding.checklistDismissed}
        allowedTabs={allowedTabKeys}
        onClose={() => {
          updateOnboarding((prev) => ({ ...prev, hasSeenTutorial: true }));
          setTutorialOpen(false);
        }}
        onComplete={() => {
          updateOnboarding((prev) => ({
            ...prev,
            hasSeenTutorial: true,
            tutorialCompleted: true,
          }));
          setTutorialOpen(false);
        }}
        onRestoreChecklist={() => {
          updateOnboarding((prev) => ({
            ...prev,
            checklistDismissed: false,
            checklistCollapsed: false,
          }));
          setTutorialOpen(false);
        }}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onOpenSubmitModal={() => setSubmitOpen(true)}
      />

      {state.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-4 right-4 z-50 rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xl animate-toast-in sm:left-auto sm:right-5 sm:max-w-sm ${
            state.toast.tone === 'error' ? 'toast-danger' : 'toast-success'
          }`}
        >
          {state.toast.message}
        </div>
      )}

      <PortalChatbot
        open={chatbotOpen}
        onOpenChange={setChatbotOpen}
        context={chatbotContext}
        hasOtherModalOpen={Boolean(
          authOpen ||
            submitOpen ||
            editTarget ||
            declineTarget ||
            withdrawTarget ||
            tutorialOpen ||
            selectedRequestId
        )}
      />
    </div>
  );
}
