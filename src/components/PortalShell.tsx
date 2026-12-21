'use client';

import { useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  FileSpreadsheet,
  Inbox,
  LogIn,
  LogOut,
  Palette,
  Plus,
  Shield,
  Users,
} from 'lucide-react';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import { ROLE_LABELS, type UserRole } from '@/domain/types';
import { usePortalState, type PortalTab } from '@/hooks/usePortalState';
import { AdminUsersTab } from './AdminUsersTab';
import { AuthModal } from './AuthModal';
import { DeclineModal } from './DeclineModal';
import { IntakeTab } from './IntakeTab';
import { NotificationsTab } from './NotificationsTab';
import { ProductHubTab } from './ProductHubTab';
import { RequestsTab } from './RequestsTab';
import { SubmitRequestModal } from './SubmitRequestModal';
import { useTheme, type PortalTheme } from './ThemeProvider';
import { UpdateRequestModal } from './UpdateRequestModal';
import { VisionTab } from './VisionTab';
import { WithdrawModal } from './WithdrawModal';
import type { RequestRecord } from '@/domain/types';

export function PortalShell() {
  const state = usePortalState();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<PortalTab>('requests');
  const [expandedId, setExpandedId] = useState<string | null>('seed-l13');
  const [authOpen, setAuthOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<RequestRecord | null>(null);
  const [declineTarget, setDeclineTarget] = useState<RequestRecord | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<RequestRecord | null>(
    null
  );

  const unreadNotifs = state.notifications.filter((n) => !n.read).length;
  const openCount = state.requests.filter((r) => isOpenStatus(r.status)).length;
  const needsUpdateCount = state.requests.filter(
    (r) => computeNeedsUpdate(r).needed
  ).length;
  const avgAlignment = state.requests.length
    ? Math.round(
        state.requests.reduce(
          (acc, r) => acc + (r.aiAssessment?.alignmentScore ?? 0),
          0
        ) / state.requests.length
      )
    : 0;
  const watchingCount = state.requests.filter((r) =>
    r.watchers.includes(state.persona.uid)
  ).length;

  const tabs: Array<{
    key: PortalTab;
    label: string;
    icon: typeof Inbox;
    badge?: number;
  }> = [
    { key: 'requests', label: 'Requests', icon: Inbox, badge: state.requests.length },
    { key: 'vision', label: 'Vision & Priorities', icon: Compass },
    { key: 'product', label: 'Product Hub', icon: BookOpen },
    { key: 'intake', label: 'Intake & Forms', icon: FileSpreadsheet },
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
    PortalTab,
    { title: string; subtitle: string; kpis: Array<{ label: string; value: string | number }> }
  > = {
    requests: {
      title: 'Request tracker',
      subtitle:
        'Every request, where it stands, AI vision alignment, unit lead confirmations, and honest timing updates without asking the product team.',
      kpis: [
        { label: 'Open requests', value: openCount },
        { label: 'Needs update', value: needsUpdateCount },
        { label: 'Avg AI alignment', value: `${avgAlignment}/100` },
        { label: 'Watching', value: watchingCount },
      ],
    },
    vision: {
      title: 'Company Vision & Top Priorities',
      subtitle:
        'Published company north star and ranked quarterly priorities powering VitaraRequestPortal’s AI auto-scoring engine.',
      kpis: [
        { label: 'Active cycle', value: state.vision.quarterLabel },
        { label: 'Top priorities', value: state.vision.topPriorities.length },
        { label: 'Updated by', value: state.vision.updatedBy || 'Product' },
      ],
    },
    product: {
      title: 'Product Hub: PRDs, Roadmap & Decision Framework',
      subtitle:
        'Central PRD bucket, ingested quarterly roadmap items, and the weighted sprint decision matrix.',
      kpis: [
        { label: 'PRDs in bucket', value: state.prds.length },
        { label: 'Roadmap items', value: state.roadmap.length },
        {
          label: 'Sprint capacity',
          value: `${state.framework.sprintCapacityPoints} pts`,
        },
      ],
    },
    intake: {
      title: 'Request Intake & Google Forms Bridge',
      subtitle:
        'Submit directly in the portal or route Google Forms via authenticated webhook with instant AI scoring and Unit Lead alerts.',
      kpis: [
        { label: 'Intake logs', value: state.intakeLogs.length },
        {
          label: 'Webhook secret',
          value: state.intakeSettings.hasSecret ? 'Configured' : 'Not set',
        },
      ],
    },
    notifications: {
      title: 'Unit Lead Checks & Watched Status Evolution',
      subtitle:
        'Alerts when cross-unit impact requires Unit Lead confirmation or when a watched request changes status or timing.',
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

  const currentObj = objectives[activeTab];

  const jumpToRequest = (requestId: string) => {
    setActiveTab('requests');
    setExpandedId(requestId);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-page)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-serif-editorial text-lg font-bold">
              V
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif-editorial text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                  VitaraRequestPortal
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    state.isLive
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {state.isLive ? 'Live · Firebase' : 'Sandbox Preview'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Theme Switcher */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-[11px]">
              <Palette className="ml-1.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              {(
                [
                  { id: 'dark', label: 'Obsidian' },
                  { id: 'light', label: 'Paper' },
                  { id: 'forest', label: 'Forest' },
                ] as Array<{ id: PortalTheme; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`rounded-lg px-2 py-1 font-medium transition-colors cursor-pointer ${
                    theme === t.id
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Sandbox Persona Switcher (local-only, never touches Firestore) */}
            {!state.isLive && (
              <select
                aria-label="Sandbox Persona"
                value={state.sandboxRole}
                onChange={(e) =>
                  state.setSandboxRole(e.target.value as UserRole)
                }
                className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-300 outline-none"
              >
                <option value="employee">Sandbox: Employee (Ops)</option>
                <option value="unit_lead">Sandbox: Unit Lead (Finance)</option>
                <option value="admin">Sandbox: Product Admin</option>
                <option value="super_admin">
                  Sandbox: Super Admin (Mohammed Yussif)
                </option>
              </select>
            )}

            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-contrast)]">
                  {unreadNotifs}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSubmitOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--pill-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Submit request
            </button>

            {state.isLive ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-medium text-[var(--text-primary)]">
                  {state.persona.displayName}
                </span>
                <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
                  {ROLE_LABELS[state.persona.role]}
                </span>
                <button
                  type="button"
                  onClick={state.signOutUser}
                  className="ml-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Tab Menu */}
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 sm:px-6">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--text-secondary)]">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {!state.isLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <span>
              <strong>Interactive Sandbox Mode:</strong> Exploring local Vitara sample data as{' '}
              <strong>{state.persona.displayName}</strong> ({ROLE_LABELS[state.persona.role]}). Changes stay in browser memory.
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
          <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
            {state.errorBanner}
          </div>
        )}

        {/* Objective Banner ("Tab Menu -> Objective" UI) */}
        <section className="rounded-2xl surface-card p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                Objective
              </div>
              <h1 className="mt-1 font-serif-editorial text-3xl font-medium tracking-tight text-[var(--text-primary)]">
                {currentObj.title}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {currentObj.subtitle}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {currentObj.kpis.map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2"
                >
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {k.label}
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-[var(--text-primary)]">
                    {k.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Active Tab View */}
        {activeTab === 'requests' && (
          <RequestsTab
            requests={state.requests}
            persona={state.persona}
            isAdmin={state.isAdmin}
            isLive={state.isLive}
            sandboxHistory={state.sandboxHistory}
            expandedId={expandedId}
            onToggleExpand={setExpandedId}
            onEdit={setEditTarget}
            onDecline={setDeclineTarget}
            onWithdraw={setWithdrawTarget}
            onToggleWatch={state.toggleWatch}
            onRespondUnit={state.respondUnitImpact}
            onRescore={state.rescoreRequest}
          />
        )}

        {activeTab === 'vision' && (
          <VisionTab
            vision={state.vision}
            requests={state.requests}
            isAdmin={state.isAdmin}
            onSaveVision={state.updateVision}
          />
        )}

        {activeTab === 'product' && (
          <ProductHubTab
            prds={state.prds}
            roadmap={state.roadmap}
            framework={state.framework}
            requests={state.requests}
            isAdmin={state.isAdmin}
            onUpsertPrd={state.upsertPrd}
            onIngestRoadmap={state.ingestRoadmap}
            onUpdateFramework={state.updateFramework}
            onJumpToRequest={jumpToRequest}
          />
        )}

        {activeTab === 'intake' && (
          <IntakeTab
            intakeSettings={state.intakeSettings}
            intakeLogs={state.intakeLogs}
            isSuperAdmin={state.isSuperAdmin}
            onOpenSubmitModal={() => setSubmitOpen(true)}
            onSimulateGoogleForm={state.createRequest}
            onConfigureIntake={state.configureIntake}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsTab
            notifications={state.notifications}
            onMarkRead={state.markNotificationsRead}
            onJumpToRequest={jumpToRequest}
          />
        )}

        {activeTab === 'admin' && (
          <AdminUsersTab
            users={state.users}
            isAdmin={state.isAdmin}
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
        onClose={() => setSubmitOpen(false)}
        vision={state.vision}
        roadmap={state.roadmap}
        framework={state.framework}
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

      {state.toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)] shadow-2xl">
          {state.toast}
        </div>
      )}
    </div>
  );
}
