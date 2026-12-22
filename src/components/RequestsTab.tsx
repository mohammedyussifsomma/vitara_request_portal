'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellOff,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Flag,
  HelpCircle,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { exportPortalWorkbook } from '@/domain/excelUtils';
import {
  getAlignmentTierExplanation,
  getConceptExplanation,
  getSignalExplanation,
  getStatusExplanation,
  getTimingExplanation,
} from '@/domain/explanations';
import {
  formatHistoryChangeValue,
  formatHistoryFieldLabel,
  translatePriority,
  translateRole,
  translateStatus,
  translateTeam,
  translateTier,
} from '@/domain/i18n';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import {
  REQUEST_STATUSES,
  TEAMS,
  type AiSettings,
  type HistoryEntry,
  type PrdDocument,
  type RequestAttachmentImage,
  type RequestRecord,
  type RequestStatus,
  type RoadmapItem,
  type TeamName,
  type UnitImpactStatus,
  type VisionConfig,
} from '@/domain/types';
import { sanitizeCsvCell } from '@/domain/validation';
import type { ActivePersona } from '@/hooks/usePortalState';
import { fetchRequestAttachment, subscribeToHistory } from '@/lib/api';
import { copyTextToClipboard } from '@/lib/clipboard';
import { draftPrdWithFirebaseAi } from '@/lib/firebaseAi';
import { formatFileSize } from '@/lib/imageUpload';
import { GlossaryFooter } from './GlossaryFooter';
import { HelpTooltip, InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';
import { useReturnFocus } from './requests/RequestDialog';
import {
  DonutChart,
  RequestLifecycleDiagram,
  SegmentedPillSummaryGrid,
  StackedCapsuleChart,
  VITARA_CHART_GRADIENTS,
} from './PortalCharts';

interface RequestsTabProps {
  requests: RequestRecord[];
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  vision: VisionConfig;
  aiSettings: AiSettings;
  persona: ActivePersona;
  isAdmin: boolean;
  isLive: boolean;
  requestsReady?: boolean;
  canExportData?: boolean;
  openCount: number;
  needsUpdateCount: number;
  avgAlignment: number;
  sandboxHistory: Record<string, HistoryEntry[]>;
  sandboxAttachments?: Record<string, RequestAttachmentImage>;
  selectedRequestId: string | null;
  onSelectRequest: (id: string | null) => void;
  search: string;
  teamFilter: 'ALL' | string;
  timingFilter: 'ALL' | 'committed' | 'provisional' | 'not_estimated';
  statusFilter: 'ALL' | RequestStatus;
  minAiScore: number;
  onStatusFilterChange: (s: 'ALL' | RequestStatus) => void;
  onTeamFilterChange?: (team: 'ALL' | string) => void;
  onResetTopFilters: () => void;
  onOpenSubmitModal: () => void;
  requestedSignal?: {
    signal: 'needs_update' | 'unit_check';
    nonce: number;
  } | null;
  onOpenTutorial?: () => void;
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

const STATUS_DOT: Record<RequestStatus, string> = {
  Submitted: 'bg-slate-400',
  'Under review': 'bg-amber-500',
  Backlog: 'bg-teal-500',
  Planned: 'bg-emerald-500',
  'In progress': 'bg-lime-500',
  Done: 'bg-green-700',
  Declined: 'bg-rose-500',
  Withdrawn: 'bg-stone-400',
};

type OpSignal =
  | 'needs_update'
  | 'unit_check'
  | 'compliance'
  | 'watching'
  | 'mine';

type SortMode = 'updated' | 'ai_score' | 'newest' | 'needs_update';

function scoreBadgeClass(score: number): string {
  if (score >= 75) return 'badge-success';
  if (score >= 52) return 'badge-info';
  if (score >= 30) return 'badge-warning';
  return 'badge-danger';
}

function hashTintIndex(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) {
    sum = (sum + id.charCodeAt(i) * (i + 1)) % 6;
  }
  return sum;
}

function DetailsDialogShell({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={returnFocus}
        className="max-h-[90dvh] w-full max-w-4xl grid-cols-[minmax(0,1fr)] overflow-y-auto rounded-3xl border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] sm:max-w-4xl sm:p-6"
      >
        {children}
      </DialogContent>
    </Dialog>
  );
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
  requestsReady = true,
  canExportData = true,
  openCount,
  needsUpdateCount,
  avgAlignment,
  sandboxHistory,
  sandboxAttachments = {},
  selectedRequestId,
  onSelectRequest,
  search,
  teamFilter,
  timingFilter,
  statusFilter,
  minAiScore,
  onStatusFilterChange,
  onTeamFilterChange,
  onResetTopFilters,
  onOpenSubmitModal,
  requestedSignal,
  onOpenTutorial,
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
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [showCharts, setShowCharts] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('updated');
  const [selectedSignals, setSelectedSignals] = useState<OpSignal[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<RequestStatus[]>([]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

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
  const hasTopFilter =
    search.trim().length > 0 ||
    teamFilter !== 'ALL' ||
    timingFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    minAiScore > 0;

  useEffect(() => {
    if (
      !requestsReady ||
      requests.length === 0 ||
      defaultViewAppliedFor.current === persona.uid
    ) {
      return;
    }
    const switchedPersona = defaultViewAppliedFor.current !== null;
    defaultViewAppliedFor.current = persona.uid;
    if (
      persona.role === 'employee' &&
      hasOwnRequests &&
      !requestedSignal &&
      !hasTopFilter
    ) {
      showingDefaultMine.current = true;
      setSelectedSignals(['mine']);
    } else if (switchedPersona && showingDefaultMine.current) {
      showingDefaultMine.current = false;
      setSelectedSignals((prev) => prev.filter((s) => s !== 'mine'));
    }
  }, [
    requestsReady,
    requests.length,
    persona.uid,
    persona.role,
    hasOwnRequests,
    requestedSignal,
    hasTopFilter,
  ]);

  useEffect(() => {
    if (!hasTopFilter || !showingDefaultMine.current) return;
    showingDefaultMine.current = false;
    setSelectedSignals((prev) => prev.filter((s) => s !== 'mine'));
  }, [hasTopFilter]);

  const [liveHistory, setLiveHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [liveAttachment, setLiveAttachment] =
    useState<RequestAttachmentImage | null>(null);
  const [attachmentLoading, setAttachmentLoading] = useState(false);
  const [imageExpanded, setImageExpanded] = useState(false);
  const [unitNoteDraft, setUnitNoteDraft] = useState<Record<string, string>>(
    {}
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedRequestId, setCopiedRequestId] = useState<string | null>(null);

  useEffect(() => {
    setCopiedRequestId(null);
    setImageExpanded(false);
  }, [selectedRequestId]);

  const handleCopyRequestLink = async (req: RequestRecord) => {
    const shareUrl = `${window.location.origin}/?req=${encodeURIComponent(req.displayId)}`;
    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      setCopiedRequestId(req.id);
      onShowToast?.('Request link copied to clipboard.');
      window.setTimeout(() => {
        setCopiedRequestId((prev) => (prev === req.id ? null : prev));
      }, 2200);
    } else {
      onShowToast?.('Could not copy link.', 'error');
    }
  };

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) ?? null,
    [requests, selectedRequestId]
  );

  // Load optional image attachment on demand when opening a request's Details dialog
  const selectedHasAttachment = Boolean(selectedRequest?.attachment);
  useEffect(() => {
    if (!selectedRequestId || !selectedHasAttachment) {
      setLiveAttachment(null);
      setAttachmentLoading(false);
      return;
    }
    if (!isLive) {
      setLiveAttachment(sandboxAttachments[selectedRequestId] ?? null);
      setAttachmentLoading(false);
      return;
    }
    let cancelled = false;
    setAttachmentLoading(true);
    setLiveAttachment(null);
    void fetchRequestAttachment(selectedRequestId)
      .then((img) => {
        if (!cancelled) {
          setLiveAttachment(img);
          setAttachmentLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLiveAttachment(null);
          setAttachmentLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRequestId, selectedHasAttachment, isLive, sandboxAttachments]);

  // Sync Tier-2 status dropdown if user picks one
  const effectiveStatusSet = useMemo(() => {
    if (statusFilter !== 'ALL') return new Set<RequestStatus>([statusFilter]);
    if (selectedStatuses.length > 0) return new Set<RequestStatus>(selectedStatuses);
    return null;
  }, [statusFilter, selectedStatuses]);

  useEffect(() => {
    if (!selectedRequest || !isLive) {
      setLiveHistory([]);
      return;
    }
    setHistoryLoading(true);
    const unsub = subscribeToHistory(
      selectedRequest.id,
      (entries) => {
        setLiveHistory(entries);
        setHistoryLoading(false);
      },
      (msg) => {
        setHistoryLoading(false);
        onError(msg);
      }
    );
    return () => unsub();
  }, [selectedRequest, isLive, onError]);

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
          `${r.displayId} ${r.displayId.replace(/-/g, '')} ${r.displayId.replace(/-/g, ' ')} ${r.title} ${r.requesterName} ${r.team} ${translateTeam(r.team, 'fr')} ${r.status} ${translateStatus(r.status, 'fr')} ${r.impactedUnitNames.join(' ')} ${r.impactedUnitNames.map((u) => translateTeam(u, 'fr')).join(' ')} ${r.problem}`.toLowerCase();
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

  const clearAllFilters = () => {
    onResetTopFilters();
    setSelectedSignals([]);
    setSelectedStatuses([]);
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

  // When user chooses a specific status in Tier-2 dropdown, clear multi-select sidebar overrides
  useEffect(() => {
    if (statusFilter !== 'ALL') {
      setSelectedStatuses([]);
    }
  }, [statusFilter]);

  const toggleSidebarStatus = (s: RequestStatus) => {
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
    setBusyAction(`watch-${reqId}`);
    try {
      await onToggleWatch(reqId);
    } catch (err) {
      onError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const safeRescore = async (reqId: string) => {
    setBusyAction(`ai-${reqId}`);
    try {
      await onRescore(reqId);
    } catch (err) {
      onError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const safeRespondUnit = async (input: {
    requestId: string;
    unit: TeamName;
    decision: Exclude<UnitImpactStatus, 'pending'>;
    note: string | null;
  }) => {
    const key = `unit-${input.requestId}-${input.unit}`;
    setBusyAction(key);
    try {
      await onRespondUnit(input);
      setUnitNoteDraft((d) => ({
        ...d,
        [`${input.requestId}-${input.unit}`]: '',
      }));
    } catch (err) {
      onError(err);
    } finally {
      setBusyAction(null);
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

  const detailHistory = selectedRequest
    ? isLive
      ? liveHistory
      : sandboxHistory[selectedRequest.id] ?? []
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* LEFT SIDEBAR: Dark Pine Geometric CTA Card + Checkbox Filters (Reference Layout) */}
        <aside className="w-full shrink-0 space-y-5 lg:w-64">
          {/* Dark Pine Geometric CTA Card */}
          <div
            className="relative overflow-hidden rounded-3xl p-5 shadow-md"
            style={{
              backgroundColor: 'var(--cta-bg)',
              backgroundImage:
                'linear-gradient(155deg, var(--cta-bg) 0%, var(--cta-bg-2) 100%)',
              color: 'var(--cta-text)',
            }}
          >
            {/* Geometric botanical contour arcs */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
              viewBox="0 0 260 240"
              fill="none"
            >
              <circle
                cx="220"
                cy="30"
                r="105"
                stroke="#86efac"
                strokeWidth="1.2"
              />
              <circle
                cx="220"
                cy="30"
                r="145"
                stroke="#86efac"
                strokeWidth="1"
              />
              <circle
                cx="40"
                cy="210"
                r="95"
                stroke="#86efac"
                strokeWidth="1.2"
              />
              <line
                x1="130"
                y1="0"
                x2="130"
                y2="240"
                stroke="#86efac"
                strokeWidth="0.7"
              />
            </svg>

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <img
                  src="/brand/vitara-v-light.png"
                  alt="Vitara V"
                  className="h-7 w-auto"
                />
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold"
                  style={{
                    backgroundColor: 'rgba(82, 229, 143, 0.16)',
                    color: 'var(--cta-btn-bg)',
                  }}
                >
                  {lang === 'fr'
                    ? `Moy. IA ${avgAlignment}/100`
                    : `AI Avg ${avgAlignment}/100`}
                </span>
              </div>

              <div>
                <h2 className="font-serif-editorial text-xl font-medium leading-snug">
                  {t('sidebarHeadline')}
                </h2>
                <p
                  className="mt-1.5 text-xs leading-relaxed"
                  style={{ color: 'var(--cta-muted)' }}
                >
                  {lang === 'fr'
                    ? `${openCount} ouvertes · ${needsUpdateCount} à actualiser`
                    : `${openCount} open · ${needsUpdateCount} needing timing review`}
                </p>
              </div>

              <Button
                type="button"
                onClick={onOpenSubmitModal}
                className="flex h-auto w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold transition-transform hover:scale-[1.01] hover:opacity-95 btn-tactile"
                style={{
                  backgroundColor: 'var(--cta-btn-bg)',
                  color: 'var(--cta-btn-text)',
                }}
              >
                <Plus className="h-4 w-4" />
                {t('submitNewRequest')}
              </Button>

              {onOpenTutorial && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onOpenTutorial}
                  className="hidden h-auto w-full items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-[11px] font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white lg:flex"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[#52e58f]" />
                  {t('takeTour')}
                </Button>
              )}
            </div>
          </div>

          {/* Filters Panel (Collapsible on mobile to keep 390px ergonomic) */}
          <div className="rounded-3xl surface-card p-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className="flex flex-1 items-center justify-between text-left lg:cursor-default"
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {t('filters')}
                </span>
                <span className="text-[var(--text-muted)] lg:hidden">
                  {mobileFiltersOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </span>
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="ml-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  {t('reset')}
                </button>
              )}
            </div>

            <div
              className={`mt-4 space-y-5 ${
                mobileFiltersOpen ? 'block' : 'hidden lg:block'
              }`}
            >
              {/* Operational Signals Checkboxes */}
              <div>
                <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t('opSignals')}
                </div>
                <div className="space-y-2">
                  {(
                    [
                      {
                        key: 'needs_update',
                        label: t('sigNeedsUpdate'),
                        count: counts.needsUpdate,
                      },
                      {
                        key: 'unit_check',
                        label: t('sigUnitCheck'),
                        count: counts.unitCheck,
                      },
                      {
                        key: 'compliance',
                        label: t('sigCompliance'),
                        count: counts.compliance,
                      },
                      {
                        key: 'watching',
                        label: t('sigWatching'),
                        count: counts.watching,
                      },
                      {
                        key: 'mine',
                        label: t('sigMine'),
                        count: counts.mine,
                      },
                    ] as Array<{ key: OpSignal; label: string; count: number }>
                  ).map((item) => {
                    const checked = selectedSignals.includes(item.key);
                    const sigExp = getSignalExplanation(item.key, lang);
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <label
                          htmlFor={`sig-filter-${item.key}`}
                          className="flex min-w-0 flex-1 items-center gap-2.5 cursor-pointer"
                        >
                          <Checkbox
                            id={`sig-filter-${item.key}`}
                            checked={checked}
                            onCheckedChange={() => toggleSignal(item.key)}
                            className="shrink-0 cursor-pointer"
                          />
                          <span
                            className={`truncate ${
                              checked
                                ? 'font-semibold text-[var(--text-primary)]'
                                : ''
                            }`}
                          >
                            {item.label}
                          </span>
                        </label>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <InfoHint
                            title={sigExp.title}
                            content={sigExp.body}
                            placement="right"
                          />
                          <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            {item.count}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Request Status Checkboxes */}
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t('lifecycleStatus')}
                </div>
                <div className="space-y-2">
                  {REQUEST_STATUSES.map((s) => {
                    const checked =
                      statusFilter === s || selectedStatuses.includes(s);
                    const statusExp = getStatusExplanation(s, lang);
                    return (
                      <div
                        key={s}
                        className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <label
                          htmlFor={`status-filter-${s}`}
                          className="flex min-w-0 flex-1 items-center gap-2.5 cursor-pointer"
                        >
                          <Checkbox
                            id={`status-filter-${s}`}
                            checked={checked}
                            onCheckedChange={() => toggleSidebarStatus(s)}
                            className="shrink-0 cursor-pointer"
                          />
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[s]}`}
                          />
                          <span
                            className={`truncate ${
                              checked
                                ? 'font-semibold text-[var(--text-primary)]'
                                : ''
                            }`}
                          >
                            {translateStatus(s, lang)}
                          </span>
                        </label>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <InfoHint
                            title={statusExp.title}
                            content={statusExp.body}
                            placement="right"
                          />
                          <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            {counts.byStatus[s] ?? 0}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* RIGHT WORKSPACE: Header Bar + 3-Column Pastel Green Cards Grid OR Table View */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* Header Row: Title + Count Pill + View Toggle + Sort + Export */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="font-serif-editorial text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {t('trackedRequests')}
              </h1>
              <Badge
                variant="outline"
                className="rounded-full border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-0.5 font-mono-tabular text-xs font-semibold text-[var(--text-primary)]"
              >
                {filtered.length}
              </Badge>
            </div>

            <div className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
              {[
                { mineOnly: true, label: t('sigMine'), count: counts.mine },
                {
                  mineOnly: false,
                  label: t('allRequests'),
                  count: requests.length,
                },
              ].map((view) => {
                const active =
                  selectedSignals.includes('mine') === view.mineOnly;
                return (
                  <button
                    key={view.label}
                    type="button"
                    onClick={() => setMineOnly(view.mineOnly)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold btn-tactile cursor-pointer ${
                      active
                        ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {view.label}
                    <span className="font-mono-tabular text-[11px] opacity-75">
                      {view.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Charts & Diagrams Toggle */}
              <HelpTooltip
                title={getConceptExplanation('charts_insights', lang).title}
                content={getConceptExplanation('charts_insights', lang).body}
                placement="bottom"
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCharts((v) => !v)}
                  aria-pressed={showCharts}
                  className={`h-auto rounded-full px-3 py-1.5 text-xs font-semibold shadow-none btn-tactile ${
                    showCharts
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  {t('chartsToggle')}
                </Button>
              </HelpTooltip>

              {/* Cards / Table Switcher */}
              <div className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold btn-tactile cursor-pointer ${
                    viewMode === 'cards'
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {t('cardsView')}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold btn-tactile cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  {t('tableView')}
                </button>
              </div>

              {/* Sort Dropdown */}
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs">
                <span className="text-[var(--text-muted)]">{t('sortBy')}</span>
                <select
                  aria-label={
                    lang === 'fr' ? 'Trier les demandes' : 'Sort requests'
                  }
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortMode)}
                  className="bg-transparent font-semibold text-[var(--text-primary)] outline-none cursor-pointer"
                >
                  <option
                    value="updated"
                    className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    {t('sortUpdated')}
                  </option>
                  <option
                    value="ai_score"
                    className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    {t('sortAiScore')}
                  </option>
                  <option
                    value="newest"
                    className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    {t('sortNewest')}
                  </option>
                  <option
                    value="needs_update"
                    className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    {t('sortNeedsUpdate')}
                  </option>
                </select>
              </div>

              {canExportData && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={exportCsv}
                    className="h-auto rounded-full border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-none hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('exportCsv')}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void exportPortalWorkbook(
                        filtered,
                        roadmap,
                        vision,
                        lang
                      ).catch(onError)
                    }
                    className="h-auto rounded-full border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] shadow-none hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('exportExcel')}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Interactive Charts & Diagrams Panel */}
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
                      onTeamFilterChange?.(teamFilter === team ? 'ALL' : team)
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

          {/* Empty State with Clear All Filters CTA */}
          {filtered.length === 0 ? (
            <div className="rounded-3xl surface-card px-6 py-14 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {t('emptyRequests')}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {t('emptyRequestsSub')}
              </p>
              {hasActiveFilters && (
                <Button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-4 h-auto rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:bg-[var(--pill-active-bg)] hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t('clearAllFilters')}
                </Button>
              )}
            </div>
          ) : viewMode === 'cards' ? (
            /* 3-COLUMN PASTEL GREEN CARD GRID (Reference Layout) */
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((req) => {
                const staleness =
                  needsUpdateMap.get(req.id) ??
                  computeNeedsUpdate(req, undefined, lang);
                const isWatching = req.watchers.includes(persona.uid);
                const tintVar = `var(--card-tint-${hashTintIndex(req.id)})`;
                const pendingUnits = req.impactedUnits.filter(
                  (u) => u.status === 'pending'
                ).length;

                return (
                  <article
                    key={req.id}
                    data-request-id={req.displayId}
                    className="flex h-full flex-col justify-between rounded-3xl surface-card p-1.5 shadow-sm card-interactive"
                  >
                    {/* Tinted Green-Family Pastel Upper Body */}
                    <div
                      className="flex flex-1 flex-col justify-between rounded-[20px] p-4"
                      style={{ backgroundColor: tintVar }}
                    >
                      <div>
                        {/* Card Top Row: Date + ID Pill & Bookmark Watch Icon */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-xs">
                            <span>{formatDate(req.createdAt)}</span>
                            <span className="text-[var(--text-muted)]">·</span>
                            <span className="font-mono-tabular text-[var(--accent)]">
                              {req.displayId}
                            </span>
                          </span>

                          <HelpTooltip
                            title={
                              getConceptExplanation('watch_button', lang).title
                            }
                            content={
                              getConceptExplanation('watch_button', lang).body
                            }
                            placement="left"
                          >
                            <button
                              type="button"
                              disabled={busyAction === `watch-${req.id}`}
                              aria-label={
                                isWatching
                                  ? lang === 'fr'
                                    ? `Ne plus suivre ${req.displayId}`
                                    : `Stop watching ${req.displayId}`
                                  : lang === 'fr'
                                    ? `Suivre ${req.displayId}`
                                    : `Watch ${req.displayId}`
                              }
                              onClick={() => void safeToggleWatch(req.id)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs transition-transform hover:scale-105 btn-tactile disabled:opacity-50 cursor-pointer"
                            >
                              <Bookmark
                                className="h-3.5 w-3.5"
                                fill={isWatching ? 'currentColor' : 'none'}
                              />
                            </button>
                          </HelpTooltip>
                        </div>

                        {/* Middle Row: Team Eyebrow + Title + Circular AI Score Badge */}
                        <div className="mt-4 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[var(--text-secondary)]">
                              {translateTeam(req.team, lang)} · {req.requesterName}
                            </div>
                            <h2
                              onClick={() => onSelectRequest(req.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSelectRequest(req.id);
                                }
                              }}
                              tabIndex={0}
                              role="button"
                              className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-[var(--text-primary)] hover:underline cursor-pointer"
                            >
                              {req.title}
                            </h2>
                          </div>

                          {req.aiAssessment && (
                            <HelpTooltip
                              title={
                                lang === 'fr'
                                  ? `Score IA : ${req.aiAssessment.alignmentScore}/100 (${translateTier(req.aiAssessment.alignmentTier, 'fr')})`
                                  : `AI Score: ${req.aiAssessment.alignmentScore}/100 (${translateTier(req.aiAssessment.alignmentTier, 'en')})`
                              }
                              content={
                                getAlignmentTierExplanation(
                                  req.aiAssessment.alignmentTier,
                                  lang
                                ).body
                              }
                              placement="left"
                            >
                              <div
                                className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-full font-mono-tabular shadow-xs ${scoreBadgeClass(
                                  req.aiAssessment.alignmentScore
                                )}`}
                              >
                                <span className="text-xs font-bold leading-none">
                                  {req.aiAssessment.alignmentScore}
                                </span>
                                <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wider opacity-80">
                                  {lang === 'fr' ? 'IA' : 'AI'}
                                </span>
                              </div>
                            </HelpTooltip>
                          )}
                        </div>
                      </div>

                      {/* Pill Tags Row */}
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        <HelpTooltip
                          title={getStatusExplanation(req.status, lang).title}
                          content={getStatusExplanation(req.status, lang).body}
                          placement="top"
                          align="start"
                        >
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-tag-border)] bg-[var(--card-tag-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[req.status]}`}
                            />
                            {translateStatus(req.status, lang)}
                          </span>
                        </HelpTooltip>

                        <span className="rounded-full border border-[var(--card-tag-border)] bg-[var(--card-tag-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                          {translatePriority(req.priority, lang)}
                        </span>

                        {staleness.needed && (
                          <HelpTooltip
                            title={
                              getSignalExplanation('needs_update', lang).title
                            }
                            content={
                              staleness.reason ??
                              getSignalExplanation('needs_update', lang).body
                            }
                            placement="top"
                          >
                            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-warning">
                              {t('updateNeededBadge')}
                            </span>
                          </HelpTooltip>
                        )}

                        {req.complianceCheck && (
                          <HelpTooltip
                            title={
                              getSignalExplanation('compliance', lang).title
                            }
                            content={
                              req.complianceNote ??
                              getSignalExplanation('compliance', lang).body
                            }
                            placement="top"
                          >
                            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-danger">
                              {t('complianceBadge')}
                            </span>
                          </HelpTooltip>
                        )}

                        {pendingUnits > 0 && isOpenStatus(req.status) && (
                          <HelpTooltip
                            title={
                              getConceptExplanation('unit_impact', lang).title
                            }
                            content={
                              getConceptExplanation('unit_impact', lang).body
                            }
                            placement="top"
                          >
                            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-info">
                              {lang === 'fr'
                                ? `${pendingUnits} validation${pendingUnits > 1 ? 's' : ''}`
                                : `${pendingUnits} unit check${pendingUnits > 1 ? 's' : ''}`}
                            </span>
                          </HelpTooltip>
                        )}

                        {req.attachment && (
                          <span
                            title={req.attachment.fileName}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--card-tag-border)] bg-[var(--card-tag-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                          >
                            <ImageIcon className="h-3 w-3 text-[var(--accent)]" />
                            {lang === 'fr' ? 'Image' : 'Image'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Clean Surface Footer: Honest Timing + Details Pill Button */}
                    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                      <HelpTooltip
                        title={getTimingExplanation(req.timingType, lang).title}
                        content={
                          getTimingExplanation(req.timingType, lang).body
                        }
                        placement="top"
                        align="start"
                        className="min-w-0 flex-1"
                      >
                        <div className="min-w-0">
                          {req.timingType === 'committed' ? (
                            <span className="inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold badge-success">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {t('committedPrefix')} {req.timingLabel}
                              </span>
                            </span>
                          ) : req.timingType === 'provisional' ? (
                            <span className="inline-block max-w-full truncate rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                              {t('estimatePrefix')} {req.timingLabel}
                            </span>
                          ) : (
                            <span className="inline-block max-w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                              {t('notEstimated')}
                            </span>
                          )}
                          <div className="mt-1 truncate text-[11px] text-[var(--text-muted)]">
                            {req.timingType === 'not_estimated' && req.nextReview
                              ? `${t('reviewPrefix')} ${req.nextReview}`
                              : `${t('updatedPrefix')} ${formatDate(req.latestUpdateAt)}`}
                          </div>
                        </div>
                      </HelpTooltip>

                      <Button
                        type="button"
                        onClick={() => onSelectRequest(req.id)}
                        className="h-auto shrink-0 rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] transition-opacity hover:bg-[var(--pill-active-bg)] hover:opacity-90 btn-tactile"
                      >
                        {t('details')}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* TABLE VIEW (shadcn/ui Table, keyboard accessible, power-user scannable) */
            <div className="overflow-hidden rounded-3xl surface-card">
              <Table className="text-left text-sm">
                <TableHeader>
                  <TableRow className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:bg-transparent">
                    <TableHead className="w-24 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      ID
                    </TableHead>
                    <TableHead className="min-w-[240px] px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Demande' : 'Request'}
                    </TableHead>
                    <TableHead className="w-40 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Statut' : 'Status'}
                    </TableHead>
                    <TableHead className="w-52 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Délai prévu' : 'When to expect it'}
                    </TableHead>
                    <TableHead className="w-28 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Score IA' : 'AI Score'}
                    </TableHead>
                    <TableHead className="w-28 px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Action' : 'Action'}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[var(--border-subtle)]">
                  {filtered.map((req) => {
                    const staleness =
                      needsUpdateMap.get(req.id) ??
                      computeNeedsUpdate(req, undefined, lang);
                    const isWatching = req.watchers.includes(persona.uid);
                    return (
                      <TableRow
                        key={req.id}
                        data-request-id={req.displayId}
                        tabIndex={0}
                        onClick={() => onSelectRequest(req.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectRequest(req.id);
                          }
                        }}
                        className="cursor-pointer border-[var(--border-subtle)] transition-colors hover:bg-[var(--bg-elevated)] focus:bg-[var(--bg-elevated)] focus:outline-none"
                      >
                        <TableCell className="px-4 py-3.5 align-middle font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                          {req.displayId}
                        </TableCell>
                        <TableCell className="px-4 py-3.5 align-middle whitespace-normal">
                          <div className="font-semibold leading-snug text-[var(--text-primary)]">
                            {req.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                            <span>{req.requesterName}</span>
                            <span>·</span>
                            <span>{formatDate(req.createdAt)}</span>
                            <span>·</span>
                            <span className="font-medium text-[var(--text-secondary)]">
                              {translateTeam(req.team, lang)}
                            </span>
                            {isWatching && (
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                                · <Bell className="h-3 w-3" />{' '}
                                {lang === 'fr' ? 'Suivie' : 'Watching'}
                              </span>
                            )}
                            {req.attachment && (
                              <span
                                title={req.attachment.fileName}
                                className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]"
                              >
                                · <ImageIcon className="h-3 w-3 text-[var(--accent)]" />{' '}
                                {lang === 'fr' ? 'Image' : 'Image'}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-3.5 align-middle whitespace-normal">
                          <div className="flex flex-col items-start gap-1.5">
                            <Badge
                              variant="outline"
                              className="rounded-full border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]"
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${STATUS_DOT[req.status]}`}
                              />
                              {translateStatus(req.status, lang)}
                            </Badge>
                            {staleness.needed && (
                              <Badge
                                variant="warning"
                                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              >
                                {t('updateNeededBadge')}
                              </Badge>
                            )}
                            {req.complianceCheck && (
                              <Badge
                                variant="danger"
                                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              >
                                {t('complianceBadge')}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-3.5 align-middle whitespace-normal">
                          {req.timingType === 'committed' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold badge-success">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              {t('committedPrefix')} {req.timingLabel}
                            </span>
                          ) : req.timingType === 'provisional' ? (
                            <span className="inline-block rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]">
                              {t('estimatePrefix')} {req.timingLabel}
                            </span>
                          ) : (
                            <div>
                              <span className="inline-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
                                {t('notEstimated')}
                              </span>
                              {req.nextReview && (
                                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                                  {t('reviewPrefix')} {req.nextReview}
                                </div>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-3.5 align-middle">
                          {req.aiAssessment && (
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 font-mono-tabular text-xs font-semibold ${scoreBadgeClass(
                                req.aiAssessment.alignmentScore
                              )}`}
                            >
                              {req.aiAssessment.alignmentScore}/100
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-3.5 align-middle text-right">
                          <Button
                            type="button"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectRequest(req.id);
                            }}
                            className="h-auto rounded-full bg-[var(--pill-active-bg)] px-3.5 py-1 text-xs font-semibold text-[var(--pill-active-text)] hover:bg-[var(--pill-active-bg)] hover:opacity-90"
                          >
                            {t('details')}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <GlossaryFooter />
        </div>
      </div>

      {/* ACCESSIBLE SHADCN/UI REQUEST DETAILS DIALOG */}
      {selectedRequest && (
        <DetailsDialogShell onClose={() => onSelectRequest(null)}>
          {(() => {
            const req = selectedRequest;
            const staleness =
              needsUpdateMap.get(req.id) ??
              computeNeedsUpdate(req, undefined, lang);
            const isWatching = req.watchers.includes(persona.uid);
            const isOpen = isOpenStatus(req.status);
            // Allow owner OR Product Admin (for Google Form / Google Chat submissions, M6) to withdraw open requests
            const canWithdraw =
              isOpen &&
              (req.requesterUid === persona.uid ||
                (isAdmin &&
                  (req.requesterUid === 'google-form-intake' ||
                    req.requesterUid === 'google-chat-intake' ||
                    req.source === 'Google Form' ||
                    req.source === 'Google Chat')));
            // Hide Update request on Withdrawn rows (HIGH-4)
            const canAdminUpdate = isAdmin && req.status !== 'Withdrawn';
            const linkedPrdRecords =
              req.visibility === 'restricted'
                ? []
                : prds.filter(
                    (p) =>
                      req.linkedPrdIds.includes(p.id) ||
                      p.linkedRequestIds.includes(req.id)
                  );

            return (
              <div className="space-y-5">
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full px-2.5 py-0.5 font-mono-tabular font-bold badge-accent">
                        {req.displayId}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-semibold text-[var(--text-primary)]">
                        <span
                          className={`h-2 w-2 rounded-full ${STATUS_DOT[req.status]}`}
                        />
                        {translateStatus(req.status, lang)}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        {translateTeam(req.team, lang)} ·{' '}
                        {formatDate(req.createdAt)}
                      </span>
                      {req.visibility === 'restricted' && (
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-warning">
                          {lang === 'fr' ? 'Restreinte' : 'Restricted'}
                        </span>
                      )}
                    </div>
                    <DialogTitle
                      id="request-detail-title"
                      className="mt-2 font-serif-editorial text-xl font-medium leading-snug text-[var(--text-primary)] sm:text-2xl"
                    >
                      {req.title}
                    </DialogTitle>
                  </div>

                  <DialogClose asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={
                        lang === 'fr'
                          ? 'Fermer les détails de la demande'
                          : 'Close request details'
                      }
                      className="rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-5 w-5" />
                    </Button>
                  </DialogClose>
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction === `watch-${req.id}`}
                    onClick={() => void safeToggleWatch(req.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      isWatching
                        ? 'badge-accent'
                        : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    }`}
                  >
                    {isWatching ? (
                      <>
                        <BellOff className="h-3.5 w-3.5" />
                        {lang === 'fr'
                          ? `Suivie (${req.watchers.length})`
                          : `Watching (${req.watchers.length})`}
                      </>
                    ) : (
                      <>
                        <Bell className="h-3.5 w-3.5" />
                        {lang === 'fr'
                          ? `Suivre les mises à jour (${req.watchers.length})`
                          : `Watch updates (${req.watchers.length})`}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyRequestLink(req)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                  >
                    {copiedRequestId === req.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                        {lang === 'fr' ? 'Lien copié' : 'Link copied'}
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        {lang === 'fr' ? 'Copier le lien' : 'Copy link'}
                      </>
                    )}
                  </button>

                  {canAdminUpdate && (
                    <button
                      type="button"
                      onClick={() => onEdit(req)}
                      className="rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                    >
                      {lang === 'fr'
                        ? 'Mettre à jour la demande'
                        : 'Update request'}
                    </button>
                  )}

                  {isAdmin &&
                    req.status !== 'Withdrawn' &&
                    req.status !== 'Declined' &&
                    req.visibility !== 'restricted' && (
                    <button
                      type="button"
                      disabled={busyAction === `prd-${req.id}`}
                      onClick={async () => {
                        setBusyAction(`prd-${req.id}`);
                        try {
                          const drafted = await draftPrdWithFirebaseAi(
                            req,
                            vision,
                            aiSettings,
                            isLive,
                            lang
                          );
                          await onDraftPrd(drafted);
                        } catch (err) {
                          onError(err);
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {busyAction === `prd-${req.id}`
                        ? lang === 'fr'
                          ? 'Rédaction en cours...'
                          : 'Drafting spec...'
                        : lang === 'fr'
                          ? 'Rédiger la spécification produit avec l’IA'
                          : 'Draft Product Spec with AI'}
                    </button>
                  )}

                  {isAdmin && isOpen && (
                    <button
                      type="button"
                      onClick={() => onDecline(req)}
                      className="rounded-full px-3.5 py-1.5 text-xs font-semibold badge-danger hover:opacity-90 cursor-pointer"
                    >
                      {lang === 'fr' ? 'Refuser' : 'Decline'}
                    </button>
                  )}

                  {canWithdraw && (
                    <button
                      type="button"
                      onClick={() => onWithdraw(req)}
                      className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {lang === 'fr'
                        ? 'Retirer la demande'
                        : 'Withdraw request'}
                    </button>
                  )}
                </div>

                {/* Problem Statement & Latest Update */}
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl surface-elevated p-4 md:col-span-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Le problème' : 'The Problem'}
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {req.problem}
                    </p>
                    {req.attachment && (
                      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                            {lang === 'fr' ? 'Image jointe' : 'Attached Image'}
                          </span>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                            <span className="max-w-[200px] truncate font-medium text-[var(--text-secondary)]">
                              {req.attachment.fileName}
                            </span>
                            <span className="font-mono-tabular">
                              ({formatFileSize(req.attachment.sizeBytes)})
                            </span>
                            {liveAttachment && (
                              <a
                                href={liveAttachment.dataUrl}
                                download={liveAttachment.fileName}
                                className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                              >
                                <Download className="h-3 w-3" />
                                {lang === 'fr' ? 'Télécharger' : 'Download'}
                              </a>
                            )}
                          </div>
                        </div>
                        {attachmentLoading ? (
                          <div className="mt-2 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <Clock className="h-3.5 w-3.5 animate-spin" />
                            {lang === 'fr'
                              ? 'Chargement de l’image...'
                              : 'Loading image...'}
                          </div>
                        ) : liveAttachment ? (
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() => setImageExpanded((v) => !v)}
                              aria-expanded={imageExpanded}
                              className="group relative block overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left cursor-pointer"
                            >
                              <img
                                src={liveAttachment.dataUrl}
                                alt={liveAttachment.fileName}
                                className={
                                  imageExpanded
                                    ? 'max-h-[70vh] w-full object-contain'
                                    : 'max-h-56 w-auto max-w-full object-contain'
                                }
                              />
                            </button>
                            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                              {imageExpanded
                                ? lang === 'fr'
                                  ? 'Cliquez sur l’image pour réduire.'
                                  : 'Click image to collapse.'
                                : lang === 'fr'
                                  ? 'Cliquez sur l’image pour agrandir.'
                                  : 'Click image to expand.'}
                            </p>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl surface-elevated p-4 space-y-2.5 text-xs">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? 'Délai honnête et dernière mise à jour'
                        : 'Honest Timing & Update'}
                    </div>
                    <div>
                      {req.timingType === 'committed' ? (
                        <span className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold badge-success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t('committedPrefix')} {req.timingLabel}
                        </span>
                      ) : req.timingType === 'provisional' ? (
                        <span className="inline-block rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                          {t('estimatePrefix')} {req.timingLabel}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <span className="inline-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
                            {t('notEstimated')}
                          </span>
                          {req.nextReview && (
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {lang === 'fr' ? 'Prochaine revue :' : 'Next review:'}{' '}
                              {req.nextReview}
                              {req.nextReviewDate &&
                                req.nextReviewDate !== req.nextReview &&
                                (lang === 'fr'
                                  ? ` (au plus tard le ${formatDate(req.nextReviewDate)})`
                                  : ` (by ${formatDate(req.nextReviewDate)})`)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <p className="leading-relaxed text-[var(--text-secondary)]">
                      {req.latestUpdate}
                    </p>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? `Mis à jour le ${formatDate(req.latestUpdateAt)} par ${req.latestUpdateBy}`
                        : `Updated ${formatDate(req.latestUpdateAt)} by ${req.latestUpdateBy}`}
                    </div>
                  </div>
                </div>

                {/* 4-Column Metadata + Linked Product Specs */}
                <div className="grid gap-4 rounded-2xl surface-elevated p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Demandé par' : 'Requested By'}
                    </div>
                    <div className="mt-1 font-medium text-[var(--text-primary)]">
                      {req.requesterName} · {translateTeam(req.team, lang)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Priorité' : 'Priority'}
                    </div>
                    <div className="mt-1 font-medium text-[var(--text-primary)]">
                      {translatePriority(req.priority, lang)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Lien feuille de route' : 'Roadmap Link'}
                    </div>
                    <div className="mt-1 font-medium text-[var(--text-primary)]">
                      {req.roadmapLink ||
                        (lang === 'fr'
                          ? 'Pas encore reliée'
                          : 'Not yet linked')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? 'Source et spécifications liées'
                        : 'Source & Linked Product Specs'}
                    </div>
                    <div className="mt-1 font-medium text-[var(--text-primary)]">
                      {req.source}
                    </div>
                    {linkedPrdRecords.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {linkedPrdRecords.map((p) => (
                          <span
                            key={p.id}
                            title={p.title}
                            className="rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-semibold badge-accent"
                          >
                            {p.code}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compliance & Needs-Update Banners (shadcn/ui Alert) */}
                {req.complianceCheck && (
                  <Alert variant="danger" className="rounded-2xl p-3.5 text-xs">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <AlertTitle className="text-xs font-semibold uppercase tracking-wider">
                      {lang === 'fr'
                        ? 'Vérification conformité'
                        : 'Compliance Check'}
                    </AlertTitle>
                    <AlertDescription className="mt-1 text-xs text-[var(--text-primary)]">
                      {req.complianceNote ||
                        (lang === 'fr'
                          ? 'Signalée pour vérification des règles de conformité et de gestion des données Vitara.'
                          : 'Flagged for Vitara compliance and data-handling verification.')}
                    </AlertDescription>
                  </Alert>
                )}

                {staleness.needed && staleness.reason && (
                  <Alert variant="warning" className="rounded-2xl p-3.5 text-xs">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <AlertTitle className="text-xs font-semibold uppercase tracking-wider">
                      {lang === 'fr'
                        ? 'Mise à jour requise'
                        : 'Needs an Update'}
                    </AlertTitle>
                    <AlertDescription className="mt-1 text-xs text-[var(--text-primary)]">
                      {staleness.reason}
                    </AlertDescription>
                  </Alert>
                )}

                {/* AI Alignment + Unit Lead Impact Confirmations */}
                <div className="grid gap-4 lg:grid-cols-2">
                  {req.aiAssessment && (
                    <div className="rounded-2xl surface-elevated p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[var(--accent)]">
                          <Sparkles className="h-3.5 w-3.5" />
                          {lang === 'fr'
                            ? `Alignement IA (${req.aiAssessment.engine})`
                            : `AI Alignment (${req.aiAssessment.engine})`}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-mono-tabular font-semibold ${scoreBadgeClass(
                              req.aiAssessment.alignmentScore
                            )}`}
                          >
                            {req.aiAssessment.alignmentScore}/100 ·{' '}
                            {translateTier(req.aiAssessment.alignmentTier, lang)}
                          </span>
                          {isAdmin &&
                            req.status !== 'Withdrawn' &&
                            req.status !== 'Declined' && (
                            <button
                              type="button"
                              disabled={busyAction === `ai-${req.id}`}
                              onClick={() => void safeRescore(req.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              {lang === 'fr' ? 'Réévaluer' : 'Re-score'}
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="mt-2 leading-relaxed text-[var(--text-secondary)]">
                        {req.aiAssessment.rationale}
                      </p>
                      {req.aiAssessment.roadmapOverlap &&
                        req.aiAssessment.roadmapOverlap !== req.roadmapLink && (
                          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                            {lang === 'fr'
                              ? `Lien possible avec la feuille de route, non confirmé : ${req.aiAssessment.roadmapOverlap}`
                              : `Possible roadmap match, not confirmed: ${req.aiAssessment.roadmapOverlap}`}
                          </p>
                        )}

                      <div className="mt-3 space-y-2">
                        {req.aiAssessment.frameworkBreakdown.map((fb) => (
                          <div key={fb.criterion}>
                            <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                              <span>
                                {fb.criterion} ({fb.weight}%)
                              </span>
                              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                                {fb.score}
                              </span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                              <div
                                className="h-full rounded-full bg-[var(--accent)]"
                                style={{
                                  width: `${Math.min(100, fb.score)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Unit Lead Impact Checks */}
                  <div className="rounded-2xl surface-elevated p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? 'Validations d’impact par les chefs d’unité'
                          : 'Unit Lead Impact Confirmations'}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? `${req.impactedUnits.length} unité(s)`
                          : `${req.impactedUnits.length} unit(s)`}
                      </span>
                    </div>

                    {req.impactedUnits.length === 0 ? (
                      <p className="mt-2 text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? 'Aucune validation inter-unités assignée.'
                          : 'No cross-unit checks assigned.'}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {req.impactedUnits.map((ui) => {
                          const canRespond =
                            isOpen &&
                            (isAdmin ||
                              (persona.role === 'unit_lead' &&
                                persona.unit === ui.unit));
                          const draftKey = `${req.id}-${ui.unit}`;
                          const unitBusy =
                            busyAction === `unit-${req.id}-${ui.unit}`;

                          return (
                            <div
                              key={ui.unit}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {lang === 'fr'
                                    ? `Unité ${translateTeam(ui.unit, 'fr')}`
                                    : `${ui.unit} Unit`}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                    ui.status === 'confirmed'
                                      ? 'badge-success'
                                      : ui.status === 'flagged'
                                        ? 'badge-danger'
                                        : 'badge-warning'
                                  }`}
                                >
                                  {ui.status === 'pending'
                                    ? lang === 'fr'
                                      ? 'En attente'
                                      : 'Pending check'
                                    : ui.status === 'confirmed'
                                      ? lang === 'fr'
                                        ? 'Confirmée'
                                        : 'Confirmed'
                                      : lang === 'fr'
                                        ? 'Signalée'
                                        : 'Flagged'}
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
                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                  <Input
                                    type="text"
                                    value={unitNoteDraft[draftKey] ?? ''}
                                    onChange={(e) =>
                                      setUnitNoteDraft((d) => ({
                                        ...d,
                                        [draftKey]: e.target.value,
                                      }))
                                    }
                                    placeholder={
                                      lang === 'fr'
                                        ? 'Note facultative (obligatoire pour signaler)...'
                                        : 'Optional note (required to flag)...'
                                    }
                                    className="h-7 min-w-[140px] flex-1 rounded-lg border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] shadow-none"
                                  />
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    disabled={unitBusy}
                                    onClick={() =>
                                      void safeRespondUnit({
                                        requestId: req.id,
                                        unit: ui.unit,
                                        decision: 'confirmed',
                                        note:
                                          unitNoteDraft[draftKey]?.trim() ||
                                          null,
                                      })
                                    }
                                    className="h-auto rounded-full px-2.5 py-1 text-[11px] font-semibold badge-success hover:opacity-90"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    {lang === 'fr' ? 'Confirmer' : 'Confirm'}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    disabled={unitBusy}
                                    onClick={() =>
                                      void safeRespondUnit({
                                        requestId: req.id,
                                        unit: ui.unit,
                                        decision: 'flagged',
                                        note:
                                          unitNoteDraft[draftKey]?.trim() ||
                                          null,
                                      })
                                    }
                                    className="h-auto rounded-full px-2.5 py-1 text-[11px] font-semibold badge-danger hover:opacity-90"
                                  >
                                    <Flag className="h-3 w-3" />
                                    {lang === 'fr' ? 'Signaler' : 'Flag'}
                                  </Button>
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
                <div className="rounded-2xl surface-elevated p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <History className="h-3.5 w-3.5" />
                    {lang === 'fr'
                      ? 'Historique d’activité'
                      : 'Activity History'}
                  </div>

                  {historyLoading ? (
                    <div className="mt-3 flex items-center gap-2 text-[var(--text-muted)]">
                      <Clock className="h-3.5 w-3.5 animate-spin" />
                      {lang === 'fr'
                        ? 'Chargement de l’historique...'
                        : 'Loading activity history...'}
                    </div>
                  ) : detailHistory.length === 0 ? (
                    <p className="mt-2 text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? `Soumission initiale enregistrée le ${formatDate(req.createdAt)}.`
                        : `Initial submission recorded on ${formatDate(req.createdAt)}.`}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3 border-l-2 border-[var(--border-strong)] pl-4">
                      {detailHistory.map((entry) => (
                        <div key={entry.id} className="relative">
                          <span className="absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {entry.actorName}
                            </span>
                            <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium">
                              {translateRole(entry.actorRole, lang)}
                            </span>
                            <span>·</span>
                            <span>{formatDate(entry.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-[var(--text-secondary)]">
                            {entry.reason}
                          </p>
                          {entry.changes.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {entry.changes.map((ch, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-tabular text-[10px] text-[var(--text-secondary)]"
                                >
                                  {formatHistoryFieldLabel(ch.field, lang)}:{' '}
                                  {formatHistoryChangeValue(
                                    ch.field,
                                    ch.from,
                                    lang
                                  )}{' '}
                                  →{' '}
                                  {formatHistoryChangeValue(
                                    ch.field,
                                    ch.to,
                                    lang
                                  )}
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
            );
          })()}
        </DetailsDialogShell>
      )}
    </div>
  );
}
