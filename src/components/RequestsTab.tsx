'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import {
  REQUEST_STATUSES,
  ROLE_LABELS,
  TEAMS,
  type HistoryEntry,
  type RequestRecord,
  type RequestStatus,
  type TeamName,
  type UnitImpactStatus,
} from '@/domain/types';
import type { ActivePersona } from '@/hooks/usePortalState';
import { subscribeToHistory } from '@/lib/api';
import { GlossaryFooter } from './GlossaryFooter';

interface RequestsTabProps {
  requests: RequestRecord[];
  persona: ActivePersona;
  isAdmin: boolean;
  isLive: boolean;
  sandboxHistory: Record<string, HistoryEntry[]>;
  expandedId: string | null;
  onToggleExpand: (id: string | null) => void;
  onEdit: (req: RequestRecord) => void;
  onDecline: (req: RequestRecord) => void;
  onWithdraw: (req: RequestRecord) => void;
  onToggleWatch: (requestId: string) => Promise<void>;
  onRespondUnit: (input: {
    requestId: string;
    unit: TeamName;
    decision: Exclude<UnitImpactStatus, 'pending'>;
    note: string | null;
  }) => Promise<void>;
  onRescore: (requestId: string) => Promise<void>;
}

const STATUS_DOT: Record<RequestStatus, string> = {
  Submitted: 'bg-zinc-400',
  'Under review': 'bg-amber-400',
  Backlog: 'bg-slate-400',
  Planned: 'bg-violet-400',
  'In progress': 'bg-sky-400',
  Done: 'bg-emerald-400',
  Declined: 'bg-red-400',
  Withdrawn: 'bg-stone-400',
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function scoreColorClass(score: number): string {
  if (score >= 75) return 'border-emerald-500/40 bg-emerald-500/12 text-emerald-400';
  if (score >= 52) return 'border-sky-500/40 bg-sky-500/12 text-sky-400';
  if (score >= 30) return 'border-amber-500/40 bg-amber-500/12 text-amber-400';
  return 'border-red-500/40 bg-red-500/12 text-red-400';
}

export function RequestsTab({
  requests,
  persona,
  isAdmin,
  isLive,
  sandboxHistory,
  expandedId,
  onToggleExpand,
  onEdit,
  onDecline,
  onWithdraw,
  onToggleWatch,
  onRespondUnit,
  onRescore,
}: RequestsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | RequestStatus>('ALL');
  const [teamFilter, setTeamFilter] = useState<'ALL' | string>('ALL');
  const [timingFilter, setTimingFilter] = useState<
    'ALL' | 'committed' | 'provisional' | 'not_estimated'
  >('ALL');
  const [opFilter, setOpFilter] = useState<
    'none' | 'needs_update' | 'compliance' | 'watching' | 'unit_check' | 'mine'
  >('none');
  const [search, setSearch] = useState('');
  const [liveHistory, setLiveHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [unitNoteDraft, setUnitNoteDraft] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!expandedId || !isLive) {
      setLiveHistory([]);
      return;
    }
    setHistoryLoading(true);
    const unsub = subscribeToHistory(
      expandedId,
      (entries) => {
        setLiveHistory(entries);
        setHistoryLoading(false);
      },
      () => setHistoryLoading(false)
    );
    return () => unsub();
  }, [expandedId, isLive]);

  const counts = useMemo(() => {
    const byStatus: Record<string, number> = {};
    for (const s of REQUEST_STATUSES) byStatus[s] = 0;
    let needsUpdate = 0;
    let compliance = 0;
    let watching = 0;
    let unitCheck = 0;
    let mine = 0;

    for (const r of requests) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (computeNeedsUpdate(r).needed) needsUpdate += 1;
      if (r.complianceCheck) compliance += 1;
      if (r.watchers.includes(persona.uid)) watching += 1;
      if (r.requesterUid === persona.uid) mine += 1;
      const needsMyUnit =
        persona.role === 'unit_lead' && persona.unit
          ? r.impactedUnits.some(
              (u) => u.unit === persona.unit && u.status === 'pending'
            )
          : r.impactedUnits.some((u) => u.status === 'pending');
      if (needsMyUnit && isOpenStatus(r.status)) unitCheck += 1;
    }
    return {
      byStatus,
      needsUpdate,
      compliance,
      watching,
      unitCheck,
      mine,
    };
  }, [requests, persona]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (teamFilter !== 'ALL' && r.team !== teamFilter) return false;
      if (timingFilter !== 'ALL' && r.timingType !== timingFilter) return false;
      if (opFilter === 'needs_update' && !computeNeedsUpdate(r).needed)
        return false;
      if (opFilter === 'compliance' && !r.complianceCheck) return false;
      if (opFilter === 'watching' && !r.watchers.includes(persona.uid))
        return false;
      if (opFilter === 'mine' && r.requesterUid !== persona.uid) return false;
      if (opFilter === 'unit_check') {
        const pending =
          persona.role === 'unit_lead' && persona.unit
            ? r.impactedUnits.some(
                (u) => u.unit === persona.unit && u.status === 'pending'
              )
            : r.impactedUnits.some((u) => u.status === 'pending');
        if (!pending || !isOpenStatus(r.status)) return false;
      }
      if (q) {
        const hay =
          `${r.displayId} ${r.title} ${r.requesterName} ${r.team} ${r.problem}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    requests,
    statusFilter,
    teamFilter,
    timingFilter,
    opFilter,
    search,
    persona,
  ]);

  const exportCsv = () => {
    const headers = [
      'ID',
      'Title',
      'Team',
      'Requester',
      'Status',
      'Timing',
      'Next Review',
      'AI Score',
      'Latest Update',
    ];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = filtered.map((r) =>
      [
        r.displayId,
        r.title,
        r.team,
        r.requesterName,
        r.status,
        r.timingType === 'not_estimated'
          ? 'Not estimated'
          : `${r.timingType}: ${r.timingLabel ?? ''}`,
        r.nextReview ?? '',
        String(r.aiAssessment?.alignmentScore ?? ''),
        r.latestUpdate,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vitara-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Status Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('ALL');
            setOpFilter('none');
          }}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            statusFilter === 'ALL' && opFilter === 'none'
              ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
          }`}
        >
          All ({requests.length})
        </button>

        {REQUEST_STATUSES.map((s) => {
          const active = statusFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === s ? 'ALL' : s))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />
              {s} ({counts.byStatus[s] ?? 0})
            </button>
          );
        })}
      </div>

      {/* Team Pills + Operational Quick Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Teams:
        </span>
        <button
          type="button"
          onClick={() => setTeamFilter('ALL')}
          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
            teamFilter === 'ALL'
              ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          All teams
        </button>
        {TEAMS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTeamFilter((prev) => (prev === t ? 'ALL' : t))}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              teamFilter === t
                ? 'bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Operational Filters + Search + Timing + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              key: 'needs_update',
              label: `Needs an update (${counts.needsUpdate})`,
              tone: 'amber',
            },
            {
              key: 'unit_check',
              label: `Unit Lead check (${counts.unitCheck})`,
              tone: 'sky',
            },
            {
              key: 'compliance',
              label: `Compliance (${counts.compliance})`,
              tone: 'red',
            },
            {
              key: 'watching',
              label: `Watching (${counts.watching})`,
              tone: 'emerald',
            },
            {
              key: 'mine',
              label: `My requests (${counts.mine})`,
              tone: 'neutral',
            },
          ].map((pill) => {
            const active = opFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() =>
                  setOpFilter((prev) =>
                    prev === pill.key
                      ? 'none'
                      : (pill.key as typeof opFilter)
                  )
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, requester..."
              className="w-60 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <select
            value={timingFilter}
            onChange={(e) =>
              setTimingFilter(e.target.value as typeof timingFilter)
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] outline-none"
          >
            <option value="ALL">All timing</option>
            <option value="committed">Committed date</option>
            <option value="provisional">Provisional estimate</option>
            <option value="not_estimated">Not estimated</option>
          </select>

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Main Editorial Request Table */}
      <div className="overflow-hidden rounded-2xl surface-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <th className="w-24 px-4 py-3">ID</th>
                <th className="min-w-[260px] px-4 py-3">Request</th>
                <th className="w-44 px-4 py-3">Status &amp; Signals</th>
                <th className="w-56 px-4 py-3">When to expect it</th>
                <th className="min-w-[260px] px-4 py-3">AI &amp; Latest update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-12 text-center text-xs text-[var(--text-muted)]"
                  >
                    No requests match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((req) => {
                  const isExpanded = expandedId === req.id;
                  const staleness = computeNeedsUpdate(req);
                  const isWatching = req.watchers.includes(persona.uid);
                  const canWithdraw =
                    req.requesterUid === persona.uid && isOpenStatus(req.status);
                  const historyList = isLive
                    ? liveHistory
                    : sandboxHistory[req.id] ?? [];

                  return (
                    <Fragment key={req.id}>
                      <tr
                        onClick={() =>
                          onToggleExpand(isExpanded ? null : req.id)
                        }
                        className={`cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-elevated)]/60'
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top font-mono-tabular text-xs font-medium text-[var(--text-secondary)]">
                          {req.displayId}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="font-medium text-[var(--text-primary)] leading-snug">
                            {req.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                            <span>{req.requesterName}</span>
                            <span>·</span>
                            <span>{formatDate(req.createdAt)}</span>
                            <span>·</span>
                            <span className="font-medium text-[var(--text-secondary)]">
                              {req.team}
                            </span>
                            {req.visibility === 'restricted' && (
                              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px]">
                                Restricted
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-col items-start gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                              <span
                                className={`h-2 w-2 rounded-full ${STATUS_DOT[req.status]}`}
                              />
                              {req.status}
                            </span>

                            {staleness.needed && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-400">
                                Update needed
                              </span>
                            )}

                            {req.complianceCheck && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/12 px-2.5 py-0.5 text-[11px] font-medium text-red-400">
                                Compliance check
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {req.timingType === 'committed' ? (
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              Committed: {req.timingLabel}
                            </span>
                          ) : req.timingType === 'provisional' ? (
                            <span className="inline-block rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]">
                              Estimate: {req.timingLabel}
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
                                Not estimated
                              </span>
                              {req.nextReview && (
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  Next review: {req.nextReview}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-start justify-between gap-2">
                            <p className="line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                              {req.latestUpdate}
                            </p>
                            {req.aiAssessment && (
                              <span
                                title={`AI Alignment: ${req.aiAssessment.alignmentScore}/100 (${req.aiAssessment.alignmentTier})`}
                                className={`shrink-0 rounded-lg border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold ${scoreColorClass(
                                  req.aiAssessment.alignmentScore
                                )}`}
                              >
                                AI {req.aiAssessment.alignmentScore}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                            <span>{formatDate(req.latestUpdateAt)}</span>
                            {isWatching && (
                              <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                                <Bell className="h-3 w-3" /> Watching
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[var(--bg-elevated)]/90">
                          <td colSpan={5} className="px-6 py-6">
                            <div className="space-y-5">
                              {/* Problem + Watch */}
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="max-w-3xl flex-1">
                                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    The Problem
                                  </div>
                                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
                                    {req.problem}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyAction === `watch-${req.id}`}
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      setBusyAction(`watch-${req.id}`);
                                      try {
                                        await onToggleWatch(req.id);
                                      } finally {
                                        setBusyAction(null);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                      isWatching
                                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                                    }`}
                                  >
                                    {isWatching ? (
                                      <>
                                        <BellOff className="h-3.5 w-3.5" />
                                        Watching ({req.watchers.length})
                                      </>
                                    ) : (
                                      <>
                                        <Bell className="h-3.5 w-3.5" />
                                        Watch updates ({req.watchers.length})
                                      </>
                                    )}
                                  </button>

                                  {isAdmin && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onEdit(req);
                                        }}
                                        className="rounded-xl bg-[var(--pill-active-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                                      >
                                        Update request
                                      </button>
                                      {isOpenStatus(req.status) && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onDecline(req);
                                          }}
                                          className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 cursor-pointer"
                                        >
                                          Decline
                                        </button>
                                      )}
                                    </>
                                  )}

                                  {canWithdraw && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onWithdraw(req);
                                      }}
                                      className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                                    >
                                      Withdraw request
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* 4-Column Metadata */}
                              <div className="grid gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    Requested By
                                  </div>
                                  <div className="mt-1 text-[var(--text-primary)]">
                                    {req.requesterName}, {formatDate(req.createdAt)} · {req.team}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    Priority
                                  </div>
                                  <div className="mt-1 text-[var(--text-primary)]">
                                    {req.priority}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    Roadmap Link
                                  </div>
                                  <div className="mt-1 text-[var(--text-primary)]">
                                    {req.roadmapLink || 'Not yet linked'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                    Where It Came From
                                  </div>
                                  <div className="mt-1 text-[var(--text-primary)]">
                                    {req.source}
                                  </div>
                                </div>
                              </div>

                              {/* Compliance & Staleness Banners */}
                              {req.complianceCheck && req.complianceNote && (
                                <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs">
                                  <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-red-400">
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                    Compliance Check
                                  </div>
                                  <p className="mt-1 text-[var(--text-primary)]">
                                    {req.complianceNote}
                                  </p>
                                </div>
                              )}

                              {staleness.needed && staleness.reason && (
                                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs">
                                  <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-amber-400">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    Needs an Update
                                  </div>
                                  <p className="mt-1 text-[var(--text-primary)]">
                                    {staleness.reason}
                                  </p>
                                </div>
                              )}

                              {/* AI Auto-Score + Unit Lead Impact Grid */}
                              <div className="grid gap-4 lg:grid-cols-2">
                                {req.aiAssessment && (
                                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[var(--accent)]">
                                        <Sparkles className="h-3.5 w-3.5" />
                                        AI Alignment &amp; Scoring ({req.aiAssessment.engine})
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`rounded-lg border px-2 py-0.5 font-mono-tabular font-semibold ${scoreColorClass(
                                            req.aiAssessment.alignmentScore
                                          )}`}
                                        >
                                          {req.aiAssessment.alignmentScore}/100 ·{' '}
                                          {req.aiAssessment.alignmentTier}
                                        </span>
                                        {isAdmin && (
                                          <button
                                            type="button"
                                            disabled={busyAction === `ai-${req.id}`}
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              setBusyAction(`ai-${req.id}`);
                                              try {
                                                await onRescore(req.id);
                                              } finally {
                                                setBusyAction(null);
                                              }
                                            }}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                                          >
                                            <RefreshCw className="h-3 w-3" />
                                            Re-score
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    <p className="mt-2 leading-relaxed text-[var(--text-secondary)]">
                                      {req.aiAssessment.rationale}
                                    </p>

                                    <div className="mt-3 space-y-1.5">
                                      {req.aiAssessment.frameworkBreakdown.map(
                                        (fb) => (
                                          <div key={fb.criterion}>
                                            <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                                              <span>
                                                {fb.criterion} ({fb.weight}%)
                                              </span>
                                              <span className="font-mono-tabular text-[var(--text-primary)]">
                                                {fb.score}
                                              </span>
                                            </div>
                                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                                              <div
                                                className="h-full rounded-full bg-[var(--accent)]"
                                                style={{
                                                  width: `${Math.min(100, fb.score)}%`,
                                                }}
                                              />
                                            </div>
                                          </div>
                                        )
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* Unit Lead Impact Checks */}
                                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs">
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                      Unit Lead Impact Confirmations
                                    </span>
                                    <span className="text-[11px] text-[var(--text-muted)]">
                                      {req.impactedUnits.length} unit(s)
                                    </span>
                                  </div>

                                  {req.impactedUnits.length === 0 ? (
                                    <p className="mt-2 text-[var(--text-muted)]">
                                      No cross-unit checks assigned.
                                    </p>
                                  ) : (
                                    <div className="mt-3 space-y-2.5">
                                      {req.impactedUnits.map((ui) => {
                                        const canRespond =
                                          isAdmin ||
                                          (persona.role === 'unit_lead' &&
                                            persona.unit === ui.unit);
                                        const draftKey = `${req.id}-${ui.unit}`;
                                        return (
                                          <div
                                            key={ui.unit}
                                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="font-medium text-[var(--text-primary)]">
                                                {ui.unit} Unit
                                              </span>
                                              <span
                                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                                  ui.status === 'confirmed'
                                                    ? 'bg-emerald-500/15 text-emerald-400'
                                                    : ui.status === 'flagged'
                                                      ? 'bg-red-500/15 text-red-400'
                                                      : 'bg-amber-500/15 text-amber-400'
                                                }`}
                                              >
                                                {ui.status === 'pending'
                                                  ? 'Pending check'
                                                  : ui.status}
                                              </span>
                                            </div>

                                            {ui.note && (
                                              <p className="mt-1 text-[var(--text-secondary)]">
                                                {ui.note}{' '}
                                                {ui.leadName && (
                                                  <span className="text-[var(--text-muted)]">
                                                    — {ui.leadName}
                                                  </span>
                                                )}
                                              </p>
                                            )}

                                            {canRespond && (
                                              <div
                                                className="mt-2 flex flex-wrap items-center gap-1.5"
                                                onClick={(e) =>
                                                  e.stopPropagation()
                                                }
                                              >
                                                <input
                                                  type="text"
                                                  value={
                                                    unitNoteDraft[draftKey] ??
                                                    ''
                                                  }
                                                  onChange={(e) =>
                                                    setUnitNoteDraft((d) => ({
                                                      ...d,
                                                      [draftKey]:
                                                        e.target.value,
                                                    }))
                                                  }
                                                  placeholder="Optional note (required to flag)..."
                                                  className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
                                                />
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    onRespondUnit({
                                                      requestId: req.id,
                                                      unit: ui.unit,
                                                      decision: 'confirmed',
                                                      note:
                                                        unitNoteDraft[
                                                          draftKey
                                                        ]?.trim() || null,
                                                    })
                                                  }
                                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/30 cursor-pointer"
                                                >
                                                  <CheckCircle2 className="h-3 w-3" />
                                                  Confirm
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    onRespondUnit({
                                                      requestId: req.id,
                                                      unit: ui.unit,
                                                      decision: 'flagged',
                                                      note:
                                                        unitNoteDraft[
                                                          draftKey
                                                        ]?.trim() ||
                                                        'Unit Lead flagged operational concern.',
                                                    })
                                                  }
                                                  className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/25 cursor-pointer"
                                                >
                                                  <Flag className="h-3 w-3" />
                                                  Flag
                                                </button>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Change History */}
                              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs">
                                <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                  <History className="h-3.5 w-3.5" />
                                  Change History
                                </div>

                                {historyLoading ? (
                                  <div className="mt-3 flex items-center gap-2 text-[var(--text-muted)]">
                                    <Clock className="h-3.5 w-3.5 animate-spin" />
                                    Loading audit timeline...
                                  </div>
                                ) : historyList.length === 0 ? (
                                  <p className="mt-2 text-[var(--text-muted)]">
                                    Initial submission recorded on{' '}
                                    {formatDate(req.createdAt)}.
                                  </p>
                                ) : (
                                  <div className="mt-3 space-y-3 border-l border-[var(--border-strong)] pl-4">
                                    {historyList.map((entry) => (
                                      <div key={entry.id} className="relative">
                                        <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-[var(--accent)]" />
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                          <span className="font-medium text-[var(--text-primary)]">
                                            {entry.actorName}
                                          </span>
                                          <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px]">
                                            {ROLE_LABELS[entry.actorRole] ??
                                              entry.actorRole}
                                          </span>
                                          <span>·</span>
                                          <span>
                                            {formatDate(entry.createdAt)}
                                          </span>
                                        </div>
                                        <p className="mt-1 text-[var(--text-secondary)]">
                                          {entry.reason}
                                        </p>
                                        {entry.changes.length > 0 && (
                                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                                            {entry.changes.map((ch, idx) => (
                                              <span
                                                key={idx}
                                                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-tabular text-[10px] text-[var(--text-secondary)]"
                                              >
                                                {ch.field}: {ch.from} → {ch.to}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <GlossaryFooter />
    </div>
  );
}
