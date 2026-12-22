'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Edit3,
  ExternalLink,
  FilePlus2,
  GitBranch,
  Layers,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { parseRoadmapText } from '@/domain/roadmapParser';
import { getConceptExplanation } from '@/domain/explanations';
import { translatePriority, translateStatus, translateTeam } from '@/domain/i18n';
import {
  ROADMAP_QUARTERS,
  TEAMS,
  type AiSettings,
  type DecisionCriterion,
  type DecisionFramework,
  type PrdDocument,
  type PrdStatus,
  type RequestRecord,
  type RequestStatus,
  type RoadmapItem,
  type TeamName,
} from '@/domain/types';
import {
  formatValidationError,
  ingestRoadmapSchema,
  isValidHttpsUrl,
  updateDecisionFrameworkSchema,
  upsertPrdSchema,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { extractRoadmapWithFirebaseAi } from '@/lib/firebaseAi';
import { InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';
import {
  HorizontalBarChart,
  SegmentedPillSummaryGrid,
  StackedCapsuleChart,
  VITARA_CHART_GRADIENTS,
} from './PortalCharts';

interface ProductHubTabProps {
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  requests: RequestRecord[];
  aiSettings: AiSettings;
  isAdmin: boolean;
  isLive: boolean;
  onUpsertPrd: (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
  ) => Promise<void>;
  onIngestRoadmap: (sourceDoc: string, rawText: string) => Promise<number>;
  onUpdateFramework: (
    fw: Omit<DecisionFramework, 'id' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onJumpToRequest: (requestId: string) => void;
}

// Exclude 'In progress', 'Done', 'Declined', and 'Withdrawn' from Sprint Planning Candidates
const SPRINT_CANDIDATE_STATUSES = new Set<RequestStatus>([
  'Submitted',
  'Under review',
  'Backlog',
  'Planned',
]);

const MAX_LINKED_REQUESTS = 20;

export function ProductHubTab({
  prds,
  roadmap,
  framework,
  requests,
  aiSettings,
  isAdmin,
  isLive,
  onUpsertPrd,
  onIngestRoadmap,
  onUpdateFramework,
  onJumpToRequest,
}: ProductHubTabProps) {
  const { lang } = useLanguage();
  const [aiExtracting, setAiExtracting] = useState(false);
  const [subTab, setSubTab] = useState<'prds' | 'roadmap' | 'framework'>(
    'prds'
  );
  const [selectedPrdId, setSelectedPrdId] = useState<string | null>(
    prds[0]?.id ?? null
  );

  useEffect(() => {
    if (prds.length === 0) {
      setSelectedPrdId(null);
    } else if (!selectedPrdId || !prds.some((p) => p.id === selectedPrdId)) {
      setSelectedPrdId(prds[0].id);
    }
  }, [prds, selectedPrdId]);

  const selectedPrd = useMemo(
    () => prds.find((p) => p.id === selectedPrdId) ?? null,
    [prds, selectedPrdId]
  );

  // PRD form state (supports both Create & Edit)
  const [showPrdForm, setShowPrdForm] = useState(false);
  const [editingPrdId, setEditingPrdId] = useState<string | undefined>(
    undefined
  );
  const [prdCode, setPrdCode] = useState('SPEC-005');
  const [prdTitle, setPrdTitle] = useState('');
  const [prdTeam, setPrdTeam] = useState<TeamName>('Ops');
  const [prdStatus, setPrdStatus] = useState<PrdStatus>('Draft');
  const [prdSummary, setPrdSummary] = useState('');
  const [prdContent, setPrdContent] = useState('');
  const [prdExternalUrl, setPrdExternalUrl] = useState('');
  const [prdLinkedRequestIds, setPrdLinkedRequestIds] = useState<string[]>([]);
  const [prdRequestFilter, setPrdRequestFilter] = useState('');
  const [prdSaving, setPrdSaving] = useState(false);
  const [prdError, setPrdError] = useState<string | null>(null);

  // Roadmap ingestion state
  const [sourceDoc, setSourceDoc] = useState('Q1 2027 Roadmap Sheet.md');
  const [rawRoadmap, setRawRoadmap] = useState(
    `## Q1 2027\n- [RM-12] Warehouse Bag Weight Tolerance Alerts | Logistics | Planned | Flag unusual bag weights on inbound scan.\n- [RM-13] Finance Commission Batch Sign-off | Finance | Planned | Export-ready monthly commission batch approval.`
  );
  const [rmError, setRmError] = useState<string | null>(null);
  const [ingesting, setIngesting] = useState(false);

  // Decision Framework edit state
  const [editingFw, setEditingFw] = useState(false);
  const [fwName, setFwName] = useState(framework.name);
  const [fwDesc, setFwDesc] = useState(framework.description);
  const [fwCap, setFwCap] = useState(framework.sprintCapacityPoints);
  const [fwCriteria, setFwCriteria] = useState<DecisionCriterion[]>(
    framework.criteria
  );
  const [fwSaving, setFwSaving] = useState(false);
  const [fwError, setFwError] = useState<string | null>(null);

  const fwWeightTotal = useMemo(
    () =>
      fwCriteria.reduce(
        (acc, c) => acc + (Number.isFinite(c.weight) ? c.weight : 0),
        0
      ),
    [fwCriteria]
  );

  const parsedPreview = useMemo(
    () => parseRoadmapText(rawRoadmap, sourceDoc),
    [rawRoadmap, sourceDoc]
  );

  const sprintRanking = useMemo(() => {
    return requests
      .filter((r) => SPRINT_CANDIDATE_STATUSES.has(r.status))
      .sort(
        (a, b) =>
          (b.aiAssessment?.alignmentScore ?? 0) -
          (a.aiAssessment?.alignmentScore ?? 0)
      );
  }, [requests]);

  const openNewPrdForm = () => {
    setEditingPrdId(undefined);
    setPrdCode(`SPEC-${String(prds.length + 1).padStart(3, '0')}`);
    setPrdTitle('');
    setPrdTeam('Ops');
    setPrdStatus('Draft');
    setPrdSummary('');
    setPrdContent('');
    setPrdExternalUrl('');
    setPrdLinkedRequestIds([]);
    setPrdRequestFilter('');
    setPrdError(null);
    setShowPrdForm(true);
  };

  const linkableRequests = useMemo(
    () => requests.filter((r) => r.visibility !== 'restricted'),
    [requests]
  );

  const openEditPrdForm = (prd: PrdDocument) => {
    const restrictedIds = new Set(
      requests.filter((r) => r.visibility === 'restricted').map((r) => r.id)
    );
    const mergedLinkedIds = Array.from(
      new Set([
        ...(prd.linkedRequestIds ?? []).filter((id) => !restrictedIds.has(id)),
        ...linkableRequests
          .filter((r) => r.linkedPrdIds.includes(prd.id))
          .map((r) => r.id),
      ])
    ).slice(0, MAX_LINKED_REQUESTS);
    setEditingPrdId(prd.id);
    setPrdCode(prd.code);
    setPrdTitle(prd.title);
    setPrdTeam(prd.ownerTeam);
    setPrdStatus(prd.status);
    setPrdSummary(prd.summary);
    setPrdContent(prd.content);
    setPrdExternalUrl(prd.externalUrl ?? '');
    setPrdLinkedRequestIds(mergedLinkedIds);
    setPrdRequestFilter('');
    setPrdError(null);
    setShowPrdForm(true);
  };

  const togglePrdLinkedReq = (reqId: string) => {
    setPrdLinkedRequestIds((prev) => {
      if (prev.includes(reqId)) return prev.filter((x) => x !== reqId);
      if (prev.length >= MAX_LINKED_REQUESTS) return prev;
      return [...prev, reqId];
    });
  };

  const handlePrdFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setPrdTitle(file.name.replace(/\.(md|txt)$/i, '').trim().slice(0, 160));
      setPrdContent(text.slice(0, 25000));
    } finally {
      e.target.value = '';
    }
  };

  const handleRoadmapFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setSourceDoc(file.name.slice(0, 120));
      setRawRoadmap(text.slice(0, 30000));
    } finally {
      e.target.value = '';
    }
  };

  const submitPrd = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrdError(null);
    const parsed = upsertPrdSchema.safeParse({
      id: editingPrdId,
      code: prdCode,
      title: prdTitle,
      ownerTeam: prdTeam,
      status: prdStatus,
      summary: prdSummary,
      content: prdContent,
      externalUrl: prdExternalUrl.trim() || null,
      linkedRequestIds: prdLinkedRequestIds,
    });
    if (!parsed.success) {
      setPrdError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }
    setPrdSaving(true);
    try {
      await onUpsertPrd({
        ...parsed.data,
        externalUrl: parsed.data.externalUrl ?? null,
      });
      setShowPrdForm(false);
      setEditingPrdId(undefined);
    } catch (err) {
      setPrdError(extractErrorMessage(err));
    } finally {
      setPrdSaving(false);
    }
  };

  const submitRoadmapIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRmError(null);
    const parsed = ingestRoadmapSchema.safeParse({
      sourceDoc: sourceDoc.trim().slice(0, 120),
      rawText: rawRoadmap,
    });
    if (!parsed.success) {
      setRmError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }
    setIngesting(true);
    try {
      await onIngestRoadmap(parsed.data.sourceDoc, parsed.data.rawText ?? '');
    } catch (err) {
      setRmError(extractErrorMessage(err));
    } finally {
      setIngesting(false);
    }
  };

  const submitFramework = async (e: React.FormEvent) => {
    e.preventDefault();
    setFwError(null);
    const parsed = updateDecisionFrameworkSchema.safeParse({
      name: fwName,
      description: fwDesc,
      sprintCapacityPoints: Number(fwCap),
      criteria: fwCriteria,
    });
    if (!parsed.success) {
      setFwError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }
    setFwSaving(true);
    try {
      await onUpdateFramework(parsed.data);
      setEditingFw(false);
    } catch (err) {
      setFwError(extractErrorMessage(err));
    } finally {
      setFwSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            key: 'prds',
            label:
              lang === 'fr'
                ? `Spécifications produit (${prds.length})`
                : `Product Specs (${prds.length})`,
            icon: BookOpen,
          },
          {
            key: 'roadmap',
            label:
              lang === 'fr'
                ? `Feuille de route et import (${roadmap.length})`
                : `Roadmap & Import (${roadmap.length})`,
            icon: GitBranch,
          },
          {
            key: 'framework',
            label:
              lang === 'fr'
                ? 'Grille de décision et classement de cycle'
                : 'Decision Framework & Sprint Ranking',
            icon: Scale,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSubTab(item.key as typeof subTab)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1. Product Specs */}
      {subTab === 'prds' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  showPrdForm ? setShowPrdForm(false) : openNewPrdForm()
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                {showPrdForm
                  ? lang === 'fr'
                    ? 'Fermer l’éditeur'
                    : 'Close Spec Editor'
                  : lang === 'fr'
                    ? 'Ajouter / Importer une spécification'
                    : 'Add / Upload Product Spec'}
              </button>
            </div>
          )}

          {showPrdForm && isAdmin && (
            <form
              onSubmit={submitPrd}
              className="space-y-3 rounded-3xl surface-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {editingPrdId
                    ? lang === 'fr'
                      ? `Modifier la spécification (${prdCode})`
                      : `Edit Product Spec (${prdCode})`
                    : lang === 'fr'
                      ? 'Nouvelle spécification produit'
                      : 'New Product Spec'}
                </h3>
                <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <Upload className="h-3 w-3" />
                  {lang === 'fr' ? 'Importer .md / .txt' : 'Import .md / .txt'}
                  <input
                    type="file"
                    accept=".md,.txt"
                    onChange={handlePrdFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={prdCode}
                  onChange={(e) => setPrdCode(e.target.value)}
                  placeholder="SPEC-005"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  required
                  value={prdTitle}
                  onChange={(e) => setPrdTitle(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? 'Titre de la spécification produit'
                      : 'Product Spec Title'
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
                />
                <select
                  value={prdTeam}
                  onChange={(e) => setPrdTeam(e.target.value as TeamName)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {translateTeam(t, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  value={prdStatus}
                  onChange={(e) => setPrdStatus(e.target.value as PrdStatus)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="Draft">
                    {lang === 'fr' ? 'Brouillon' : 'Draft'}
                  </option>
                  <option value="In Review">
                    {lang === 'fr' ? 'En revue' : 'In Review'}
                  </option>
                  <option value="Approved">
                    {lang === 'fr' ? 'Approuvée' : 'Approved'}
                  </option>
                  <option value="Archived">
                    {lang === 'fr' ? 'Archivée' : 'Archived'}
                  </option>
                </select>
                <input
                  type="text"
                  required
                  value={prdSummary}
                  onChange={(e) => setPrdSummary(e.target.value)}
                  placeholder={
                    lang === 'fr' ? 'Résumé en une ligne...' : 'One-line summary...'
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] sm:col-span-3"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Lien externe de la spécification (https:// uniquement, optionnel)'
                    : 'External Product Spec URL (https:// only, optional)'}
                </label>
                <input
                  type="url"
                  value={prdExternalUrl}
                  onChange={(e) => setPrdExternalUrl(e.target.value)}
                  placeholder="https://docs.google.com/document/..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              {linkableRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr'
                        ? `Demandes liées (${prdLinkedRequestIds.length}/${MAX_LINKED_REQUESTS} max · demandes d’équipe uniquement)`
                        : `Linked Requests (${prdLinkedRequestIds.length}/${MAX_LINKED_REQUESTS} max · team-wide requests only)`}
                    </label>
                    <input
                      type="text"
                      value={prdRequestFilter}
                      onChange={(e) => setPrdRequestFilter(e.target.value)}
                      placeholder={
                        lang === 'fr'
                          ? 'Filtrer par ID ou titre...'
                          : 'Filter requests by ID or title...'
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
                    {linkableRequests
                      .filter((r) => {
                        const q = prdRequestFilter.trim().toLowerCase();
                        return (
                          !q ||
                          `${r.displayId} ${r.title}`.toLowerCase().includes(q)
                        );
                      })
                      .map((r) => {
                        const active = prdLinkedRequestIds.includes(r.id);
                        const disabled =
                          !active &&
                          prdLinkedRequestIds.length >= MAX_LINKED_REQUESTS;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => togglePrdLinkedReq(r.id)}
                          className={`rounded-full border px-2.5 py-0.5 font-mono-tabular text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            active
                              ? 'badge-accent'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {r.displayId}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <textarea
                rows={5}
                required
                value={prdContent}
                onChange={(e) => setPrdContent(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'Rédigez les besoins produit, objectifs et notes...'
                    : 'Write product requirements, goals, and notes...'
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
              />

              {prdError && (
                <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                  {prdError}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPrdForm(false)}
                  className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  {lang === 'fr' ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={prdSaving}
                  className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                >
                  {prdSaving
                    ? lang === 'fr'
                      ? 'Enregistrement...'
                      : 'Saving...'
                    : editingPrdId
                      ? lang === 'fr'
                        ? 'Mettre à jour'
                        : 'Update Spec'
                      : lang === 'fr'
                        ? 'Enregistrer la spécification'
                        : 'Save Product Spec'}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="min-w-0 space-y-2.5 lg:col-span-2">
              {prds.length === 0 ? (
                <div className="rounded-3xl surface-card p-8 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Aucune spécification produit ajoutée pour le moment.'
                    : 'No product specs added yet.'}
                </div>
              ) : (
                prds.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPrdId(p.id)}
                    className={`w-full rounded-3xl border p-4 text-left transition-colors cursor-pointer ${
                      selectedPrd?.id === p.id
                        ? 'border-[var(--accent)] bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        {p.code}
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        {lang === 'fr'
                          ? p.status === 'Draft'
                            ? 'Brouillon'
                            : p.status === 'In Review'
                              ? 'En revue'
                              : p.status === 'Approved'
                                ? 'Approuvée'
                                : 'Archivée'
                          : p.status}{' '}
                        · {translateTeam(p.ownerTeam, lang)}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
                      {p.title}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {p.summary}
                    </p>
                  </button>
                ))
              )}
            </div>

            <div className="min-w-0 rounded-3xl surface-card p-5 lg:col-span-3">
              {selectedPrd ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                      {selectedPrd.code} ·{' '}
                      {translateTeam(selectedPrd.ownerTeam, lang)} ·{' '}
                      {lang === 'fr'
                        ? selectedPrd.status === 'Draft'
                          ? 'Brouillon'
                          : selectedPrd.status === 'In Review'
                            ? 'En revue'
                            : selectedPrd.status === 'Approved'
                              ? 'Approuvée'
                              : 'Archivée'
                        : selectedPrd.status}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {lang === 'fr' ? 'Mis à jour par' : 'Updated by'}{' '}
                        {selectedPrd.updatedBy}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditPrdForm(selectedPrd)}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          {lang === 'fr' ? 'Modifier' : 'Edit Spec'}
                        </button>
                      )}
                    </div>
                  </div>
                  <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                    {selectedPrd.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {selectedPrd.summary}
                  </p>
                  {selectedPrd.externalUrl &&
                    isValidHttpsUrl(selectedPrd.externalUrl) && (
                      <a
                        href={selectedPrd.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                      >
                        {lang === 'fr'
                          ? 'Ouvrir le document externe'
                          : 'Open external spec document'}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-2xl bg-[var(--bg-elevated)] p-4 font-mono-tabular text-xs leading-relaxed text-[var(--text-primary)]">
                    {selectedPrd.content}
                  </pre>
                  {(() => {
                    const prdLinkedReqs = linkableRequests.filter(
                      (r) =>
                        selectedPrd.linkedRequestIds.includes(r.id) ||
                        r.linkedPrdIds.includes(selectedPrd.id)
                    );
                    if (prdLinkedReqs.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {lang === 'fr'
                            ? 'Demandes liées :'
                            : 'Linked Requests:'}
                        </span>
                        {prdLinkedReqs.map((found) => (
                          <button
                            key={found.id}
                            type="button"
                            onClick={() => onJumpToRequest(found.id)}
                            className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent)] hover:opacity-80 cursor-pointer"
                          >
                            {found.displayId}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Sélectionnez une spécification produit pour consulter ses détails.'
                    : 'Select a product spec to read its details.'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. ROADMAP & INGESTION */}
      {subTab === 'roadmap' && (
        <div className="space-y-5">
          <StackedCapsuleChart
            title={
              lang === 'fr'
                ? 'Répartition de la feuille de route par trimestre'
                : 'Roadmap Distribution by Quarter'
            }
            subtitle={
              lang === 'fr'
                ? 'Éléments actifs regroupés par statut sur chaque trimestre de planification'
                : 'Active roadmap items grouped by status across each planning quarter'
            }
            helpTitle={
              lang === 'fr'
                ? 'Vue trimestrielle de la feuille de route'
                : 'Quarterly Roadmap View'
            }
            helpText={
              lang === 'fr'
                ? 'Aide les équipes à équilibrer la charge entre les éléments Planifiés, En cours et Livrés.'
                : 'Helps teams spot crowded quarters and balance work across Planned, In progress, and Shipped items.'
            }
            series={[
              {
                key: 'planned',
                label: lang === 'fr' ? 'Planifié' : 'Planned',
                colorFrom: VITARA_CHART_GRADIENTS[1].from,
                colorTo: VITARA_CHART_GRADIENTS[1].to,
              },
              {
                key: 'active',
                label: lang === 'fr' ? 'En cours' : 'In Progress',
                colorFrom: VITARA_CHART_GRADIENTS[2].from,
                colorTo: VITARA_CHART_GRADIENTS[2].to,
              },
              {
                key: 'shipped',
                label: lang === 'fr' ? 'Livré' : 'Shipped',
                colorFrom: VITARA_CHART_GRADIENTS[0].from,
                colorTo: VITARA_CHART_GRADIENTS[0].to,
              },
            ]}
            columns={ROADMAP_QUARTERS.map((q) => {
              const items = roadmap.filter((r) => r.quarter === q);
              return {
                key: q,
                label: q,
                shortLabel: q,
                values: {
                  planned: items.filter(
                    (i) => i.status === 'Planned' || i.status === 'Exploring'
                  ).length,
                  active: items.filter(
                    (i) => i.status === 'In Progress' || i.status === 'Committed'
                  ).length,
                  shipped: items.filter((i) => i.status === 'Shipped').length,
                },
                hint:
                  lang === 'fr'
                    ? `${items.length} élément(s) prévu(s) pour ${q}.`
                    : `${items.length} roadmap item(s) scheduled in ${q}.`,
              };
            })}
          />

          {isAdmin && (
            <form
              onSubmit={submitRoadmapIngest}
              className="space-y-3 rounded-3xl surface-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Importer un document de feuille de route (.md, .csv ou plan)'
                      : 'Import Existing Roadmap Document (.md, .csv, or outline)'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {lang === 'fr'
                      ? 'Convertit des notes ou lignes de tableur en colonnes trimestrielles et alimente la notation d’alignement IA.'
                      : 'Turns notes or spreadsheet rows into quarterly roadmap lanes and checks overlap for AI alignment scoring.'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]">
                  <Upload className="h-3.5 w-3.5" />
                  {lang === 'fr'
                    ? 'Importer .md / .csv / .txt'
                    : 'Upload .md / .csv / .txt'}
                  <input
                    type="file"
                    accept=".md,.csv,.txt"
                    onChange={handleRoadmapFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={sourceDoc}
                  onChange={(e) => setSourceDoc(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? 'Nom du document source'
                      : 'Source document name'
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <div className="flex items-center text-xs text-[var(--text-muted)] sm:col-span-2">
                  {lang === 'fr' ? (
                    <>
                      L’aperçu a détecté{' '}
                      <strong className="mx-1 text-[var(--accent)]">
                        {parsedPreview.length}
                      </strong>{' '}
                      élément(s) de feuille de route prêt(s) à importer.
                    </>
                  ) : (
                    <>
                      Preview detected{' '}
                      <strong className="mx-1 text-[var(--accent)]">
                        {parsedPreview.length}
                      </strong>{' '}
                      roadmap item(s) ready to import.
                    </>
                  )}
                </div>
              </div>

              <textarea
                rows={4}
                value={rawRoadmap}
                onChange={(e) => setRawRoadmap(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
              />

              {rmError && (
                <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                  {rmError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={aiExtracting || rawRoadmap.trim().length < 15}
                  onClick={async () => {
                    setAiExtracting(true);
                    setRmError(null);
                    try {
                      const res = await extractRoadmapWithFirebaseAi(
                        rawRoadmap,
                        sourceDoc,
                        aiSettings,
                        isLive
                      );
                      if (res.items.length > 0) {
                        const formatted = res.items
                          .map(
                            (it) =>
                              `## ${it.quarter}\n- [${it.code}] ${it.title} | ${it.ownerTeam} | ${it.status} | ${it.description}`
                          )
                          .join('\n');
                        setRawRoadmap(formatted);
                      }
                    } catch (err) {
                      setRmError(extractErrorMessage(err));
                    } finally {
                      setAiExtracting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent)] disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiExtracting
                    ? lang === 'fr'
                      ? 'Extraction...'
                      : 'Extracting...'
                    : lang === 'fr'
                      ? 'Structurer les notes avec l’IA'
                      : 'AI Structure Notes'}
                </button>
                <button
                  type="submit"
                  disabled={ingesting || parsedPreview.length === 0}
                  className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                >
                  {ingesting
                    ? lang === 'fr'
                      ? 'Importation...'
                      : 'Importing...'
                    : lang === 'fr'
                      ? `Importer ${parsedPreview.length} élément(s)`
                      : `Import ${parsedPreview.length} Roadmap Item(s)`}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {ROADMAP_QUARTERS.map((q) => {
              const items = roadmap.filter((r) => r.quarter === q);
              return (
                <div key={q} className="rounded-3xl surface-card p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                      {q}
                    </span>
                    <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-secondary)]">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {items.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? `Aucun élément importé pour ${q}.`
                          : `No items imported for ${q}.`}
                      </p>
                    ) : (
                      items.map((item) => {
                        const linkedReqs = linkableRequests.filter(
                          (req) =>
                            item.linkedRequestIds.includes(req.id) ||
                            req.linkedRoadmapId === item.id
                        );
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                                {item.code}
                              </span>
                              <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                                {lang === 'fr'
                                  ? item.status === 'Committed'
                                    ? 'Confirmé'
                                    : item.status === 'Planned'
                                      ? 'Planifié'
                                      : item.status === 'In Progress'
                                        ? 'En cours'
                                        : item.status === 'Shipped'
                                          ? 'Livré'
                                          : 'En exploration'
                                  : item.status}
                              </span>
                            </div>
                            <div className="mt-1.5 font-semibold text-[var(--text-primary)]">
                              {item.title}
                            </div>
                            {item.description &&
                              item.description !== item.title && (
                                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                  {item.description}
                                </p>
                              )}
                            <div className="mt-2 text-[11px] text-[var(--text-muted)]">
                              {translateTeam(item.ownerTeam, lang)} ·{' '}
                              {item.sourceDoc}
                            </div>
                            {linkedReqs.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1 border-t border-[var(--border-subtle)] pt-2">
                                {linkedReqs.map((lr) => (
                                  <button
                                    key={lr.id}
                                    type="button"
                                    onClick={() => onJumpToRequest(lr.id)}
                                    className="rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-semibold badge-accent cursor-pointer"
                                  >
                                    {lr.displayId}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. DECISION FRAMEWORK & SPRINT RANKING */}
      {subTab === 'framework' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <HorizontalBarChart
              title={
                lang === 'fr'
                  ? 'Meilleurs candidats du cycle par score IA'
                  : 'Top Sprint Candidates by AI Score'
              }
              subtitle={
                lang === 'fr'
                  ? 'Demandes ouvertes les mieux alignées pour le prochain cycle (cliquez pour ouvrir)'
                  : 'Highest-scoring open candidates ready for sprint selection (click any row to open)'
              }
              helpTitle={
                getConceptExplanation('decision_framework', lang).title
              }
              helpText={getConceptExplanation('decision_framework', lang).body}
              valueSuffix="/100"
              items={sprintRanking.slice(0, 5).map((r, idx) => {
                const pal =
                  VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
                return {
                  key: r.id,
                  label: `${r.displayId} · ${r.title}`,
                  value: r.aiAssessment?.alignmentScore ?? 0,
                  max: 100,
                  badge: translateTeam(r.team, lang),
                  colorFrom: pal.from,
                  colorTo: pal.to,
                  hint:
                    r.aiAssessment?.rationale ??
                    (lang === 'fr'
                      ? 'Classée selon les priorités d’entreprise et les critères d’évaluation.'
                      : 'Ranked by company priorities and team scoring rules.'),
                };
              })}
              onSelectItem={onJumpToRequest}
            />

            <SegmentedPillSummaryGrid
              title={
                lang === 'fr'
                  ? 'Critères d’évaluation et capacité du cycle'
                  : 'Scoring Criteria & Sprint Capacity'
              }
              subtitle={
                lang === 'fr'
                  ? `Capacité cible : ${framework.sprintCapacityPoints} points d’effort par cycle`
                  : `Target capacity: ${framework.sprintCapacityPoints} effort points per sprint`
              }
              helpTitle={getConceptExplanation('sprint_capacity', lang).title}
              helpText={getConceptExplanation('sprint_capacity', lang).body}
              items={framework.criteria.slice(0, 4).map((c, idx) => {
                const pal =
                  VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
                return {
                  key: c.id,
                  title: c.name,
                  subtitle: c.scaleGuide,
                  totalValue: `${c.weight}%`,
                  hint: c.description,
                  segments: [
                    {
                      key: 'w',
                      label: lang === 'fr' ? 'Poids' : 'Weight',
                      value: c.weight,
                      colorFrom: pal.from,
                      colorTo: pal.to,
                    },
                    {
                      key: 'rest',
                      label: lang === 'fr' ? 'Autres' : 'Other',
                      value: Math.max(0, 100 - c.weight),
                      colorFrom: '#64748b',
                      colorTo: '#94a3b8',
                    },
                  ],
                };
              })}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <Layers className="h-3.5 w-3.5" />
                  {lang === 'fr'
                    ? `Capacité du cycle : ${framework.sprintCapacityPoints} pts`
                    : `Sprint Capacity: ${framework.sprintCapacityPoints} pts`}
                  <InfoHint
                    title={getConceptExplanation('sprint_capacity', lang).title}
                    content={
                      getConceptExplanation('sprint_capacity', lang).body
                    }
                    placement="top"
                  />
                </div>
                <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  {framework.name}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {framework.description}
                </p>
              </div>
              {isAdmin && !editingFw && (
                <button
                  type="button"
                  onClick={() => {
                    setFwName(framework.name);
                    setFwDesc(framework.description);
                    setFwCap(framework.sprintCapacityPoints);
                    setFwCriteria(framework.criteria);
                    setFwError(null);
                    setEditingFw(true);
                  }}
                  className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  {lang === 'fr' ? 'Modifier la grille' : 'Edit Framework'}
                </button>
              )}
            </div>

            {editingFw ? (
              <form onSubmit={submitFramework} className="space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Nom de la grille' : 'Framework Name'}
                    </label>
                    <input
                      type="text"
                      value={fwName}
                      onChange={(e) => setFwName(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Capacité (pts)' : 'Capacity (pts)'}
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      value={fwCap}
                      onChange={(e) => setFwCap(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    {lang === 'fr' ? 'Description' : 'Description'}
                  </label>
                  <textarea
                    rows={2}
                    value={fwDesc}
                    onChange={(e) => setFwDesc(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span
                    className={`rounded-full px-3 py-1 font-mono-tabular text-xs font-semibold ${
                      fwWeightTotal === 100 ? 'badge-success' : 'badge-warning'
                    }`}
                  >
                    {lang === 'fr' ? 'Total des poids :' : 'Weight Total:'}{' '}
                    {fwWeightTotal}% / 100%
                  </span>
                  <button
                    type="button"
                    disabled={fwCriteria.length >= 8}
                    onClick={() =>
                      setFwCriteria((prev) => [
                        ...prev,
                        {
                          id: `crit-${Date.now()}`,
                          name:
                            lang === 'fr' ? 'Nouveau critère' : 'New Criterion',
                          weight: 10,
                          description:
                            lang === 'fr'
                              ? 'Décrivez comment ce critère est évalué.'
                              : 'Describe how this criterion is scored.',
                          scaleGuide:
                            lang === 'fr'
                              ? '90 Élevé · 50 Moyen · 20 Faible'
                              : '90 High · 50 Medium · 20 Low',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {lang === 'fr'
                      ? `Ajouter un critère (${fwCriteria.length}/8)`
                      : `Add Criterion (${fwCriteria.length}/8)`}
                  </button>
                </div>

                {fwCriteria.map((c, idx) => (
                  <div
                    key={c.id}
                    className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        {lang === 'fr'
                          ? `Critère #${idx + 1}`
                          : `Criterion #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        disabled={fwCriteria.length <= 2}
                        onClick={() =>
                          setFwCriteria((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)] disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        {lang === 'fr' ? 'Supprimer' : 'Remove'}
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <input
                        type="text"
                        value={c.name}
                        placeholder={
                          lang === 'fr' ? 'Nom du critère' : 'Criterion name'
                        }
                        onChange={(e) =>
                          setFwCriteria((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x
                            )
                          )
                        }
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-3"
                      />
                      <input
                        type="number"
                        min={5}
                        max={90}
                        value={c.weight}
                        onChange={(e) =>
                          setFwCriteria((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, weight: Number(e.target.value) }
                                : x
                            )
                          )
                        }
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <input
                      type="text"
                      value={c.description}
                      placeholder={
                        lang === 'fr'
                          ? 'Description du critère'
                          : 'Criterion description'
                      }
                      onChange={(e) =>
                        setFwCriteria((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, description: e.target.value }
                              : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                    <input
                      type="text"
                      value={c.scaleGuide}
                      placeholder={
                        lang === 'fr'
                          ? 'Barème (ex. 90+ Élevé · 50 Modéré)'
                          : 'Scoring guide (e.g., 90+ High · 50 Moderate)'
                      }
                      onChange={(e) =>
                        setFwCriteria((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, scaleGuide: e.target.value } : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                ))}

                {fwError && (
                  <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                    {fwError}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingFw(false)}
                    className="rounded-full border border-[var(--border-subtle)] px-4 py-1.5 text-xs cursor-pointer"
                  >
                    {lang === 'fr' ? 'Annuler' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={fwSaving || fwWeightTotal !== 100}
                    className="rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-45 cursor-pointer"
                  >
                    {fwSaving
                      ? lang === 'fr'
                        ? 'Enregistrement...'
                        : 'Saving...'
                      : lang === 'fr'
                        ? 'Enregistrer la grille'
                        : 'Save Framework'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5">
                {framework.criteria.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {c.name}
                      </span>
                      <span className="rounded-full px-2.5 py-0.5 font-mono-tabular font-semibold badge-accent">
                        {c.weight}%
                      </span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {c.description}
                    </p>
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {lang === 'fr' ? 'Barème :' : 'Guide:'} {c.scaleGuide}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-3 rounded-3xl surface-card p-5">
            <div>
              <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                {lang === 'fr'
                  ? 'Classement des candidats du prochain cycle'
                  : 'Sprint Planning Candidate Ranking'}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'Demandes Soumises, En examen, En réserve et Planifiées classées automatiquement par score d’alignement IA.'
                  : 'Submitted, Under review, Backlog & Planned requests ranked automatically by AI alignment score (excludes In progress, Done, Declined & Withdrawn).'}
              </p>
            </div>

            <div className="space-y-2">
              {sprintRanking.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Aucune demande candidate en attente de planification.'
                    : 'No candidate requests waiting for sprint selection.'}
                </p>
              ) : (
                sprintRanking.slice(0, 10).map((r, idx) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onJumpToRequest(r.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left text-xs hover:border-[var(--accent)] cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-[var(--text-muted)]">
                          #{idx + 1}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                          {r.displayId}
                        </span>
                        <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          {translateTeam(r.team, lang)} ·{' '}
                          {translateStatus(r.status, lang)}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-semibold text-[var(--text-primary)]">
                        {r.title}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono-tabular text-sm font-bold text-[var(--accent)]">
                        {r.aiAssessment?.alignmentScore ?? 0}/100
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {r.aiAssessment?.suggestedPriority
                          ? translatePriority(
                              r.aiAssessment.suggestedPriority,
                              lang
                            )
                          : lang === 'fr'
                            ? 'Non évaluée'
                            : 'Unscored'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
