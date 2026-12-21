'use client';

import { useEffect, useRef, useState } from 'react';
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
  HelpCircle,
  Inbox,
  Layers,
  LogIn,
  LogOut,
  Plus,
  Search,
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
import { ProductionAuthGate } from './ProductionAuthGate';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [requestedSignal, setRequestedSignal] = useState<{
    signal: 'needs_update' | 'unit_check';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    setOnboarding(loadOnboardingState());
    setOnboardingHydrated(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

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

  if (!state.isStaging && !state.authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg-page)] text-[var(--text-muted)]">
        <img
          src="/brand/vitara-app-icon.png"
          alt="Vitara"
          className="h-9 w-9 animate-pulse rounded-xl"
        />
        <p className="text-xs font-medium">Loading Vitara Request Portal...</p>
      </div>
    );
  }

  if (!state.isStaging && !state.isLive) {
    return <ProductionAuthGate errorBanner={state.errorBanner} />;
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
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            {/* Brand */}
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className="flex shrink-0 items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src="/brand/vitara-app-icon.png"
                alt="Vitara"
                className="h-7 w-7 rounded-lg"
              />
              <div className="flex items-center gap-2">
                <img
                  src="/brand/vitara-wordmark-light.png"
                  alt="VITARA"
                  className="h-3.5 w-auto object-contain"
                />
                {state.isStaging && (
                  <span className="rounded-full bg-amber-300/20 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-200">
                    STAGING
                  </span>
                )}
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

            {/* Right Controls: Notification Bell + Single Minimal Account/Preferences Menu */}
            <div className="flex shrink-0 items-center gap-2">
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

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--header-surface)',
                    borderColor: 'var(--header-border)',
                    color: 'var(--header-text)',
                  }}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      state.isLive ? 'bg-emerald-400' : 'bg-amber-300'
                    }`}
                  />
                  <span className="max-w-[115px] truncate">
                    {state.isLive
                      ? state.persona.displayName
                      : ROLE_LABELS[state.persona.role]}
                  </span>
                  <span
                    className="hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:inline"
                    style={{
                      backgroundColor: 'rgba(82, 229, 143, 0.16)',
                      color: 'var(--header-accent)',
                    }}
                  >
                    {ROLE_LABELS[state.persona.role]}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-75" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-72 space-y-3 rounded-2xl surface-card p-3.5 text-xs text-[var(--text-primary)] shadow-lg"
                  >
                    <div className="border-b border-[var(--border-subtle)] pb-2.5">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {state.persona.displayName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {ROLE_LABELS[state.persona.role]}
                        {state.persona.unit ? ` · ${state.persona.unit}` : ''}
                        {state.isStaging
                          ? state.isLive
                            ? ' · Live Staging'
                            : ' · Staging Sandbox'
                          : ' · Live Production'}
                      </p>
                    </div>

                    {/* Theme Picker */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Theme
                      </p>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-elevated)] p-1">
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
                              className={`rounded-lg py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Staging Role Preview Switcher */}
                    {state.isStaging && !state.isLive && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="staging-persona-select"
                          className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                        >
                          Preview Role (Sandbox)
                        </label>
                        <select
                          id="staging-persona-select"
                          value={state.sandboxRole}
                          onChange={(e) =>
                            state.setSandboxRole(e.target.value as UserRole)
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
                        >
                          <option value="employee">Employee (Ops)</option>
                          <option value="unit_lead">Unit Lead (Finance)</option>
                          <option value="admin">Product Admin</option>
                          <option value="super_admin">Super Admin</option>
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
                        Interactive portal tour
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
                          ? 'Show Getting Started checklist'
                          : 'Hide Getting Started checklist'}
                      </button>

                      <a
                        href={
                          state.isStaging
                            ? 'https://vitararequestportal.web.app'
                            : 'https://vitararequestportal-staging.web.app'
                        }
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <span>
                          {state.isStaging
                            ? 'Switch to Production'
                            : 'Open Staging Sandbox'}
                        </span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {/* Sign in / Sign out */}
                    <div className="border-t border-[var(--border-subtle)] pt-2">
                      {state.isLive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            void state.signOutUser();
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-rose-600 hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign out
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setAuthOpen(true);
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-3 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          Sign in for Live Staging
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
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
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-0 lg:divide-x lg:divide-[#234f3b]">
                {/* Search */}
                <div className="flex min-w-0 flex-1 items-center gap-2 lg:pr-4">
                  <Search
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
                  <input
                    type="text"
                    aria-label="Search requests"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ID, title, or requester..."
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

                {/* Team Selector */}
                <div className="flex items-center gap-2 lg:w-52 lg:px-4">
                  <Users
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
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
                <div className="flex items-center gap-2 lg:w-52 lg:px-4">
                  <Layers
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--header-muted)' }}
                  />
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

                {/* More Filters Toggle (Timing & AI Score) */}
                <div className="flex items-center justify-end lg:pl-4">
                  <button
                    type="button"
                    onClick={() => setMoreFiltersOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors hover:opacity-90 cursor-pointer"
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
                    <span>Filters</span>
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

                  <div className="flex items-center gap-3">
                    <span
                      className="shrink-0 text-[11px] font-medium"
                      style={{ color: 'var(--header-muted)' }}
                    >
                      Min AI Alignment:
                    </span>
                    <input
                      type="range"
                      aria-label="Minimum AI alignment score"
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
                  New request
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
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
