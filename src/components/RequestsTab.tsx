'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { exportPortalWorkbook } from '@/domain/excelUtils';
import {
  getAlignmentTierExplanation,
  getConceptExplanation,
  getStatusExplanation,
} from '@/domain/explanations';
import {
  translatePriority,
  translateStatus,
  translateTeam,
} from '@/domain/i18n';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import {
  REQUEST_STATUSES,
  TEAMS,
  type AiSettings,
  type HistoryEntry,
  type PrdDocument,
  type RequestRecord,
  type RequestStatus,
  type RoadmapItem,
  type TeamName,
  type UnitImpactStatus,
  type VisionConfig,
} from '@/domain/types';
import { sanitizeCsvCell } from '@/domain/validation';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import type { ActivePersona } from '@/hooks/usePortalState';
import { GlossaryFooter } from './GlossaryFooter';
import { useLanguage } from './LanguageProvider';
import {
  DonutChart,
  RequestLifecycleDiagram,
  SegmentedPillSummaryGrid,
  StackedCapsuleChart,
  VITARA_CHART_GRADIENTS,
} from './PortalCharts';
import { RequestDetails } from './requests/RequestDetails';
import { RequestCards, RequestTable } from './requests/RequestList';
import {
  RequestToolbar,
  type OpSignal,
  type SortMode,
  type TimingFilter,
  type ViewMode,
} from './requests/RequestToolbar';

interface RequestsTabProps {
  requests: RequestRecord[];
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  vision: VisionConfig;
  aiSettings: AiSettings;
  persona: ActivePersona;
  isAdmin: boolean;
  isLive: boolean;
  canExportData?: boolean;
  openCount: number;
  needsUpdateCount: number;
  sandboxHistory: Record<string, HistoryEntry[]>;
  selectedRequestId: string | null;
  onSelectRequest: (id: string | null) => void;
  search: string;
  teamFilter: 'ALL' | string;
  timingFilter: TimingFilter;
  statusFilter: 'ALL' | RequestStatus;
  minAiScore: number;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (s: 'ALL' | RequestStatus) => void;
  onTeamFilterChange: (team: 'ALL' | string) => void;
  onTimingFilterChange: (timing: TimingFilter) => void;
  onMinAiScoreChange: (score: number) => void;
  onResetTopFilters: () => void;
  onOpenSubmitModal: () => void;
  requestedSignal?: {
    signal: 'needs_update' | 'unit_check';
    nonce: number;
  } | null;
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
  onDraftPrd: (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onShowToast?: (message: string, tone?: 'success' | 'error') => void;
  onError: (err: unknown) => void;
}

export function RequestsTab({
  requests,
  prds,
  roadmap,
  vision,
  aiSettings,
  persona,
  isAdmin,
  isLive,
  canExportData = true,
  openCount,
  needsUpdateCount,
  sandboxHistory,
  selectedRequestId,
  onSelectRequest,
  search,
  teamFilter,
  timingFilter,
  statusFilter,
  minAiScore,
  onSearchChange,
  onStatusFilterChange,
  onTeamFilterChange,
  onTimingFilterChange,
  onMinAiScoreChange,
  onResetTopFilters,
  onOpenSubmitModal,
  requestedSignal,
  onEdit,
  onDecline,
  onWithdraw,
  onToggleWatch,
  onRespondUnit,
  onRescore,
  onDraftPrd,
  onShowToast,
  onError,
}: RequestsTabProps) {
  const { lang, t, formatDate } = useLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showCharts, setShowCharts] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('updated');
  const [selectedSignals, setSelectedSignals] = useState<OpSignal[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<RequestStatus[]>([]);
  const [busyWatchId, setBusyWatchId] = useState<string | null>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!requestedSignal) return;
    setSelectedStatuses([]);
    setSelectedSignals([requestedSignal.signal]);
  }, [requestedSignal]);

  // Employees land on their own requests. This applies once per person and gives
  // way as soon as they search or filter, so duplicate checks cover everything.
  const defaultViewAppliedFor = useRef<string | null>(null);
  const showingDefaultMine = useRef(false);
  const hasOwnRequests = requests.some((r) => r.requesterUid === persona.uid);

  useEffect(() => {
    if (requests.length === 0 || defaultViewAppliedFor.current === persona.uid) {
      return;
    }
    const switchedPersona = defaultViewAppliedFor.current !== null;
    defaultViewAppliedFor.current = persona.uid;
    if (persona.role === 'employee' && hasOwnRequests && !requestedSignal) {
      showingDefaultMine.current = true;
      setSelectedSignals(['mine']);
    } else if (switchedPersona && showingDefaultMine.current) {
      showingDefaultMine.current = false;
      setSelectedSignals((prev) => prev.filter((s) => s !== 'mine'));
    }
  }, [requests.length, persona.uid, persona.role, hasOwnRequests, requestedSignal]);

  const hasTopFilter =
    search.trim().length > 0 ||
    teamFilter !== 'ALL' ||
    timingFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    minAiScore > 0;

  useEffect(() => {
    if (!hasTopFilter || !showingDefaultMine.current) return;
    showingDefaultMine.current = false;
    setSelectedSignals((prev) => prev.filter((s) => s !== 'mine'));
  }, [hasTopFilter]);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) ?? null,
    [requests, selectedRequestId]
  );

  // Sync Tier-2 status dropdown if user picks one
  const effectiveStatusSet = useMemo(() => {
    if (statusFilter !== 'ALL') return new Set<RequestStatus>([statusFilter]);
    if (selectedStatuses.length > 0) return new Set<RequestStatus>(selectedStatuses);
    return null;
  }, [statusFilter, selectedStatuses]);

  const needsUpdateMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeNeedsUpdate>>();
    const now = new Date();
    for (const r of requests) {
      map.set(r.id, computeNeedsUpdate(r, now, lang));
    }
    return map;
  }, [requests, lang]);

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
      if (needsUpdateMap.get(r.id)?.needed) needsUpdate += 1;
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
  }, [requests, persona, needsUpdateMap]);

  const statusSegments = useMemo(() => {
    const colors: Record<RequestStatus, { from: string; to: string }> = {
      Submitted: { from: '#475569', to: '#94a3b8' },
      'Under review': { from: '#d97706', to: '#fbbf24' },
      Backlog: { from: '#0284c7', to: '#7dd3fc' },
      Planned: { from: '#0f766e', to: '#2dd4bf' },
      'In progress': { from: '#65a30d', to: '#bef264' },
      Done: { from: '#15803d', to: '#4ade80' },
      Declined: { from: '#e11d48', to: '#fda4af' },
      Withdrawn: { from: '#57534e', to: '#a8a29e' },
    };
    return REQUEST_STATUSES.map((s) => ({
      key: s,
      label: translateStatus(s, lang),
      value: counts.byStatus[s] ?? 0,
      colorFrom: colors[s].from,
      colorTo: colors[s].to,
      hint: getStatusExplanation(s, lang).body,
    }));
  }, [counts, lang]);

  const teamColumns = useMemo(() => {
    return TEAMS.map((team) => {
      const teamReqs = requests.filter((r) => r.team === team);
      const open = teamReqs.filter(
        (r) => isOpenStatus(r.status) && !needsUpdateMap.get(r.id)?.needed
      ).length;
      const review = teamReqs.filter(
        (r) => needsUpdateMap.get(r.id)?.needed
      ).length;
      const done = teamReqs.filter((r) => r.status === 'Done').length;
      const shortMap: Record<string, string> = {
        Logistics: 'Logi',
        Finance: 'Fin',
        Ops: 'Ops',
        BD: 'BD',
        Conservation: 'Consv',
        'Product Committee': 'Prod',
        Engineering: 'Eng',
        Other: 'Other',
      };
      return {
        key: team,
        label: translateTeam(team, lang),
        shortLabel: shortMap[team] ?? team.slice(0, 5),
        values: { open, review, done },
        total: open + review + done,
        hint:
          lang === 'fr'
            ? `Cliquez pour filtrer les demandes de ${translateTeam(team, 'fr')}.`
            : `Click to filter requests owned by ${team}.`,
      };
    }).filter((c) => c.total > 0);
  }, [requests, needsUpdateMap, lang]);

  const tierSummaryCards = useMemo(() => {
    const tiers: Array<{
      tier: 'Strong' | 'Moderate' | 'Low' | 'Misaligned';
      label: string;
      hint: string;
    }> = [
      {
        tier: 'Strong',
        label: lang === 'fr' ? 'Alignement fort' : 'Strong Match',
        hint: getAlignmentTierExplanation('Strong', lang).body,
      },
      {
        tier: 'Moderate',
        label: lang === 'fr' ? 'Alignement modéré' : 'Moderate Match',
        hint: getAlignmentTierExplanation('Moderate', lang).body,
      },
      {
        tier: 'Low',
        label: lang === 'fr' ? 'Alignement faible' : 'Low Match',
        hint: getAlignmentTierExplanation('Low', lang).body,
      },
      {
        tier: 'Misaligned',
        label: lang === 'fr' ? 'À préciser' : 'Needs Clarity',
        hint: getAlignmentTierExplanation('Misaligned', lang).body,
      },
    ];
    const total = Math.max(1, requests.length);
    return tiers.map((item) => {
      const items = requests.filter(
        (r) => (r.aiAssessment?.alignmentTier ?? 'Misaligned') === item.tier
      );
      const committed = items.filter((r) => r.timingType === 'committed').length;
      const provisional = items.filter(
        (r) => r.timingType === 'provisional'
      ).length;
      const unestimated = items.filter(
        (r) => r.timingType === 'not_estimated'
      ).length;
      return {
        key: item.tier,
        title: item.label,
        subtitle:
          lang === 'fr'
            ? `${Math.round((items.length / total) * 100)} % des demandes`
            : `${Math.round((items.length / total) * 100)}% of all requests`,
        totalValue: items.length,
        hint: item.hint,
        segments: [
          {
            key: 'committed',
            label: lang === 'fr' ? 'Confirmée' : 'Committed',
            value: committed,
            colorFrom: VITARA_CHART_GRADIENTS[0].from,
            colorTo: VITARA_CHART_GRADIENTS[0].to,
          },
          {
            key: 'provisional',
            label: lang === 'fr' ? 'Estimée' : 'Estimated',
            value: provisional,
            colorFrom: VITARA_CHART_GRADIENTS[2].from,
            colorTo: VITARA_CHART_GRADIENTS[2].to,
          },
          {
            key: 'unestimated',
            label: lang === 'fr' ? 'Non estimée' : 'Unestimated',
            value: unestimated,
            colorFrom: VITARA_CHART_GRADIENTS[7].from,
            colorTo: VITARA_CHART_GRADIENTS[7].to,
          },
        ],
      };
    });
  }, [requests, lang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = requests.filter((r) => {
      if (effectiveStatusSet && !effectiveStatusSet.has(r.status)) return false;

      // PRD §3: Team filter matches BOTH requesting team AND impacted units
      if (
        teamFilter !== 'ALL' &&
        r.team !== teamFilter &&
        !r.impactedUnitNames.includes(teamFilter as TeamName)
      ) {
        return false;
      }

      if (timingFilter !== 'ALL' && r.timingType !== timingFilter) return false;

      if (minAiScore > 0 && (r.aiAssessment?.alignmentScore ?? 0) < minAiScore) {
        return false;
      }

      for (const sig of selectedSignals) {
        if (sig === 'needs_update' && !needsUpdateMap.get(r.id)?.needed)
          return false;
        if (sig === 'compliance' && !r.complianceCheck) return false;
        if (sig === 'watching' && !r.watchers.includes(persona.uid))
          return false;
        if (sig === 'mine' && r.requesterUid !== persona.uid) return false;
        if (sig === 'unit_check') {
          const pending =
            persona.role === 'unit_lead' && persona.unit
              ? r.impactedUnits.some(
                  (u) => u.unit === persona.unit && u.status === 'pending'
                )
              : r.impactedUnits.some((u) => u.status === 'pending');
          if (!pending || !isOpenStatus(r.status)) return false;
        }
      }

      if (q) {
        const hay =
          `${r.displayId} ${r.displayId.replace(/-/g, '')} ${r.title} ${r.requesterName} ${r.team} ${translateTeam(r.team, 'fr')} ${r.status} ${translateStatus(r.status, 'fr')} ${r.impactedUnitNames.join(' ')} ${r.impactedUnitNames.map((u) => translateTeam(u, 'fr')).join(' ')} ${r.problem}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'ai_score') {
        return (
          (b.aiAssessment?.alignmentScore ?? -1) -
          (a.aiAssessment?.alignmentScore ?? -1)
        );
      }
      if (sortBy === 'newest') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === 'needs_update') {
        const aNeed = needsUpdateMap.get(a.id)?.needed ? 1 : 0;
        const bNeed = needsUpdateMap.get(b.id)?.needed ? 1 : 0;
        if (aNeed !== bNeed) return bNeed - aNeed;
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [
    requests,
    effectiveStatusSet,
    teamFilter,
    timingFilter,
    minAiScore,
    selectedSignals,
    search,
    persona,
    sortBy,
    needsUpdateMap,
  ]);

  const hasActiveFilters =
    hasTopFilter ||
    selectedSignals.length > 0 ||
    selectedStatuses.length > 0;

  // "My requests" has its own switch, so it does not count as a filter to reset.
  const hasClearableFilters =
    hasTopFilter ||
    selectedStatuses.length > 0 ||
    selectedSignals.some((s) => s !== 'mine');

  const resetFilters = () => {
    onResetTopFilters();
    setSelectedSignals((prev) => prev.filter((s) => s === 'mine'));
    setSelectedStatuses([]);
  };

  const clearAllFilters = () => {
    resetFilters();
    setSelectedSignals([]);
  };

  const setMineOnly = (mineOnly: boolean) => {
    showingDefaultMine.current = false;
    setSelectedSignals((prev) => {
      const others = prev.filter((s) => s !== 'mine');
      return mineOnly ? [...others, 'mine'] : others;
    });
  };

  const toggleSignal = (sig: OpSignal) => {
    showingDefaultMine.current = false;
    setSelectedSignals((prev) =>
      prev.includes(sig) ? prev.filter((x) => x !== sig) : [...prev, sig]
    );
  };

  // When user chooses a specific status in Tier-2 dropdown, clear the multi-select
  useEffect(() => {
    if (statusFilter !== 'ALL') {
      setSelectedStatuses([]);
    }
  }, [statusFilter]);

  const toggleStatus = (s: RequestStatus) => {
    const base =
      statusFilter !== 'ALL' ? [statusFilter] : selectedStatuses;
    const next = base.includes(s)
      ? base.filter((x) => x !== s)
      : [...base, s];
    if (statusFilter !== 'ALL') {
      onStatusFilterChange('ALL');
    }
    setSelectedStatuses(next);
  };

  const safeToggleWatch = async (reqId: string) => {
    setBusyWatchId(reqId);
    try {
      await onToggleWatch(reqId);
    } catch (err) {
      onError(err);
    } finally {
      setBusyWatchId(null);
    }
  };

  const exportCsv = () => {
    const isFr = lang === 'fr';
    const headers = isFr
      ? [
          'ID',
          'Titre',
          'Équipe',
          'Priorité',
          'Problème',
          'Unités concernées',
          'Demandeur',
          'Statut',
          'Délai prévu',
          'Prochaine revue',
          'Score IA',
          'Dernière mise à jour',
        ]
      : [
          'ID',
          'Title',
          'Team',
          'Priority',
          'Problem',
          'Impacted Units',
          'Requester',
          'Status',
          'Timing',
          'Next Review',
          'AI Score',
          'Latest Update',
        ];
    const rows = filtered.map((r) =>
      [
        r.displayId,
        r.title,
        translateTeam(r.team, lang),
        translatePriority(r.priority, lang),
        r.problem,
        r.impactedUnitNames.map((u) => translateTeam(u, lang)).join('; '),
        r.requesterName,
        translateStatus(r.status, lang),
        r.timingType === 'not_estimated'
          ? isFr
            ? 'Non estimée'
            : 'Not estimated'
          : `${
              r.timingType === 'committed'
                ? isFr
                  ? 'Confirmée'
                  : 'Committed'
                : isFr
                  ? 'Estimation'
                  : 'Estimate'
            }: ${r.timingLabel ?? ''}`,
        r.nextReview ?? '',
        String(r.aiAssessment?.alignmentScore ?? ''),
        r.latestUpdate,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${[headers.map(sanitizeCsvCell).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isFr
      ? `vitara-demandes-${new Date().toISOString().slice(0, 10)}.csv`
      : `vitara-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    // Defer revocation for Safari download reliability
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const listProps = {
    requests: filtered,
    stalenessById: needsUpdateMap,
    personaUid: persona.uid,
    busyWatchId,
    onSelect: onSelectRequest,
    onToggleWatch: (id: string) => void safeToggleWatch(id),
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t('trackedRequests')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === 'fr'
              ? `${openCount} ouvertes, ${needsUpdateCount} à mettre à jour`
              : `${openCount} open, ${needsUpdateCount} needing an update`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canExportData && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-label={lang === 'fr' ? 'Exporter' : 'Export'}
                >
                  <Download />
                  <span className="hidden sm:inline">
                    {lang === 'fr' ? 'Exporter' : 'Export'}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={exportCsv}>CSV</DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    void exportPortalWorkbook(
                      filtered,
                      roadmap,
                      vision,
                      lang
                    ).catch(onError)
                  }
                >
                  {t('exportExcel')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button type="button" onClick={onOpenSubmitModal}>
            <Plus />
            {t('newRequest')}
          </Button>
        </div>
      </div>

      <RequestToolbar
        counts={counts}
        totalCount={requests.length}
        resultCount={filtered.length}
        search={search}
        onSearchChange={onSearchChange}
        teamFilter={teamFilter}
        onTeamFilterChange={onTeamFilterChange}
        activeStatuses={
          statusFilter !== 'ALL' ? [statusFilter] : selectedStatuses
        }
        onToggleStatus={toggleStatus}
        timingFilter={timingFilter}
        onTimingFilterChange={onTimingFilterChange}
        minAiScore={minAiScore}
        onMinAiScoreChange={onMinAiScoreChange}
        signals={selectedSignals}
        onToggleSignal={toggleSignal}
        onMineOnlyChange={setMineOnly}
        canClear={hasClearableFilters}
        onClear={resetFilters}
        sortBy={sortBy}
        onSortChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        showCharts={showCharts}
        onToggleCharts={() => setShowCharts((v) => !v)}
      />

      {showCharts && (
        <div className="space-y-4 animate-tab-enter">
          <RequestLifecycleDiagram
            total={requests.length}
            byStatus={counts.byStatus}
            unitCheckCount={counts.unitCheck}
            activeStatus={
              statusFilter !== 'ALL'
                ? statusFilter
                : selectedStatuses.length === 1
                  ? selectedStatuses[0]
                  : null
            }
            onSelectStatus={(s) =>
              onStatusFilterChange(statusFilter === s ? 'ALL' : s)
            }
            onSelectUnitCheck={() => toggleSignal('unit_check')}
          />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <DonutChart
                title={t('chartStatusTitle')}
                subtitle={t('chartStatusSub')}
                helpTitle={
                  lang === 'fr' ? 'Répartition par statut' : 'Status Breakdown'
                }
                helpText={
                  lang === 'fr'
                    ? 'Répartition de l’ensemble des demandes suivies selon leur étape actuelle.'
                    : 'Shows how all tracked requests are distributed across delivery stages.'
                }
                centerValue={requests.length}
                centerLabel={t('totalRequestsLabel')}
                segments={statusSegments}
                activeKey={statusFilter !== 'ALL' ? statusFilter : null}
                onSelectSegment={(k) => {
                  const st = k as RequestStatus;
                  onStatusFilterChange(statusFilter === st ? 'ALL' : st);
                }}
              />
            </div>

            <div className="xl:col-span-7">
              <StackedCapsuleChart
                title={t('chartTeamTitle')}
                subtitle={t('chartTeamSub')}
                helpTitle={
                  lang === 'fr'
                    ? 'Charge par équipe'
                    : 'Team Workload Overview'
                }
                helpText={
                  lang === 'fr'
                    ? 'Chaque colonne indique les demandes dans les temps, à revoir ou terminées. Cliquez pour filtrer.'
                    : "Each capsule column shows a team's request volume split into on-track open work, items needing an update, and completed requests. Click any column to filter."
                }
                series={[
                  {
                    key: 'open',
                    label: lang === 'fr' ? 'Dans les temps' : 'On-track open',
                    colorFrom: VITARA_CHART_GRADIENTS[1].from,
                    colorTo: VITARA_CHART_GRADIENTS[1].to,
                  },
                  {
                    key: 'review',
                    label: t('updateNeededBadge'),
                    colorFrom: VITARA_CHART_GRADIENTS[4].from,
                    colorTo: VITARA_CHART_GRADIENTS[4].to,
                  },
                  {
                    key: 'done',
                    label: translateStatus('Done', lang),
                    colorFrom: VITARA_CHART_GRADIENTS[0].from,
                    colorTo: VITARA_CHART_GRADIENTS[0].to,
                  },
                ]}
                columns={teamColumns}
                activeColumnKey={teamFilter !== 'ALL' ? teamFilter : null}
                onSelectColumn={(team) =>
                  onTeamFilterChange(teamFilter === team ? 'ALL' : team)
                }
              />
            </div>
          </div>

          <SegmentedPillSummaryGrid
            title={t('chartTierTitle')}
            subtitle={t('chartTierSub')}
            helpTitle={getConceptExplanation('ai_score', lang).title}
            helpText={getConceptExplanation('ai_score', lang).body}
            items={tierSummaryCards}
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-lg border px-6 py-14 text-center text-sm">
          <p className="font-medium">{t('emptyRequests')}</p>
          <p className="mt-1 text-muted-foreground">{t('emptyRequestsSub')}</p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={clearAllFilters}
              className="mt-4"
            >
              {t('clearAllFilters')}
            </Button>
          )}
        </div>
      ) : isDesktop && viewMode === 'table' ? (
        <RequestTable {...listProps} />
      ) : (
        <RequestCards {...listProps} />
      )}

      <GlossaryFooter />

      {selectedRequest && (
        <RequestDetails
          key={selectedRequest.id}
          request={selectedRequest}
          staleness={
            needsUpdateMap.get(selectedRequest.id) ??
            computeNeedsUpdate(selectedRequest, undefined, lang)
          }
          prds={prds}
          vision={vision}
          aiSettings={aiSettings}
          persona={persona}
          isAdmin={isAdmin}
          isLive={isLive}
          sandboxHistory={sandboxHistory[selectedRequest.id] ?? []}
          onClose={() => onSelectRequest(null)}
          onEdit={onEdit}
          onDecline={onDecline}
          onWithdraw={onWithdraw}
          onToggleWatch={onToggleWatch}
          onRespondUnit={onRespondUnit}
          onRescore={onRescore}
          onDraftPrd={onDraftPrd}
          onShowToast={onShowToast}
          onError={onError}
        />
      )}
    </div>
  );
}
