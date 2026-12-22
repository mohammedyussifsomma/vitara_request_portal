'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { formatBytes, formatPlainServiceArea } from '@/domain/issuesAnalysis';
import { getConceptExplanation } from '@/domain/explanations';
import { translateTeam } from '@/domain/i18n';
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
import { InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';
import {
  DonutChart,
  StackedCapsuleChart,
  VITARA_CHART_GRADIENTS,
} from './PortalCharts';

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
    source?: string;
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

function translateIssueStatus(
  status: ReportIssueStatus,
  lang: 'en' | 'fr'
): string {
  if (lang !== 'fr') {
    const enMap: Record<ReportIssueStatus, string> = {
      pending: 'Pending',
      acknowledged: 'Acknowledged',
      in_progress: 'In progress',
      resolved: 'Resolved',
      archived: 'Archived',
    };
    return enMap[status] ?? status;
  }
  const frMap: Record<ReportIssueStatus, string> = {
    pending: 'En attente',
    acknowledged: 'Pris en compte',
    in_progress: 'En cours',
    resolved: 'Résolu',
    archived: 'Archivé',
  };
  return frMap[status] ?? status;
}

function translateAttachmentKind(
  kind: IssueStorageAttachment['kind'],
  lang: 'en' | 'fr'
): string {
  if (lang !== 'fr') return kind;
  const frMap: Record<IssueStorageAttachment['kind'], string> = {
    image: 'image',
    log: 'journal',
    media: 'média',
    other: 'autre',
  };
  return frMap[kind] ?? kind;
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

export function FieldIssuesTab({
  aiSettings,
  isLive,
  canPromote,
  onAnalyze,
  onPromoteToRequest,
  onError,
}: FieldIssuesTabProps) {
  const { lang, formatDateTime } = useLanguage();
  const formatShortDate = formatDateTime;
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

  const onAnalyzeRef = useRef(onAnalyze);
  onAnalyzeRef.current = onAnalyze;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const fetchSeqRef = useRef(0);

  const loadIssues = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const next = await onAnalyzeRef.current({
        env,
        days,
        limit: 120,
        includeStorageAudit: true,
      });
      if (seq !== fetchSeqRef.current) return;
      setReport(next);
      setAiSynthesis(null);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      onErrorRef.current(err);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [env, days]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  const runAiSynthesis = async () => {
    if (!report) return;
    setAiLoading(true);
    try {
      const res = await analyzeIssuesWithFirebaseAi(
        report,
        aiSettings,
        isLive,
        lang
      );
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
      const plainArea = formatPlainServiceArea(n.normalizedEndpoint, lang);
      const plainEn = formatPlainServiceArea(n.normalizedEndpoint, 'en');
      const plainFr = formatPlainServiceArea(n.normalizedEndpoint, 'fr');
      return `${n.id} ${n.method} ${n.normalizedEndpoint} ${n.endpoint} ${plainArea} ${plainEn} ${plainFr} ${n.errorCode} ${n.responseMessage} ${n.organisationName} ${n.userName}`
        .toLowerCase()
        .includes(q);
    });
  }, [report, netQuery, lang]);

  const severitySegments = useMemo(() => {
    if (!report) return [];
    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    for (const c of report.clusters) counts[c.severity] += 1;
    const isFr = lang === 'fr';
    return [
      {
        key: 'Critical',
        label: isFr ? 'Critique' : 'Critical',
        value: counts.Critical,
        colorFrom: VITARA_CHART_GRADIENTS[5].from,
        colorTo: VITARA_CHART_GRADIENTS[5].to,
        hint: isFr
          ? 'Blocages majeurs nécessitant une intervention urgente.'
          : 'High-impact blockers needing urgent attention.',
      },
      {
        key: 'High',
        label: isFr ? 'Haute' : 'High',
        value: counts.High,
        colorFrom: VITARA_CHART_GRADIENTS[4].from,
        colorTo: VITARA_CHART_GRADIENTS[4].to,
        hint: isFr
          ? 'Problèmes récurrents touchant plusieurs équipes terrain.'
          : 'Recurring problems affecting multiple field teams.',
      },
      {
        key: 'Medium',
        label: isFr ? 'Moyenne' : 'Medium',
        value: counts.Medium,
        colorFrom: VITARA_CHART_GRADIENTS[3].from,
        colorTo: VITARA_CHART_GRADIENTS[3].to,
        hint: isFr
          ? 'Points de friction notables avec contournement disponible.'
          : 'Noticeable friction with reliable workarounds.',
      },
      {
        key: 'Low',
        label: isFr ? 'Faible' : 'Low',
        value: counts.Low,
        colorFrom: VITARA_CHART_GRADIENTS[0].from,
        colorTo: VITARA_CHART_GRADIENTS[0].to,
        hint: isFr
          ? 'Ajustements mineurs ou cas isolés.'
          : 'Minor polish items or isolated edge cases.',
      },
    ];
  }, [report, lang]);

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <div className="rounded-3xl surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              <Lock className="h-3 w-3" />
              {lang === 'fr'
                ? 'Synthèse en lecture seule · TreeSyt Mobile'
                : 'Read-only Summary · TreeSyt Mobile'}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {lang === 'fr'
                ? 'Analyse les incidents mobiles signalés, les erreurs de connexion et les captures jointes sans modifier les données de l’application mobile.'
                : 'Reviews reported mobile issues, connection errors, and attached screenshots without changing any mobile app data.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={
                lang === 'fr' ? 'Environnement TreeSyt' : 'TreeSyt Environment'
              }
              value={env}
              onChange={(e) => setEnv(e.target.value as IssuesEnvironment)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
            >
              {ISSUES_ENVIRONMENTS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'default'
                    ? lang === 'fr'
                      ? 'App : Principale'
                      : 'App: Main'
                    : opt === 'production'
                      ? lang === 'fr'
                        ? 'App : Production'
                        : 'App: Production'
                      : lang === 'fr'
                        ? 'App : Test / Staging'
                        : 'App: Test / Staging'}
                </option>
              ))}
            </select>

            <select
              aria-label={
                lang === 'fr' ? 'Période d’analyse' : 'Lookback window'
              }
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none"
            >
              <option value={7}>
                {lang === 'fr' ? '7 derniers jours' : 'Last 7 days'}
              </option>
              <option value={30}>
                {lang === 'fr' ? '30 derniers jours' : 'Last 30 days'}
              </option>
              <option value={90}>
                {lang === 'fr' ? '90 derniers jours' : 'Last 90 days'}
              </option>
              <option value={365}>
                {lang === 'fr' ? '365 derniers jours' : 'Last 365 days'}
              </option>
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
              {loading
                ? lang === 'fr'
                  ? 'Analyse...'
                  : 'Reviewing...'
                : lang === 'fr'
                  ? 'Actualiser'
                  : 'Refresh'}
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
              {aiLoading
                ? lang === 'fr'
                  ? 'Synthèse IA...'
                  : 'Summarizing...'
                : lang === 'fr'
                  ? 'Résumer avec l’IA'
                  : 'Summarize with AI'}
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
          {(
            [
              {
                id: 'overview',
                label:
                  lang === 'fr'
                    ? 'Aperçu et regroupements de causes'
                    : 'Overview & Root-Cause Clusters',
                count: report?.clusters.length ?? 0,
              },
              {
                id: 'reports',
                label:
                  lang === 'fr' ? 'Signalements terrain' : 'User Reports',
                count: report?.kpis.totalUserReports ?? 0,
              },
              {
                id: 'network',
                label:
                  lang === 'fr' ? 'Erreurs de connexion' : 'Connection Errors',
                count: report?.kpis.totalNetworkErrors ?? 0,
              },
              {
                id: 'storage',
                label:
                  lang === 'fr'
                    ? 'Captures et fichiers'
                    : 'Screenshots & Files',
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
          {lang === 'fr'
            ? 'Chargement des incidents terrain TreeSyt...'
            : 'Loading TreeSyt field issues...'}
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4 card-interactive">
              <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Bug className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {lang === 'fr' ? 'Signalements' : 'User Reports'}
                </span>
                <InfoHint
                  title={getConceptExplanation('field_reports', lang).title}
                  content={getConceptExplanation('field_reports', lang).body}
                  placement="top"
                />
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalUserReports}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {report.kpis.openUserReports}{' '}
                {lang === 'fr' ? 'ouverts' : 'open'} &middot;{' '}
                {report.kpis.resolvedRatePercent}%{' '}
                {lang === 'fr' ? 'résolus' : 'resolved'}
              </p>
            </div>

            <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4 card-interactive">
              <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <ServerCrash className="h-3.5 w-3.5 text-[var(--status-danger-text)]" />
                  {lang === 'fr' ? 'Erreurs connexion' : 'Connection Errors'}
                </span>
                <InfoHint
                  title={getConceptExplanation('field_connection_errors', lang).title}
                  content={getConceptExplanation('field_connection_errors', lang).body}
                  placement="top"
                />
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalNetworkErrors}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {report.kpis.criticalNetwork5xx}{' '}
                {lang === 'fr' ? 'erreurs serveur' : 'server errors'} &middot;{' '}
                {report.kpis.authFailures4xx}{' '}
                {lang === 'fr' ? 'erreurs d’accès' : 'sign-in errors'}
              </p>
            </div>

            <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4 card-interactive">
              <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {lang === 'fr' ? 'Utilisateurs touchés' : 'Affected Users'}
                </span>
                <InfoHint
                  title={getConceptExplanation('field_affected_users', lang).title}
                  content={getConceptExplanation('field_affected_users', lang).body}
                  placement="top"
                />
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.uniqueAffectedUsers}{' '}
                {lang === 'fr' ? 'agents' : 'users'}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? `Dans ${report.kpis.uniqueOrganisations} organisation(s)`
                  : `Across ${report.kpis.uniqueOrganisations} organisation(s)`}
              </p>
            </div>

            <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4 card-interactive">
              <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {lang === 'fr' ? 'Pièces jointes' : 'Attached Files'}
                </span>
                <InfoHint
                  title={getConceptExplanation('field_files', lang).title}
                  content={getConceptExplanation('field_files', lang).body}
                  placement="top"
                />
              </div>
              <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {report.kpis.totalStorageFiles}{' '}
                {lang === 'fr' ? 'fichiers' : 'files'}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {formatBytes(report.kpis.totalStorageBytes)} &middot;{' '}
                {report.kpis.missingStorageRefs}{' '}
                {lang === 'fr' ? 'envoi(s) incomplet(s)' : 'incomplete upload(s)'}
              </p>
            </div>

            <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4 card-interactive">
              <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {lang === 'fr' ? 'Groupes de causes' : 'Root-Cause Groups'}
                </span>
                <InfoHint
                  title={getConceptExplanation('field_clusters', lang).title}
                  content={getConceptExplanation('field_clusters', lang).body}
                  placement="top"
                  align="end"
                />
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
                {lang === 'fr'
                  ? 'priorité Critique/Haute'
                  : 'Critical/High priority'}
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
                      {lang === 'fr' ? 'Synthèse IA des incidents' : 'AI Issue Summary'}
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
                        {lang === 'fr'
                          ? 'Causes probables'
                          : 'Likely Root Causes'}
                      </p>
                      <ul className="space-y-1 text-xs text-[var(--text-primary)]">
                        {aiSynthesis.rootCauseHypotheses.map((h) => (
                          <li key={h}>&bull; {h}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-surface)]/80 p-3.5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? 'Actions recommandées pour le cycle'
                          : 'Recommended Sprint Actions'}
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

              {/* 14-day Stacked Capsule Trend + Cluster Severity Donut */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <StackedCapsuleChart
                    title={
                      lang === 'fr'
                        ? 'Tendance des incidents (14 jours)'
                        : '14-Day Issue Trend'
                    }
                    subtitle={
                      lang === 'fr'
                        ? 'Signalements utilisateurs et erreurs de connexion empilés par jour'
                        : 'Daily user reports and connection errors stacked for quick pattern spotting'
                    }
                    helpTitle={
                      lang === 'fr'
                        ? 'Activité terrain quotidienne'
                        : 'Daily Field Activity'
                    }
                    helpText={
                      lang === 'fr'
                        ? 'Survolez chaque jour pour comparer les signalements directs et les erreurs de connexion automatiques.'
                        : 'Hover any day column to compare direct user bug reports against automatic mobile connection errors.'
                    }
                    series={[
                      {
                        key: 'reports',
                        label: lang === 'fr' ? 'Signalements' : 'User Reports',
                        colorFrom: VITARA_CHART_GRADIENTS[0].from,
                        colorTo: VITARA_CHART_GRADIENTS[0].to,
                      },
                      {
                        key: 'errors',
                        label:
                          lang === 'fr'
                            ? 'Erreurs de connexion'
                            : 'Connection Errors',
                        colorFrom: VITARA_CHART_GRADIENTS[4].from,
                        colorTo: VITARA_CHART_GRADIENTS[4].to,
                      },
                    ]}
                    columns={report.dailyTrend.map((d) => ({
                      key: d.date,
                      label: d.date,
                      shortLabel: d.date.slice(5),
                      values: {
                        reports: d.userReports,
                        errors: d.networkErrors,
                      },
                    }))}
                  />
                </div>

                <div className="lg:col-span-5">
                  <DonutChart
                    title={
                      lang === 'fr'
                        ? 'Gravité des regroupements'
                        : 'Root-Cause Severity Summary'
                    }
                    subtitle={
                      lang === 'fr'
                        ? 'Incidents terrain regroupés et classés par urgence'
                        : 'Grouped field issues ranked by urgency'
                    }
                    helpTitle={getConceptExplanation('field_clusters', lang).title}
                    helpText={getConceptExplanation('field_clusters', lang).body}
                    centerValue={report.clusters.length}
                    centerLabel={
                      lang === 'fr' ? 'Groupes d’incidents' : 'Issue groups'
                    }
                    segments={severitySegments}
                  />
                </div>
              </div>

              {/* Top Organisations & Builds */}
              <div className="rounded-3xl surface-card p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  {lang === 'fr'
                    ? 'Organisations les plus touchées et versions de l’application'
                    : 'Most Impacted Organisations & App Versions'}
                </h4>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {report.topOrganisations.slice(0, 5).map((org) => (
                    <div
                      key={org.name}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {org.name}
                      </span>
                      <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                        {org.userReports}{' '}
                        {lang === 'fr' ? 'rapports' : 'reports'} &middot;{' '}
                        {org.networkErrors}{' '}
                        {lang === 'fr' ? 'erreurs' : 'errors'}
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

              {/* Root-Cause Issue Clusters */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-serif-editorial text-lg font-medium text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Regroupements par cause racine prioritaires'
                      : 'Prioritized Root-Cause Clusters'}
                  </h4>
                  {!canPromote && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? 'Demandez à un Super Admin d’activer le droit de transformation en demande.'
                        : 'Ask a Super Admin to enable Promote Field Issues access for your account.'}
                    </span>
                  )}
                </div>

                {report.clusters.length === 0 ? (
                  <div className="rounded-3xl surface-card p-8 text-center text-xs text-[var(--text-muted)]">
                    {lang === 'fr'
                      ? 'Aucun regroupement récurrent trouvé sur cette période.'
                      : 'No recurring clusters found in this time window.'}
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {report.clusters.map((cluster) => (
                      <div
                        key={cluster.id}
                        className="flex h-full flex-col justify-between gap-3 rounded-3xl surface-card p-5"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${severityBadge(cluster.severity)}`}
                            >
                              {lang === 'fr'
                                ? cluster.severity === 'Critical'
                                  ? 'Critique'
                                  : cluster.severity === 'High'
                                    ? 'Haute'
                                    : cluster.severity === 'Medium'
                                      ? 'Moyenne'
                                      : 'Faible'
                                : cluster.severity}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              {cluster.category} &middot; {cluster.occurrences}{' '}
                              {lang === 'fr' ? 'occurrences' : 'hits'}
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
                              {lang === 'fr' ? 'Équipe :' : 'Team:'}{' '}
                              {translateTeam(cluster.suggestedTeam, lang)}
                            </span>
                            {cluster.attachmentCount > 0 && (
                              <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5">
                                {cluster.attachmentCount}{' '}
                                {lang === 'fr'
                                  ? 'pièce(s) jointe(s)'
                                  : 'attached file(s)'}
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
                              onClick={() => {
                                const sevFr =
                                  cluster.severity === 'Critical'
                                    ? 'Critique'
                                    : cluster.severity === 'High'
                                      ? 'Haute'
                                      : cluster.severity === 'Medium'
                                        ? 'Moyenne'
                                        : 'Faible';
                                onPromoteToRequest({
                                  title:
                                    lang === 'fr'
                                      ? `Résoudre incident TreeSyt (${sevFr}) : ${cluster.title}`.slice(
                                          0,
                                          160
                                        )
                                      : cluster.draftRequestTitle,
                                  problem:
                                    lang === 'fr'
                                      ? `Créée depuis le regroupement d’incidents terrain TreeSyt (${cluster.category}, gravité ${sevFr}).\nOccurrences : ${cluster.occurrences} · Agents touchés : ${cluster.affectedUsers} · Organisations : ${cluster.affectedOrgs.join(', ') || 'Équipes terrain'}${
                                          cluster.topVersions.length > 0
                                            ? `\nVersions concernées : ${cluster.topVersions.map((v) => `v${v}`).join(', ')}`
                                            : ''
                                        }\n\nSynthèse :\n${cluster.summary}`
                                      : cluster.draftRequestProblem,
                                  team: cluster.suggestedTeam,
                                  priority: cluster.suggestedPriority,
                                  source: 'TreeSyt Field Issue',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--pill-active-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                            >
                              {lang === 'fr'
                                ? 'Créer une demande'
                                : 'Promote to Request'}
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
                    placeholder={
                      lang === 'fr'
                        ? 'Filtrer par description, agent, organisation, appareil, version...'
                        : 'Filter by description, user, organisation, device, version...'
                    }
                    className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none"
                  />
                </div>
                <select
                  aria-label={
                    lang === 'fr'
                      ? 'Filtrer par statut de signalement'
                      : 'Filter report status'
                  }
                  value={reportStatus}
                  onChange={(e) =>
                    setReportStatus(
                      e.target.value as 'ALL' | ReportIssueStatus
                    )
                  }
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="ALL">
                    {lang === 'fr' ? 'Tous les statuts' : 'All statuses'}
                  </option>
                  {REPORT_ISSUE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {translateIssueStatus(s, lang)}
                    </option>
                  ))}
                </select>
              </div>

              {filteredReports.length === 0 ? (
                <div className="rounded-3xl surface-card px-6 py-10 text-center text-xs">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Aucun signalement terrain ne correspond à vos filtres.'
                      : 'No user reports match your current filters.'}
                  </p>
                  {(reportQuery.trim() !== '' || reportStatus !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportQuery('');
                        setReportStatus('ALL');
                      }}
                      className="mt-3 rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                    >
                      {lang === 'fr'
                        ? 'Effacer les filtres'
                        : 'Clear filters'}
                    </button>
                  )}
                </div>
              ) : (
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
                            {translateIssueStatus(r.status, lang)}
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
                              title:
                                lang === 'fr'
                                  ? `Signalement terrain (${r.id}) : ${r.description.slice(0, 72)}`.slice(
                                      0,
                                      160
                                    )
                                  : `Field Report (${r.id}): ${r.description.slice(0, 72)}`.slice(
                                      0,
                                      160
                                    ),
                              problem:
                                lang === 'fr'
                                  ? `Créée depuis le signalement terrain TreeSyt ${r.id}.\nAuteur : ${r.userName} (${r.organisationName})\nAppareil : ${r.platform} ${r.model} (OS ${r.osVersion}) · App v${r.appVersion}\n\nDescription :\n${r.description}`
                                  : `Promoted from TreeSyt field report ${r.id}.\nReporter: ${r.userName} (${r.organisationName})\nDevice: ${r.platform} ${r.model} (OS ${r.osVersion}) · App v${r.appVersion}\n\nDescription:\n${r.description}`,
                              team: 'Ops',
                              priority: 'Requester scored P2',
                              source: 'TreeSyt Field Issue',
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                        >
                          {lang === 'fr' ? 'Créer demande' : 'Promote'}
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
                                <span className="text-[var(--status-danger-text)]">
                                  ({lang === 'fr' ? 'manquant' : 'missing'})
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 3: NETWORK ERRORS */}
          {subTab === 'network' && (
            <div className="space-y-4">
              <div className="rounded-3xl surface-card p-5 space-y-3">
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  {lang === 'fr'
                    ? 'Fonctionnalités les plus touchées'
                    : 'Most Affected Features'}
                </h4>
                {report.topEndpoints.length === 0 ? (
                  <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    {lang === 'fr'
                      ? 'Aucune erreur de connexion enregistrée sur cette période.'
                      : 'No connection failures recorded in this time window.'}
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {report.topEndpoints.map((ep) => {
                    const plainArea = formatPlainServiceArea(ep.endpoint, lang);
                    const plainAreaEn = formatPlainServiceArea(ep.endpoint, 'en');
                    return (
                      <div
                        key={ep.key}
                        className="flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--text-primary)]">
                              {plainArea}
                            </span>
                            <span className="rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold badge-danger">
                              {ep.count} {lang === 'fr' ? 'échecs' : 'fails'}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {ep.sampleMessage}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>
                            {lang === 'fr' ? 'Codes :' : 'Codes:'}{' '}
                            {ep.errorCodes.join(', ')} &middot;{' '}
                            {ep.affectedUsers}{' '}
                            {lang === 'fr' ? 'agent(s)' : 'user(s)'}
                          </span>
                          {canPromote && (
                            <button
                              type="button"
                              onClick={() =>
                                onPromoteToRequest({
                                  title:
                                    lang === 'fr'
                                      ? `Corriger TreeSyt · ${plainArea} (${ep.errorCodes.join('/')})`.slice(
                                          0,
                                          160
                                        )
                                      : `Fix TreeSyt ${plainAreaEn} (${ep.errorCodes.join('/')})`.slice(
                                          0,
                                          160
                                        ),
                                  problem:
                                    lang === 'fr'
                                      ? `Les journaux de connexion mobile ont enregistré ${ep.count} échec(s) lors de « ${plainArea} » (code d’erreur ${ep.errorCodes.join(', ')}) touchant ${ep.affectedUsers} agent(s).\n\nExemple d’erreur : ${ep.sampleMessage}`
                                      : `Mobile connection logs recorded ${ep.count} failure(s) during ${plainAreaEn} (error code ${ep.errorCodes.join(', ')}) affecting ${ep.affectedUsers} user(s).\n\nSample error: ${ep.sampleMessage}`,
                                  team: 'Engineering',
                                  priority: 'Requester scored P1',
                                  source: 'TreeSyt Field Issue',
                                })
                              }
                              className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              {lang === 'fr' ? 'Créer demande →' : 'Promote →'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={netQuery}
                  onChange={(e) => setNetQuery(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? 'Rechercher par fonctionnalité, code d’erreur, message ou agent...'
                      : 'Search connection errors by feature, error code, message, or user...'
                  }
                  className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none"
                />
              </div>

              {filteredNetErrors.length === 0 ? (
                <div className="rounded-3xl surface-card px-6 py-10 text-center text-xs">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Aucune erreur de connexion ne correspond à votre recherche.'
                      : 'No connection errors match your search.'}
                  </p>
                  {netQuery.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => setNetQuery('')}
                      className="mt-3 rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                    >
                      {lang === 'fr'
                        ? 'Effacer la recherche'
                        : 'Clear search'}
                    </button>
                  )}
                </div>
              ) : (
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
                          {lang === 'fr' ? 'Erreur' : 'Error'} {n.errorCode}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatPlainServiceArea(n.normalizedEndpoint, lang)}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        {n.responseMessage ||
                          (lang === 'fr'
                            ? 'Aucun détail d’erreur capturé'
                            : 'No error details captured')}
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
                        {lang === 'fr' ? 'Voir le fichier' : 'View file'}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 4: STORAGE EVIDENCE */}
          {subTab === 'storage' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  {
                    label:
                      lang === 'fr'
                        ? 'Captures & images'
                        : 'Screenshots & Images',
                    stat: report.storageBreakdown.images,
                  },
                  {
                    label:
                      lang === 'fr'
                        ? 'Journaux de diagnostic'
                        : 'Diagnostic Logs',
                    stat: report.storageBreakdown.logs,
                  },
                  {
                    label: lang === 'fr' ? 'Audio / Vidéo' : 'Audio / Video',
                    stat: report.storageBreakdown.media,
                  },
                  {
                    label: lang === 'fr' ? 'Autres fichiers' : 'Other Files',
                    stat: report.storageBreakdown.other,
                  },
                ].map((box) => (
                  <div
                    key={box.label}
                    className="flex h-full flex-col justify-between rounded-2xl surface-card p-4"
                  >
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

                <div className="flex h-full flex-col justify-between rounded-2xl surface-card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {lang === 'fr' ? 'Envois incomplets' : 'Incomplete Uploads'}
                  </p>
                  <p className="mt-1 font-mono-tabular text-xl font-bold text-[var(--status-danger-text)]">
                    {report.storageBreakdown.missingRefs}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {report.storageBreakdown.bucketPrefixFileCount !== null
                      ? lang === 'fr'
                        ? `${report.storageBreakdown.bucketPrefixFileCount}+ fichiers stockés`
                        : `${report.storageBreakdown.bucketPrefixFileCount}+ files stored`
                      : lang === 'fr'
                        ? 'Fichiers vérifiés'
                        : 'Files checked'}
                  </p>
                </div>
              </div>

              {report.storageGallery.length === 0 ? (
                <div className="rounded-3xl surface-card px-6 py-10 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Aucune capture ni pièce jointe trouvée sur cette période.'
                    : 'No screenshots or attached files found in this time window.'}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {report.storageGallery.map((att) => (
                  <div
                    key={`${att.reportId}-${att.path}`}
                    className="rounded-3xl surface-card p-4 flex h-full flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-[10px] font-semibold text-[var(--text-muted)]">
                          {lang === 'fr' ? 'Rapport :' : 'Report:'}{' '}
                          {att.reportId}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            att.exists ? 'badge-success' : 'badge-danger'
                          }`}
                        >
                          {att.exists
                            ? translateAttachmentKind(att.kind, lang)
                            : lang === 'fr'
                              ? 'manquant'
                              : 'missing'}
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
                            alt={
                              lang === 'fr'
                                ? `Pièce jointe incident terrain ${att.path}`
                                : `Field issue attachment ${att.path}`
                            }
                            className="h-36 w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-center text-[11px] text-[var(--text-muted)]">
                          {att.exists
                            ? lang === 'fr'
                              ? `${att.contentType || 'Fichier joint'} · Cliquer pour voir`
                              : `${att.contentType || 'Attached file'} · Click to preview`
                            : lang === 'fr'
                              ? 'Le fichier n’a pas été téléversé'
                              : 'File was not uploaded'}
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
                          : lang === 'fr'
                            ? 'Taille inconnue'
                            : 'Unknown size'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLightboxAttachment(att)}
                        className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {lang === 'fr' ? 'Examiner' : 'Inspect'}
                      </button>
                    </div>
                  </div>
                ))}
                </div>
              )}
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
                  {lang === 'fr' ? 'Pièce jointe · Rapport' : 'Attached File · Report'}{' '}
                  {lightboxAttachment.reportId}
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
                aria-label={
                  lang === 'fr'
                    ? 'Fermer l’aperçu'
                    : 'Close attachment preview'
                }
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
                  alt={
                    lang === 'fr'
                      ? `Pièce jointe incident terrain ${lightboxAttachment.path}`
                      : `Field issue attachment ${lightboxAttachment.path}`
                  }
                  className="max-h-[60vh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
                {lightboxAttachment.exists ? (
                  <FileText className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                ) : (
                  <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--status-danger-text)]" />
                )}
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {lightboxAttachment.exists
                      ? lang === 'fr'
                        ? `Fichier vérifié (${lightboxAttachment.contentType || 'fichier'}, ${
                            lightboxAttachment.sizeBytes !== null
                              ? formatBytes(lightboxAttachment.sizeBytes)
                              : 'taille inconnue'
                          })`
                        : `File verified (${lightboxAttachment.contentType || 'artifact'}, ${
                            lightboxAttachment.sizeBytes !== null
                              ? formatBytes(lightboxAttachment.sizeBytes)
                              : 'size unknown'
                          })`
                      : lang === 'fr'
                        ? 'Cette pièce jointe est introuvable.'
                        : 'This attached file could not be found.'}
                  </p>
                  {!lightboxAttachment.url && lightboxAttachment.exists && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {isLive
                        ? lang === 'fr'
                          ? 'Ce fichier nécessite un accès administrateur direct pour l’aperçu.'
                          : 'This file requires direct admin access to preview.'
                        : lang === 'fr'
                          ? 'Connectez-vous pour prévisualiser les pièces jointes.'
                          : 'Sign in to preview attached files.'}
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
                    {lang === 'fr' ? 'Ouvrir dans un nouvel onglet' : 'Open in new tab'}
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
