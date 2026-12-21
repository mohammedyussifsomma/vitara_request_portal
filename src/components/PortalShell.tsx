'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Bug,
  CalendarClock,
  Compass,
  FileSpreadsheet,
  HelpCircle,
  Inbox,
  Layers,
  LogIn,
  LogOut,
  Palette,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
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
  REQUEST_STATUSES,
  ROLE_LABELS,
  TEAMS,
  type RequestRecord,
  type RequestStatus,
  type TeamName,
  type UserRole,
} from '@/domain/types';
import { usePortalState, type PortalTab } from '@/hooks/usePortalState';
import { AdminUsersTab } from './AdminUsersTab';
import { AuthModal } from './AuthModal';
import { DeclineModal } from './DeclineModal';
import { FieldIssuesTab } from './FieldIssuesTab';
import { IntakeTab } from './IntakeTab';
import { NotificationsTab } from './NotificationsTab';
import { OnboardingChecklist } from './OnboardingChecklist';
import { OnboardingModal } from './OnboardingModal';
import { ProductHubTab } from './ProductHubTab';
import { RequestsTab } from './RequestsTab';
import { SubmitRequestModal } from './SubmitRequestModal';
import { useTheme, type PortalTheme } from './ThemeProvider';
import { UpdateRequestModal } from './UpdateRequestModal';
import { VisionTab } from './VisionTab';
import { WithdrawModal } from './WithdrawModal';

export function PortalShell() {
  const state = usePortalState();
  const { theme, setTheme } = useTheme();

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
  const [requestedSignal, setRequestedSignal] = useState<{
    signal: 'needs_update' | 'unit_check';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    const loaded = loadOnboardingState();
    if (!loaded.hasSeenTutorial) {
      const next = { ...loaded, hasSeenTutorial: true };
      saveOnboardingState(next);
      setOnboarding(next);
      setTutorialOpen(true);
    } else {
      setOnboarding(loaded);
    }
    setOnboardingHydrated(true);
  }, []);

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

  const allowedTabKeys: OnboardingTabKey[] = [
    'requests',
    ...(state.canViewVision ? (['vision'] as const) : []),
    ...(state.canViewProductHub ? (['product'] as const) : []),
    ...(state.canViewFieldIssues ? (['issues'] as const) : []),
    ...(state.canViewAiTools ? (['intake'] as const) : []),
    'notifications',
    ...(state.isAdmin ? (['admin'] as const) : []),
  ];

  // Never leave unpermitted or non-admin users stranded on a restricted tab
  useEffect(() => {
    if (!allowedTabKeys.includes(activeTab)) {
      setActiveTab('requests');
    }
  }, [
    activeTab,
    state.canViewVision,
    state.canViewProductHub,
    state.canViewFieldIssues,
    state.canViewAiTools,
    state.isAdmin,
  ]);

  const unreadNotifs = state.notifications.filter((n) => !n.read).length;
  const openCount = state.requests.filter((r) => isOpenStatus(r.status)).length;
  const needsUpdateCount = state.requests.filter(
    (r) => computeNeedsUpdate(r).needed
  ).length;

  // Average ONLY scored requests
  const scoredRequests = state.requests.filter((r) => r.aiAssessment != null);
  const avgAlignment = scoredRequests.length
    ? Math.round(
        scoredRequests.reduce(
          (acc, r) => acc + (r.aiAssessment?.alignmentScore ?? 0),
          0
        ) / scoredRequests.length
      )
    : 0;

  const tabs: Array<{
    key: PortalTab;
    label: string;
    icon: typeof Inbox;
    badge?: number;
  }> = [
    {
      key: 'requests',
      label: 'Requests',
      icon: Inbox,
      badge: state.requests.length,
    },
    ...(state.canViewVision
      ? [{ key: 'vision' as const, label: 'Vision', icon: Compass }]
      : []),
    ...(state.canViewProductHub
      ? [{ key: 'product' as const, label: 'Product Hub', icon: BookOpen }]
      : []),
    ...(state.canViewFieldIssues
      ? [{ key: 'issues' as const, label: 'Field Issues', icon: Bug }]
      : []),
    ...(state.canViewAiTools
      ? [{ key: 'intake' as const, label: 'AI & Tools', icon: FileSpreadsheet }]
      : []),
    {
      key: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifs > 0 ? unreadNotifs : undefined,
    },
    ...(state.isAdmin
      ? [{ key: 'admin' as const, label: 'Admin & Users', icon: Users }]
      : []),
  ];

  const objectives: Record<
    Exclude<PortalTab, 'requests'>,
    {
      title: string;
      subtitle: string;
      kpis: Array<{ label: string; value: string | number }>;
    }
  > = {
    vision: {
      title: 'Company Vision & Top Priorities',
      subtitle:
        'Published Vitara north star and ranked quarterly priorities powering AI auto-scoring.',
      kpis: [
        { label: 'Active cycle', value: state.vision.quarterLabel },
        { label: 'Top priorities', value: state.vision.topPriorities.length },
        { label: 'Avg AI alignment', value: `${avgAlignment}/100` },
      ],
    },
    product: {
      title: 'Product Hub: PRDs, Roadmap & Decision Matrix',
      subtitle:
        'Central PRD bucket, ingested quarterly roadmap lanes, and weighted sprint candidate ranking.',
      kpis: [
        { label: 'PRDs in bucket', value: state.prds.length },
        { label: 'Roadmap items', value: state.roadmap.length },
        {
          label: 'Sprint capacity',
          value: `${state.framework.sprintCapacityPoints} pts`,
        },
      ],
    },
    issues: {
      title: 'TreeSyt Field Issues & Storage Telemetry',
      subtitle:
        'Read-only root-cause analytics from (default) Firestore error collections & Firebase Storage.',
      kpis: [
        { label: 'Source DB', value: '(default) read-only' },
        { label: 'Storage', value: 'treesyt-3bac7' },
        { label: 'AI model', value: state.aiSettings.model },
      ],
    },
    intake: {
      title: 'Firebase AI Studio, Connected Tools & Automations',
      subtitle:
        'Configure Firebase AI models, sync Google Chat, Excel, Google Docs, Sheets, Slack, Teams, Forms, and scheduled sweeps.',
      kpis: [
        { label: 'AI model', value: state.aiSettings.model },
        {
          label: 'Active tools',
          value: state.connectors.filter((c) => c.enabled).length,
        },
        { label: 'Automation runs', value: state.automationLogs.length },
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
      title: 'Admin, Roles & Portal Governance',
      subtitle:
        'Manage Employee, Unit Lead, Product Admin, and Super Admin permissions on isolated request-tracker infrastructure.',
      kpis: [
        { label: 'Directory users', value: state.users.length },
        { label: 'Your role', value: ROLE_LABELS[state.persona.role] },
      ],
    },
  };

  const jumpToRequest = (requestId: string) => {
    setActiveTab('requests');
    setSelectedRequestId(requestId);
  };

  const resetTopFilters = () => {
    setSearch('');
    setTeamFilter('ALL');
    setTimingFilter('ALL');
    setStatusFilter('ALL');
    setMinAiScore(0);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Two-Tier Deep Pine Top Header (Reference UI Inspired)
          On mobile (< lg), only Tier 1 stays sticky so Tier 2 filters never cover half the screen.
          On desktop (lg+), the full two-tier chrome stays pinned cleanly. */}
      <header className="z-30 shadow-md lg:sticky lg:top-0">
        {/* TIER 1: Brand + Centered Horizontal Tab Nav + Controls */}
        <div
          className="sticky top-0 z-30 border-b lg:static"
          style={{
            backgroundColor: 'var(--header-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 xl:flex-nowrap">
            {/* Brand: Official Vitara App Icon + Light Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className="flex shrink-0 items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src="/brand/vitara-app-icon.png"
                alt="Vitara"
                className="h-8 w-8 rounded-lg shadow-sm"
              />
              <div className="flex flex-col items-start">
                <img
                  src="/brand/vitara-wordmark-light.png"
                  alt="VITARA"
                  className="h-3.5 w-auto object-contain"
                />
                <span
                  className="mt-0.5 flex items-center gap-1.5 text-[10px] font-medium whitespace-nowrap"
                  style={{ color: 'var(--header-muted)' }}
                >
                  <span>Request Portal</span>
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      state.isLive ? 'bg-emerald-400' : 'bg-amber-300'
                    }`}
                  />
                  <span>{state.isLive ? 'Live' : 'Sandbox'}</span>
                </span>
              </div>
            </button>

            {/* Desktop Centered Tab Nav */}
            <nav
              aria-label="Primary portal sections"
              className="hidden min-w-0 items-center gap-0.5 xl:flex"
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

            {/* Right Controls: Theme + Sandbox Role + Bell + Auth */}
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:gap-2 xl:shrink-0 xl:flex-nowrap">
              {/* Green-Family Theme Switcher */}
              <div
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border p-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--header-surface)',
                  borderColor: 'var(--header-border)',
                }}
              >
                <Palette
                  className="ml-2 mr-0.5 h-3 w-3 shrink-0"
                  style={{ color: 'var(--header-muted)' }}
                />
                {(
                  [
                    { id: 'vitara-light', label: 'Light' },
                    { id: 'forest-dark', label: 'Forest' },
                    { id: 'moss-dark', label: 'Moss' },
                  ] as Array<{ id: PortalTheme; label: string }>
                ).map((t) => {
                  const active = theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className="rounded-full px-2 py-1 font-semibold transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? 'var(--header-accent)'
                          : 'transparent',
                        color: active ? '#072014' : 'var(--header-muted)',
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Sandbox Persona Switcher */}
              {!state.isLive && (
                <select
                  aria-label="Sandbox Persona"
                  value={state.sandboxRole}
                  onChange={(e) =>
                    state.setSandboxRole(e.target.value as UserRole)
                  }
                  className="max-w-[155px] truncate rounded-full border px-2.5 py-1.5 text-[11px] font-medium outline-none sm:max-w-[170px]"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-text)',
                  }}
                >
                  <option value="employee" className="text-black">
                    Employee (Ops)
                  </option>
                  <option value="unit_lead" className="text-black">
                    Unit Lead (Finance)
                  </option>
                  <option value="admin" className="text-black">
                    Product Admin
                  </option>
                  <option value="super_admin" className="text-black">
                    Super Admin
                  </option>
                </select>
              )}

              {/* Help / Interactive Tutorial */}
              <button
                type="button"
                onClick={() => setTutorialOpen(true)}
                aria-label="Open interactive tutorial and onboarding"
                title="Interactive tutorial & onboarding"
                className="flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--header-surface)',
                  borderColor: 'var(--header-border)',
                  color: 'var(--header-text)',
                }}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>

              {/* Notification Bell */}
              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                aria-label={`Notifications${unreadNotifs > 0 ? `, ${unreadNotifs} unread` : ''}`}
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

              {/* Auth / Profile */}
              {state.isLive ? (
                <div
                  className="flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-text)',
                  }}
                >
                  <Shield
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-accent)' }}
                  />
                  <span className="hidden max-w-[110px] truncate font-medium sm:inline">
                    {state.persona.displayName}
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'rgba(82, 229, 143, 0.16)',
                      color: 'var(--header-accent)',
                    }}
                  >
                    {ROLE_LABELS[state.persona.role]}
                  </span>
                  <button
                    type="button"
                    onClick={state.signOutUser}
                    aria-label="Sign out"
                    className="ml-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--header-accent)',
                    color: '#072014',
                  }}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </button>
              )}
            </div>
          </div>

          {/* Mobile / Tablet Horizontal Tab Strip */}
          <div
            className="flex items-center gap-1 overflow-x-auto border-t px-4 xl:hidden sm:px-6"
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

        {/* TIER 2: Integrated Filter Strip (Requests Tab) or Objective KPI Strip (Other Tabs) */}
        <div
          className="border-b"
          style={{
            backgroundColor: 'var(--header-tier2-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          {activeTab === 'requests' ? (
            <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-2.5 px-4 py-3 sm:grid-cols-2 sm:px-6 lg:grid-cols-5 lg:items-center lg:gap-0 lg:divide-x lg:divide-[#234f3b]">
              {/* Search */}
              <div className="flex items-center gap-2.5 lg:pr-4">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-muted)',
                  }}
                >
                  <Search className="h-3.5 w-3.5" />
                </span>
                <input
                  type="text"
                  aria-label="Search requests"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, title, requester..."
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[#89ae9b]"
                  style={{ color: 'var(--header-text)' }}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch('')}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Team Selector (matches team OR impactedUnitNames) */}
              <div className="flex items-center gap-2.5 lg:px-4">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-muted)',
                  }}
                >
                  <Users className="h-3.5 w-3.5" />
                </span>
                <select
                  aria-label="Filter by team or impacted unit"
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                  style={{ color: 'var(--header-text)' }}
                >
                  <option value="ALL" className="text-black">
                    All teams &amp; units
                  </option>
                  {TEAMS.map((t) => (
                    <option key={t} value={t} className="text-black">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Selector */}
              <div className="flex items-center gap-2.5 lg:px-4">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-muted)',
                  }}
                >
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'ALL' | RequestStatus)
                  }
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                  style={{ color: 'var(--header-text)' }}
                >
                  <option value="ALL" className="text-black">
                    All statuses ({state.requests.length})
                  </option>
                  {REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s} className="text-black">
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {/* Timing Selector */}
              <div className="flex items-center gap-2.5 lg:px-4">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-muted)',
                  }}
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                </span>
                <select
                  aria-label="Filter by timing mode"
                  value={timingFilter}
                  onChange={(e) =>
                    setTimingFilter(e.target.value as typeof timingFilter)
                  }
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none cursor-pointer"
                  style={{ color: 'var(--header-text)' }}
                >
                  <option value="ALL" className="text-black">
                    All timing modes
                  </option>
                  <option value="committed" className="text-black">
                    Committed date
                  </option>
                  <option value="provisional" className="text-black">
                    Provisional estimate
                  </option>
                  <option value="not_estimated" className="text-black">
                    Not estimated
                  </option>
                </select>
              </div>

              {/* AI Alignment Score Range Slider (Echoing reference's sleek right-aligned range slider) */}
              <div className="flex flex-col justify-center gap-1 sm:col-span-2 lg:col-span-1 lg:pl-4">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: 'var(--header-muted)' }}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    AI alignment
                  </span>
                  <span className="font-mono-tabular font-semibold">
                    {minAiScore} – 100
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Minimum AI alignment score"
                  min={0}
                  max={90}
                  step={5}
                  value={minAiScore}
                  onChange={(e) => setMinAiScore(Number(e.target.value))}
                  className="vitara-range w-full"
                />
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
              <div className="min-w-0 max-w-2xl">
                <div
                  className="text-[10px] font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--header-accent)' }}
                >
                  Vitara Workspace Objective
                </div>
                <h1 className="mt-0.5 font-serif-editorial text-2xl font-medium tracking-tight">
                  {objectives[activeTab].title}
                </h1>
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: 'var(--header-muted)' }}
                >
                  {objectives[activeTab].subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {objectives[activeTab].kpis.map((k) => (
                  <div
                    key={k.label}
                    className="rounded-2xl border px-3.5 py-2"
                    style={{
                      backgroundColor: 'var(--header-surface)',
                      borderColor: 'var(--header-border)',
                    }}
                  >
                    <div
                      className="text-[10px] uppercase tracking-wider"
                      style={{ color: 'var(--header-muted)' }}
                    >
                      {k.label}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-sm font-semibold">
                      {k.value}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setSubmitOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--header-accent)',
                    color: '#072014',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Submit request
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
        {!state.isLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs badge-warning">
            <span>
              <strong>Interactive Sandbox Mode:</strong> Exploring local Vitara
              sample data as <strong>{state.persona.displayName}</strong> (
              {ROLE_LABELS[state.persona.role]}). Changes stay in browser
              memory.
            </span>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="font-semibold underline hover:opacity-80 cursor-pointer"
            >
              Sign in for live Firebase sync →
            </button>
          </div>
        )}

        {state.errorBanner && (
          <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs badge-danger">
            <span>{state.errorBanner}</span>
            <button
              type="button"
              onClick={state.clearError}
              aria-label="Dismiss error"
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
            canExportData={state.canExportData}
            openCount={openCount}
            needsUpdateCount={needsUpdateCount}
            avgAlignment={avgAlignment}
            sandboxHistory={state.sandboxHistory}
            selectedRequestId={selectedRequestId}
            onSelectRequest={setSelectedRequestId}
            search={search}
            teamFilter={teamFilter}
            timingFilter={timingFilter}
            statusFilter={statusFilter}
            minAiScore={minAiScore}
            onStatusFilterChange={setStatusFilter}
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
            onMarkRead={state.markNotificationsRead}
            onJumpToRequest={jumpToRequest}
            onError={state.reportError}
          />
        )}

        {activeTab === 'admin' && state.isAdmin && (
          <AdminUsersTab
            users={state.users}
            isSuperAdmin={state.isSuperAdmin}
            isLive={state.isLive}
            onAssignRole={state.setUserRole}
            onSeedData={state.seedData}
          />
        )}
      </main>

      {/* Modals */}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />

      <SubmitRequestModal
        open={submitOpen}
        onClose={() => {
          setSubmitOpen(false);
          setSubmitPrefill(null);
        }}
        vision={state.vision}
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
        onClose={() => setTutorialOpen(false)}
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
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xl ${
            state.toast.tone === 'error' ? 'badge-danger' : 'badge-success'
          }`}
        >
          {state.toast.message}
        </div>
      )}
    </div>
  );
}
