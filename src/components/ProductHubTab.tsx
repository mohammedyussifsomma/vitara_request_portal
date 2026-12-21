'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  GitBranch,
  Layers,
  Scale,
  Upload,
} from 'lucide-react';
import { parseRoadmapText } from '@/domain/roadmapParser';
import { isOpenStatus } from '@/domain/staleness';
import {
  ROADMAP_QUARTERS,
  TEAMS,
  type DecisionCriterion,
  type DecisionFramework,
  type PrdDocument,
  type PrdStatus,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
} from '@/domain/types';
import { updateDecisionFrameworkSchema, upsertPrdSchema } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

interface ProductHubTabProps {
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  requests: RequestRecord[];
  isAdmin: boolean;
  onUpsertPrd: (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
  ) => Promise<void>;
  onIngestRoadmap: (sourceDoc: string, rawText: string) => Promise<number>;
  onUpdateFramework: (
    fw: Omit<DecisionFramework, 'id' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onJumpToRequest: (requestId: string) => void;
}

export function ProductHubTab({
  prds,
  roadmap,
  framework,
  requests,
  isAdmin,
  onUpsertPrd,
  onIngestRoadmap,
  onUpdateFramework,
  onJumpToRequest,
}: ProductHubTabProps) {
  const [subTab, setSubTab] = useState<'prds' | 'roadmap' | 'framework'>('prds');
  const [selectedPrd, setSelectedPrd] = useState<PrdDocument | null>(
    prds[0] ?? null
  );

  // PRD form state
  const [showPrdForm, setShowPrdForm] = useState(false);
  const [prdCode, setPrdCode] = useState('PRD-005');
  const [prdTitle, setPrdTitle] = useState('');
  const [prdTeam, setPrdTeam] = useState<TeamName>('Ops');
  const [prdStatus, setPrdStatus] = useState<PrdStatus>('Draft');
  const [prdSummary, setPrdSummary] = useState('');
  const [prdContent, setPrdContent] = useState('');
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
  const [fwError, setFwError] = useState<string | null>(null);

  const parsedPreview = useMemo(
    () => parseRoadmapText(rawRoadmap, sourceDoc),
    [rawRoadmap, sourceDoc]
  );

  const sprintRanking = useMemo(() => {
    return requests
      .filter((r) => isOpenStatus(r.status))
      .sort(
        (a, b) =>
          (b.aiAssessment?.alignmentScore ?? 0) -
          (a.aiAssessment?.alignmentScore ?? 0)
      );
  }, [requests]);

  const handlePrdFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setPrdTitle(file.name.replace(/\.(md|txt)$/i, ''));
    setPrdContent(text.slice(0, 25000));
  };

  const handleRoadmapFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setSourceDoc(file.name);
    setRawRoadmap(text.slice(0, 30000));
  };

  const submitPrd = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrdError(null);
    const parsed = upsertPrdSchema.safeParse({
      code: prdCode,
      title: prdTitle,
      ownerTeam: prdTeam,
      status: prdStatus,
      summary: prdSummary,
      content: prdContent,
      externalUrl: null,
      linkedRequestIds: [],
    });
    if (!parsed.success) {
      setPrdError(parsed.error.issues[0]?.message ?? 'Invalid PRD fields.');
      return;
    }
    try {
      await onUpsertPrd({
        ...parsed.data,
        externalUrl: parsed.data.externalUrl ?? null,
      });
      setShowPrdForm(false);
      setPrdTitle('');
      setPrdSummary('');
      setPrdContent('');
    } catch (err) {
      setPrdError(extractErrorMessage(err));
    }
  };

  const submitRoadmapIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRmError(null);
    setIngesting(true);
    try {
      await onIngestRoadmap(sourceDoc, rawRoadmap);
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
      setFwError(parsed.error.issues[0]?.message ?? 'Invalid framework.');
      return;
    }
    try {
      await onUpdateFramework(parsed.data);
      setEditingFw(false);
    } catch (err) {
      setFwError(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            key: 'prds',
            label: `PRDs Bucket (${prds.length})`,
            icon: BookOpen,
          },
          {
            key: 'roadmap',
            label: `Roadmap & Ingestion (${roadmap.length})`,
            icon: GitBranch,
          },
          {
            key: 'framework',
            label: 'Decision Framework & Sprint Ranking',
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
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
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

      {/* 1. PRDs BUCKET */}
      {subTab === 'prds' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowPrdForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                {showPrdForm ? 'Close PRD Editor' : 'Add / Upload PRD'}
              </button>
            </div>
          )}

          {showPrdForm && isAdmin && (
            <form
              onSubmit={submitPrd}
              className="space-y-3 rounded-2xl surface-card p-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  New PRD in Product Bucket
                </h3>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <Upload className="h-3 w-3" />
                  Import .md / .txt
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
                  placeholder="PRD-005"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  required
                  value={prdTitle}
                  onChange={(e) => setPrdTitle(e.target.value)}
                  placeholder="PRD Title"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
                />
                <select
                  value={prdTeam}
                  onChange={(e) => setPrdTeam(e.target.value as TeamName)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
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
                  <option value="Draft">Draft</option>
                  <option value="In Review">In Review</option>
                  <option value="Approved">Approved</option>
                  <option value="Archived">Archived</option>
                </select>
                <input
                  type="text"
                  required
                  value={prdSummary}
                  onChange={(e) => setPrdSummary(e.target.value)}
                  placeholder="One-line summary..."
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] sm:col-span-3"
                />
              </div>

              <textarea
                rows={5}
                required
                value={prdContent}
                onChange={(e) => setPrdContent(e.target.value)}
                placeholder="# PRD Markdown content..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
              />

              {prdError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {prdError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
                >
                  Save PRD to Bucket
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="space-y-2.5 lg:col-span-2">
              {prds.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPrd(p)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    selectedPrd?.id === p.id
                      ? 'border-[var(--accent)] bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                      {p.code}
                    </span>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                      {p.status} · {p.ownerTeam}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                    {p.title}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                    {p.summary}
                  </p>
                </button>
              ))}
            </div>

            <div className="rounded-2xl surface-card p-5 lg:col-span-3">
              {selectedPrd ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                      {selectedPrd.code} · {selectedPrd.ownerTeam}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Updated by {selectedPrd.updatedBy}
                    </span>
                  </div>
                  <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                    {selectedPrd.title}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {selectedPrd.summary}
                  </p>
                  <pre className="whitespace-pre-wrap rounded-xl bg-[var(--bg-elevated)] p-4 font-mono-tabular text-xs leading-relaxed text-[var(--text-primary)]">
                    {selectedPrd.content}
                  </pre>
                  {selectedPrd.linkedRequestIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Linked Requests:
                      </span>
                      {selectedPrd.linkedRequestIds.map((rid) => {
                        const found = requests.find((r) => r.id === rid);
                        if (!found) return null;
                        return (
                          <button
                            key={rid}
                            type="button"
                            onClick={() => onJumpToRequest(found.id)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono-tabular text-[11px] text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                          >
                            {found.displayId}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  Select a PRD from the bucket to read its specification.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. ROADMAP & INGESTION */}
      {subTab === 'roadmap' && (
        <div className="space-y-5">
          {isAdmin && (
            <form
              onSubmit={submitRoadmapIngest}
              className="space-y-3 rounded-2xl surface-card p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Ingest Existing Roadmap Document (.md, .csv, or pasted outline)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Parsed items feed the quarterly roadmap lanes and the AI Alignment Engine&apos;s overlap check.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]">
                  <Upload className="h-3.5 w-3.5" />
                  Upload .md / .csv / .txt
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
                  placeholder="Source document name"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <div className="flex items-center text-xs text-[var(--text-muted)] sm:col-span-2">
                  Preview detected{' '}
                  <strong className="mx-1 text-[var(--accent)]">
                    {parsedPreview.length}
                  </strong>{' '}
                  roadmap item(s) ready to ingest.
                </div>
              </div>

              <textarea
                rows={4}
                value={rawRoadmap}
                onChange={(e) => setRawRoadmap(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
              />

              {rmError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {rmError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={ingesting || parsedPreview.length === 0}
                  className="rounded-xl bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                >
                  {ingesting
                    ? 'Ingesting...'
                    : `Ingest ${parsedPreview.length} Roadmap Item(s)`}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {ROADMAP_QUARTERS.map((q) => {
              const items = roadmap.filter((r) => r.quarter === q);
              return (
                <div key={q} className="rounded-2xl surface-card p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                    <span className="font-semibold text-xs uppercase tracking-wider text-[var(--text-primary)]">
                      {q}
                    </span>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {items.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                        No items ingested for {q}.
                      </p>
                    ) : (
                      items.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                              {item.code}
                            </span>
                            <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                              {item.status}
                            </span>
                          </div>
                          <div className="mt-1 font-medium text-[var(--text-primary)]">
                            {item.title}
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                            {item.ownerTeam} · {item.sourceDoc}
                          </div>
                        </div>
                      ))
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
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl surface-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <Layers className="h-3.5 w-3.5" />
                  Sprint Capacity: {framework.sprintCapacityPoints} pts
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
                    setEditingFw(true);
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Edit Weights
                </button>
              )}
            </div>

            {editingFw ? (
              <form onSubmit={submitFramework} className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={fwName}
                    onChange={(e) => setFwName(e.target.value)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={fwCap}
                    onChange={(e) => setFwCap(Number(e.target.value))}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  value={fwDesc}
                  onChange={(e) => setFwDesc(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
                />
                {fwCriteria.map((c, idx) => (
                  <div
                    key={c.id}
                    className="grid gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 sm:grid-cols-4"
                  >
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) =>
                        setFwCriteria((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs sm:col-span-3"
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
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                    />
                  </div>
                ))}
                {fwError && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {fwError}
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingFw(false)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--pill-active-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
                  >
                    Save Framework
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5">
                {framework.criteria.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {c.name}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        {c.weight}%
                      </span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {c.description}
                    </p>
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Guide: {c.scaleGuide}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl surface-card p-5 space-y-3">
            <div>
              <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                Sprint Planning Candidate Ranking
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Open requests ranked automatically by weighted AI alignment &amp; framework score. Click any row to inspect or schedule.
              </p>
            </div>

            <div className="space-y-2">
              {sprintRanking.slice(0, 10).map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onJumpToRequest(r.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left text-xs hover:border-[var(--accent)] cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[var(--text-muted)]">
                        #{idx + 1}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {r.displayId}
                      </span>
                      <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                        {r.team} · {r.status}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-medium text-[var(--text-primary)]">
                      {r.title}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono-tabular text-sm font-semibold text-[var(--accent)]">
                      {r.aiAssessment?.alignmentScore ?? 0}/100
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {r.aiAssessment?.suggestedPriority ?? 'Unscored'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
