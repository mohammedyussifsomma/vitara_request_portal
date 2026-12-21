'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bug,
  ExternalLink,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Search,
  ServerCrash,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { formatBytes } from '@/domain/issuesAnalysis';
import {
  ISSUES_ENVIRONMENTS,
  REPORT_ISSUE_STATUSES,
  type AiSettings,
  type IssuesAiSynthesis,
  type IssuesAnalysisReport,
  type IssuesEnvironment,
  type IssueStorageAttachment,
  type ReportIssueStatus,
  type TeamName,
} from '@/domain/types';
import { isValidHttpsUrl } from '@/domain/validation';
import { analyzeIssuesWithFirebaseAi } from '@/lib/firebaseAi';
import { ModalFrame } from './ModalFrame';

interface FieldIssuesTabProps {
  aiSettings: AiSettings;
  isLive: boolean;
  canPromote: boolean;
  onAnalyze: (input: {
    env: IssuesEnvironment;
    days: number;
    limit?: number;
    includeStorageAudit?: boolean;
  }) => Promise<IssuesAnalysisReport>;
  onPromoteToRequest: (draft: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
  }) => void;
  onError: (err: unknown) => void;
}

type IssuesSubTab = 'overview' | 'reports' | 'network' | 'storage';

function severityBadge(sev: 'Critical' | 'High' | 'Medium' | 'Low'): string {
  switch (sev) {
    case 'Critical':
      return 'badge-danger';
    case 'High':
      return 'badge-warning';
    case 'Medium':
      return 'badge-info';
    default:
      return 'badge-accent';
  }
}

function issueStatusBadge(status: ReportIssueStatus): string {
  switch (status) {
    case 'resolved':
      return 'badge-success';
    case 'in_progress':
      return 'badge-info';
    case 'acknowledged':
      return 'badge-accent';
    case 'archived':
      return 'bg-[var(--bg-subtle)] text-[var(--text-muted)]';
    default:
      return 'badge-warning';
  }
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FieldIssuesTab({
  aiSettings,
  isLive,
  canPromote,
  onAnalyze,
  onPromoteToRequest,
  onError,
}: FieldIssuesTabProps) {
  const [env, setEnv] = useState<IssuesEnvironment>('default');
  const [days, setDays] = useState<number>(30);
  const [subTab, setSubTab] = useState<IssuesSubTab>('overview');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<IssuesAnalysisReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSynthesis, setAiSynthesis] = useState<IssuesAiSynthesis | null>(null);

  const [reportQuery, setReportQuery] = useState('');
  const [reportStatus, setReportStatus] = useState<'ALL' | ReportIssueStatus>(
    'ALL'
  );
  const [netQuery, setNetQuery] = useState('');
  const [lightboxAttachment, setLightboxAttachment] =
    useState<IssueStorageAttachment | null>(null);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    try {
      const next = await onAnalyze({
        env,
        days,
        limit: 120,
        includeStorageAudit: true,
      });
      setReport(next);
      setAiSynthesis(null);
    } catch (err) {
      onError(err);
    } finally {
      setLoading(false);
    }
  }, [env, days, onAnalyze, onError]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  const runAiSynthesis = async () => {
    if (!report) return;
    setAiLoading(true);
    try {
      const res = await analyzeIssuesWithFirebaseAi(report, aiSettings, isLive);
      setAiSynthesis(res);
    } catch (err) {
      onError(err);
    } finally {
      setAiLoading(false);
    }
  };

  const filteredReports = useMemo(() => {
    if (!report) return [];
    const q = reportQuery.trim().toLowerCase();
    return report.userReports.filter((r) => {
      if (reportStatus !== 'ALL' && r.status !== reportStatus) return false;
      if (!q) return true;
      return `${r.id} ${r.description} ${r.userName} ${r.organisationName} ${r.platform} ${r.model} ${r.appVersion}`
        .toLowerCase()
        .includes(q);
    });
  }, [report, reportQuery, reportStatus]);

  const filteredNetErrors = useMemo(() => {
    if (!report) return [];
    const q = netQuery.trim().toLowerCase();
    return report.networkErrors.filter((n) => {
      if (!q) return true;
      return `${n.id} ${n.method} ${n.normalizedEndpoint} ${n.endpoint} ${n.errorCode} ${n.responseMessage} ${n.organisationName} ${n.userName}`
        .toLowerCase()
        .includes(q);
    });
  }, [report, netQuery]);

  const maxDailyTotal = useMemo(() => {
    if (!report) return 1;
    return Math.max(
      1,
      ...report.dailyTrend.map((d) => d.userReports + d.networkErrors)
    );
  }, [report]);

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <div className="rounded-3xl surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              <Lock className="h-3 w-3" />
              Read-only Telemetry &middot; treesyt-3bac7 (default) Firestore &amp;
              Storage
            </div>
            <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              TreeSyt Mobile Field Issues &amp; Storage Analyzer
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Inspects{' '}
              <code className="font-mono-tabular">user_error_reports</code>,{' '}
              <code className="font-mono-tabular">network_errors</code>, and{' '}
              <code className="font-mono-tabular">
                treesyt-3bac7.appspot.com
              </code>{' '}
              evidence without modifying any dashboard data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="TreeSyt Environment"
              value={env}
              onChange={(e) => setEnv(e.target.value as IssuesEnvironment)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
            >
              {ISSUES_ENVIRONMENTS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'default'
                    ? 'Env: Default'
                    : opt === 'production'
                      ? 'Env: Production (_production)'
                      : 'Env: Dev / Staging (_dev)'}
                </option>
              ))}
            </select>

            <select
              aria-label="Lookback window"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 365 days</option>
            </select>

            <button
              type="button"
              onClick={() => void loadIssues()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              {loading ? 'Analyzing...' : 'Refresh'}
            </button>

            <button
              type="button"
              onClick={() => void runAiSynthesis()}
              disabled={!report || aiLoading}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? 'Synthesizing...' : 'Run Firebase AI Synthesis'}
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
          {(
            [
              {
                id: 'overview',
                label: 'Overview & Root-Cause Clusters',
                count: report?.clusters.length ?? 0,
              },
              {
                id: 'reports',
                label: 'User Reports',
                count: report?.kpis.totalUserReports ?? 0,
              },
              {
                id: 'network',
                label: 'Network Errors',
                count: report?.kpis.totalNetworkErrors ?? 0,
              },
              {
                id: 'storage',
                label: 'Storage Evidence',
                count: report?.kpis.totalStorageFiles ?? 0,
              },
            ] as Array<{ id: IssuesSubTab; label: string; count: number }>
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{t.label}</span>
                <span className="font-mono-tabular text-[11px] opacity-80">
                  ({t.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!report ? (
        <div className="rounded-3xl surface-card p-10 text-center text-xs text-[var(--text-muted)]">
          Loading TreeSyt field issues telemetry...
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl surface-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Bug className="h-3.5 w-3.5 text-[var(--accent)]" />
                User Reports
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalUserReports}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {report.kpis.openUserReports} open &middot;{' '}
                {report.kpis.resolvedRatePercent}% resolved
              </p>
            </div>

            <div className="rounded-2xl surface-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <ServerCrash className="h-3.5 w-3.5 text-rose-500" />
                Network Errors
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalNetworkErrors}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {report.kpis.criticalNetwork5xx} HTTP 5xx &middot;{' '}
                {report.kpis.authFailures4xx} HTTP 4xx
              </p>
            </div>

            <div className="rounded-2xl surface-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
                Field Blast Radius
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.uniqueAffectedUsers} users
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Across {report.kpis.uniqueOrganisations} organisation(s)
              </p>
            </div>

            <div className="rounded-2xl surface-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <HardDrive className="h-3.5 w-3.5 text-[var(--accent)]" />
                Storage Evidence
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalStorageFiles} files
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {formatBytes(report.kpis.totalStorageBytes)} &middot;{' '}
                {report.kpis.missingStorageRefs} missing ref(s)
              </p>
            </div>

            <div className="rounded-2xl surface-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                Root-Cause Clusters
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.clusters.length}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {
                  report.clusters.filter(
                    (c) => c.severity === 'Critical' || c.severity === 'High'
                  ).length
                }{' '}
                Critical/High priority
              </p>
            </div>
          </div>

          {/* SUBTAB 1: OVERVIEW & CLUSTERS */}
          {subTab === 'overview' && (
            <div className="space-y-5">
              {/* Firebase AI Executive Synthesis */}
              {aiSynthesis && (
                <div
                  className="rounded-3xl border p-5 space-y-3"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                      <Sparkles className="h-4 w-4" />
                      AI Telemetry Synthesis
                    </div>
                    <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[var(--text-secondary)]">
                      {aiSynthesis.engine}
                    </span>
                  </div>
                  <h4 className="font-serif-editorial text-lg font-medium text-[var(--text-primary)]">
                    {aiSynthesis.headline}
                  </h4>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {aiSynthesis.executiveSummary}
                  </p>
                  <div className="grid gap-4 pt-1 md:grid-cols-2">
                    <div className="rounded-2xl bg-[var(--bg-surface)]/80 p-3.5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Likely Root Causes
                      </p>
                      <ul className="space-y-1 text-xs text-[var(--text-primary)]">
                        {aiSynthesis.rootCauseHypotheses.map((h) => (
                          <li key={h}>&bull; {h}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-surface)]/80 p-3.5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Recommended Sprint Actions
                      </p>
                      <ul className="space-y-1 text-xs text-[var(--text-primary)]">
                        {aiSynthesis.recommendedSprintActions.map((a) => (
                          <li key={a}>&bull; {a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* 14-day Trend + Top Organisations / Devices */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-3xl surface-card p-5 lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                      14-Day Incident Velocity
                    </h4>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: 'var(--accent)' }}
                        />
                        User Reports
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                        Network Errors
                      </span>
                    </div>
                  </div>
                  <div className="flex h-36 items-end gap-1.5 pt-4">
                    {report.dailyTrend.map((d) => {
                      const total = d.userReports + d.networkErrors;
                      const heightPct = Math.round((total / maxDailyTotal) * 100);
                      const userPct =
                        total > 0 ? Math.round((d.userReports / total) * 100) : 0;
                      const netPct = 100 - userPct;
                      return (
                        <div
                          key={d.date}
                          title={`${d.date}: ${d.userReports} user reports, ${d.networkErrors} network errors`}
                          className="flex flex-1 flex-col items-center gap-1.5"
                        >
                          <div className="flex h-24 w-full flex-col justify-end overflow-hidden rounded-t-md bg-[var(--bg-elevated)]">
                            {total > 0 && (
                              <div
                                className="flex w-full flex-col overflow-hidden rounded-t-md"
                                style={{ height: `${Math.max(10, heightPct)}%` }}
                              >
                                {d.networkErrors > 0 && (
                                  <div
                                    className="w-full bg-amber-500"
                                    style={{ height: `${netPct}%` }}
                                  />
                                )}
                                {d.userReports > 0 && (
                                  <div
                                    className="w-full"
                                    style={{
                                      height: `${userPct}%`,
                                      backgroundColor: 'var(--accent)',
                                    }}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                          <span className="font-mono-tabular text-[9px] text-[var(--text-muted)]">
                            {d.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-3xl surface-card p-5 lg:col-span-5 space-y-3">
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    Most Impacted Organisations &amp; Builds
                  </h4>
                  <div className="space-y-2">
                    {report.topOrganisations.slice(0, 5).map((org) => (
                      <div
                        key={org.name}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {org.name}
                        </span>
                        <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                          {org.userReports}u &middot; {org.networkErrors}n
                        </span>
                      </div>
                    ))}
                  </div>
                  {report.topAppVersions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {report.topAppVersions.slice(0, 5).map((v) => (
                        <span
                          key={v.version}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono-tabular text-[10px] text-[var(--text-secondary)]"
                        >
                          v{v.version} ({v.count})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Root-Cause Issue Clusters */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-serif-editorial text-lg font-medium text-[var(--text-primary)]">
                    Prioritized Root-Cause Clusters
                  </h4>
                  {!canPromote && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Promotion locked — ask a Super Admin for{' '}
                      <code className="font-mono-tabular">
                        promote_field_issues
                      </code>{' '}
                      permission.
                    </span>
                  )}
                </div>

                {report.clusters.length === 0 ? (
                  <div className="rounded-3xl surface-card p-8 text-center text-xs text-[var(--text-muted)]">
                    No recurring clusters found in this time window.
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {report.clusters.map((cluster) => (
                      <div
                        key={cluster.id}
                        className="flex flex-col justify-between gap-3 rounded-3xl surface-card p-5"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${severityBadge(cluster.severity)}`}
                            >
                              {cluster.severity}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              {cluster.category} &middot; {cluster.occurrences}{' '}
                              hits
                            </span>
                          </div>
                          <h5 className="text-sm font-bold text-[var(--text-primary)]">
                            {cluster.title}
                          </h5>
                          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                            {cluster.summary}
                          </p>
                          <div className="flex flex-wrap gap-1.5 text-[10px] text-[var(--text-muted)]">
                            <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5">
                              Team: {cluster.suggestedTeam}
                            </span>
                            {cluster.attachmentCount > 0 && (
                              <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5">
                                {cluster.attachmentCount} Storage file(s)
                              </span>
                            )}
                            {cluster.topVersions.slice(0, 2).map((v) => (
                              <span
                                key={v}
                                className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-tabular"
                              >
                                v{v}
                              </span>
                            ))}
                          </div>
                        </div>

                        {canPromote && (
                          <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
                            <button
                              type="button"
                              onClick={() =>
                                onPromoteToRequest({
                                  title: cluster.draftRequestTitle,
                                  problem: cluster.draftRequestProblem,
                                  team: cluster.suggestedTeam,
                                  priority: cluster.suggestedPriority,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--pill-active-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                            >
                              Promote to Request
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 2: USER ERROR REPORTS */}
          {subTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                    placeholder="Filter by description, user, organisation, device, version..."
                    className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none"
                  />
                </div>
                <select
                  aria-label="Filter report status"
                  value={reportStatus}
                  onChange={(e) =>
                    setReportStatus(
                      e.target.value as 'ALL' | ReportIssueStatus
                    )
                  }
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="ALL">All statuses</option>
                  {REPORT_ISSUE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                {filteredReports.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-3xl surface-card p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-muted)]">
                            {r.id}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${issueStatusBadge(r.status)}`}
                          >
                            {r.status}
                          </span>
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {r.userName}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            &middot; {r.organisationName}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                          {r.description}
                        </p>
                      </div>

                      {canPromote && (
                        <button
                          type="button"
                          onClick={() =>
                            onPromoteToRequest({
                              title: `Field Report (${r.id}): ${r.description.slice(0, 72)}`,
                              problem: `Promoted from TreeSyt field report ${r.id}.\nReporter: ${r.userName} (${r.organisationName})\nDevice: ${r.platform} ${r.model} (OS ${r.osVersion}) · App v${r.appVersion}\n\nDescription:\n${r.description}`,
                              team: 'Ops',
                              priority: 'Requester scored P2',
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                        >
                          Promote
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-muted)]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{formatShortDate(r.timestamp)}</span>
                        <span>&bull;</span>
                        <span>
                          {r.platform} {r.model} (OS {r.osVersion})
                        </span>
                        <span>&bull;</span>
                        <span className="font-mono-tabular">
                          v{r.appVersion}
                        </span>
                      </div>

                      {r.resolvedAttachments.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.resolvedAttachments.map((att) => (
                            <button
                              key={`${r.id}-${att.path}`}
                              type="button"
                              onClick={() => setLightboxAttachment(att)}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] cursor-pointer"
                            >
                              {att.kind === 'image' ? (
                                <ImageIcon className="h-3 w-3 text-[var(--accent)]" />
                              ) : (
                                <FileText className="h-3 w-3 text-[var(--accent)]" />
                              )}
                              <span className="max-w-[140px] truncate">
                                {att.path.split('/').pop() || att.path}
                              </span>
                              {att.sizeBytes !== null && (
                                <span className="opacity-70">
                                  ({formatBytes(att.sizeBytes)})
                                </span>
                              )}
                              {!att.exists && (
                                <span className="text-rose-500">(missing)</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUBTAB 3: NETWORK ERRORS */}
          {subTab === 'network' && (
            <div className="space-y-4">
              <div className="rounded-3xl surface-card p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  Top Failing Endpoints
                </h4>
                <div className="grid gap-3 md:grid-cols-2">
                  {report.topEndpoints.map((ep) => (
                    <div
                      key={ep.key}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <code className="text-xs font-bold text-[var(--text-primary)] break-all">
                          {ep.method} {ep.endpoint}
                        </code>
                        <span className="rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold badge-danger">
                          {ep.count} fails
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {ep.sampleMessage}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>
                          Codes: {ep.errorCodes.join(', ')} &middot;{' '}
                          {ep.affectedUsers} user(s)
                        </span>
                        {canPromote && (
                          <button
                            type="button"
                            onClick={() =>
                              onPromoteToRequest({
                                title: `Fix API failures on ${ep.method} ${ep.endpoint}`,
                                problem: `Endpoint ${ep.method} ${ep.endpoint} recorded ${ep.count} failure(s) (HTTP ${ep.errorCodes.join(', ')}) affecting ${ep.affectedUsers} user(s).\n\nSample message: ${ep.sampleMessage}`,
                                team: 'Engineering',
                                priority: 'Requester scored P1',
                              })
                            }
                            className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            Promote &rarr;
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={netQuery}
                  onChange={(e) => setNetQuery(e.target.value)}
                  placeholder="Search network errors by endpoint, HTTP code, message, or user..."
                  className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none"
                />
              </div>

              <div className="space-y-2.5">
                {filteredNetErrors.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl surface-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                            n.errorCode >= 500 ? 'badge-danger' : 'badge-warning'
                          }`}
                        >
                          HTTP {n.errorCode}
                        </span>
                        <code className="font-mono-tabular font-semibold text-[var(--text-primary)] break-all">
                          {n.method} {n.normalizedEndpoint}
                        </code>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        {n.responseMessage || 'No response body captured'}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {formatShortDate(n.timestamp)} &middot; {n.userName} (
                        {n.organisationName}) &middot; {n.platform} {n.model}
                      </p>
                    </div>
                    {n.downloadUrl && isValidHttpsUrl(n.downloadUrl) && (
                      <a
                        href={n.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        Payload
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUBTAB 4: STORAGE EVIDENCE */}
          {subTab === 'storage' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  {
                    label: 'Screenshots & Images',
                    stat: report.storageBreakdown.images,
                  },
                  {
                    label: 'Diagnostic Logs',
                    stat: report.storageBreakdown.logs,
                  },
                  {
                    label: 'Audio / Video',
                    stat: report.storageBreakdown.media,
                  },
                  {
                    label: 'Other Files',
                    stat: report.storageBreakdown.other,
                  },
                ].map((box) => (
                  <div key={box.label} className="rounded-2xl surface-card p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {box.label}
                    </p>
                    <p className="mt-1 font-mono-tabular text-xl font-bold text-[var(--text-primary)]">
                      {box.stat.count}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {formatBytes(box.stat.bytes)}
                    </p>
                  </div>
                ))}

                <div className="rounded-2xl surface-card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Missing / Broken Refs
                  </p>
                  <p className="mt-1 font-mono-tabular text-xl font-bold text-rose-500">
                    {report.storageBreakdown.missingRefs}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {report.storageBreakdown.bucketPrefixFileCount !== null
                      ? `${report.storageBreakdown.bucketPrefixFileCount}+ objects in bucket`
                      : 'Bucket index checked'}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {report.storageGallery.map((att) => (
                  <div
                    key={`${att.reportId}-${att.path}`}
                    className="rounded-3xl surface-card p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-[10px] font-semibold text-[var(--text-muted)]">
                          Report: {att.reportId}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            att.exists ? 'badge-success' : 'badge-danger'
                          }`}
                        >
                          {att.exists ? att.kind : 'missing'}
                        </span>
                      </div>
                      {att.kind === 'image' &&
                      att.url &&
                      isValidHttpsUrl(att.url) ? (
                        <button
                          type="button"
                          onClick={() => setLightboxAttachment(att)}
                          className="block w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <img
                            src={att.url}
                            alt={`Field issue attachment ${att.path}`}
                            className="h-36 w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-center text-[11px] text-[var(--text-muted)]">
                          {att.exists
                            ? `${att.contentType || 'Storage artifact'} · Preview on click`
                            : 'Object path missing from Firebase Storage'}
                        </div>
                      )}
                      <p className="truncate font-mono-tabular text-[11px] text-[var(--text-primary)]">
                        {att.path}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>
                        {att.sizeBytes !== null
                          ? formatBytes(att.sizeBytes)
                          : 'Unknown size'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLightboxAttachment(att)}
                        className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Safe Storage Attachment Modal */}
      <ModalFrame
        open={Boolean(lightboxAttachment)}
        onClose={() => setLightboxAttachment(null)}
        labelledBy="storage-lightbox-title"
        maxWidthClass="max-w-2xl"
      >
        {lightboxAttachment && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Storage Artifact &middot; Report {lightboxAttachment.reportId}
                </p>
                <h4
                  id="storage-lightbox-title"
                  className="mt-0.5 truncate font-mono-tabular text-sm font-bold text-[var(--text-primary)]"
                >
                  {lightboxAttachment.path}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setLightboxAttachment(null)}
                aria-label="Close attachment preview"
                className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lightboxAttachment.kind === 'image' &&
            lightboxAttachment.url &&
            isValidHttpsUrl(lightboxAttachment.url) ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-black/5">
                <img
                  src={lightboxAttachment.url}
                  alt={`Field issue attachment ${lightboxAttachment.path}`}
                  className="max-h-[60vh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
                {lightboxAttachment.exists ? (
                  <FileText className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                ) : (
                  <AlertTriangle className="h-5 w-5 shrink-0 text-rose-500" />
                )}
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {lightboxAttachment.exists
                      ? `File verified (${lightboxAttachment.contentType || 'artifact'}, ${
                          lightboxAttachment.sizeBytes !== null
                            ? formatBytes(lightboxAttachment.sizeBytes)
                            : 'size unknown'
                        })`
                      : 'Referenced file was not found in treesyt-3bac7.appspot.com.'}
                  </p>
                  {!lightboxAttachment.url && lightboxAttachment.exists && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {isLive
                        ? 'Object lacks a public download token; view in Firebase Console Storage.'
                        : 'Live binary preview requires signing into Firebase.'}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              {lightboxAttachment.url &&
                isValidHttpsUrl(lightboxAttachment.url) && (
                  <a
                    href={lightboxAttachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    Open in new tab
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
            </div>
          </div>
        )}
      </ModalFrame>
    </div>
  );
}
