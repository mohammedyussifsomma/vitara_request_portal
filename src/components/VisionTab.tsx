'use client';

import { useMemo, useState } from 'react';
import {
  Compass,
  Edit3,
  ExternalLink,
  FileText,
  Trash2,
  Upload,
} from 'lucide-react';
import { getConceptExplanation } from '@/domain/explanations';
import { translateTeam } from '@/domain/i18n';
import {
  TEAMS,
  type RequestRecord,
  type TeamName,
  type VisionConfig,
  type VisionPriority,
} from '@/domain/types';
import {
  formatValidationError,
  isValidHttpsUrl,
  updateVisionConfigSchema,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';
import {
  DonutChart,
  HorizontalBarChart,
  VITARA_CHART_GRADIENTS,
} from './PortalCharts';

interface VisionTabProps {
  vision: VisionConfig;
  requests: RequestRecord[];
  isAdmin: boolean;
  onSaveVision: (
    next: Omit<VisionConfig, 'id' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
}

const MAX_PRIORITIES = 8;

function parseKeywordsString(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 15);
}

export function VisionTab({
  vision,
  requests,
  isAdmin,
  onSaveVision,
}: VisionTabProps) {
  const { lang } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [visionStatement, setVisionStatement] = useState(vision.visionStatement);
  const [missionSummary, setMissionSummary] = useState(vision.missionSummary);
  const [quarterLabel, setQuarterLabel] = useState(vision.quarterLabel);
  const [documentTitle, setDocumentTitle] = useState(vision.documentTitle);
  const [documentContent, setDocumentContent] = useState(vision.documentContent);
  const [externalDocUrl, setExternalDocUrl] = useState(
    vision.externalDocUrl ?? ''
  );
  const [priorities, setPriorities] = useState<VisionPriority[]>(
    vision.topPriorities
  );
  // Keep raw comma-separated keyword text while typing so commas/spaces never fight the cursor
  const [keywordDrafts, setKeywordDrafts] = useState<Record<string, string>>(
    {}
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setVisionStatement(vision.visionStatement);
    setMissionSummary(vision.missionSummary);
    setQuarterLabel(vision.quarterLabel);
    setDocumentTitle(vision.documentTitle);
    setDocumentContent(vision.documentContent);
    setExternalDocUrl(vision.externalDocUrl ?? '');
    setPriorities(vision.topPriorities);
    const drafts: Record<string, string> = {};
    for (const p of vision.topPriorities) {
      drafts[p.id] = p.keywords.join(', ');
    }
    setKeywordDrafts(drafts);
    setError(null);
    setEditing(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const clampedTitle = file.name.trim().slice(0, 120);
      setDocumentTitle(clampedTitle.length >= 2 ? clampedTitle : 'Vision.md');
      setDocumentContent(text.slice(0, 20000));
    } finally {
      e.target.value = '';
    }
  };

  const addPriority = () => {
    if (priorities.length >= MAX_PRIORITIES) return;
    const newId = `vp-${Date.now()}`;
    const defaultKeywords = ['treesyt', 'workflow'];
    setPriorities((p) => [
      ...p,
      {
        id: newId,
        title:
          lang === 'fr'
            ? 'Nouvelle priorité stratégique'
            : 'New Strategic Priority',
        description:
          lang === 'fr'
            ? 'Décrivez le résultat opérationnel attendu...'
            : 'Describe target operational outcome...',
        ownerTeam: 'Ops',
        weight: 15,
        keywords: defaultKeywords,
      },
    ]);
    setKeywordDrafts((d) => ({ ...d, [newId]: defaultKeywords.join(', ') }));
  };

  const removePriority = (id: string) => {
    if (priorities.length <= 1) return;
    setPriorities((prev) => prev.filter((item) => item.id !== id));
    setKeywordDrafts((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const commitKeywordDraft = (id: string) => {
    const raw = keywordDrafts[id] ?? '';
    const parsed = parseKeywordsString(raw);
    setPriorities((prev) =>
      prev.map((item) => (item.id === id ? { ...item, keywords: parsed } : item))
    );
    setKeywordDrafts((prev) => ({ ...prev, [id]: parsed.join(', ') }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedPriorities = priorities.map((p) => ({
      ...p,
      keywords:
        keywordDrafts[p.id] !== undefined
          ? parseKeywordsString(keywordDrafts[p.id])
          : p.keywords,
    }));

    const parsed = updateVisionConfigSchema.safeParse({
      visionStatement,
      missionSummary,
      quarterLabel,
      topPriorities: normalizedPriorities,
      documentTitle,
      documentContent,
      externalDocUrl: externalDocUrl.trim() || null,
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }

    setSaving(true);
    try {
      await onSaveVision(parsed.data);
      setEditing(false);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const safeExternalUrl =
    vision.externalDocUrl && isValidHttpsUrl(vision.externalDocUrl)
      ? vision.externalDocUrl
      : null;

  const weightSegments = useMemo(() => {
    return vision.topPriorities.map((p, idx) => {
      const pal = VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
      return {
        key: p.id,
        label: p.title,
        value: p.weight,
        colorFrom: pal.from,
        colorTo: pal.to,
        hint:
          lang === 'fr'
            ? `${translateTeam(p.ownerTeam, 'fr')} porte cette priorité (poids de ${p.weight}%).`
            : `${p.ownerTeam} owns this priority (${p.weight}% scoring weight).`,
      };
    });
  }, [vision.topPriorities, lang]);

  const alignedBars = useMemo(() => {
    return vision.topPriorities.map((p, idx) => {
      const pal = VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
      const count = requests.filter((r) =>
        r.aiAssessment?.matchedPriorities.includes(p.title)
      ).length;
      return {
        key: p.id,
        label: p.title,
        value: count,
        badge: lang === 'fr' ? `${p.weight}%` : `${p.weight}% wt`,
        colorFrom: pal.from,
        colorTo: pal.to,
        hint:
          lang === 'fr'
            ? `${count} demande(s) alignée(s) avec « ${p.title} » via : ${p.keywords.slice(0, 4).join(', ')}.`
            : `${count} request(s) match "${p.title}" via keywords: ${p.keywords.slice(0, 4).join(', ')}.`,
      };
    });
  }, [vision.topPriorities, requests, lang]);

  const totalWeight = useMemo(
    () => vision.topPriorities.reduce((acc, p) => acc + p.weight, 0),
    [vision.topPriorities]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-3xl surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold badge-accent">
              <Compass className="h-3.5 w-3.5" />
              {vision.quarterLabel}
            </span>
            <h3 className="mt-3 font-serif-editorial text-2xl font-medium leading-snug text-[var(--text-primary)]">
              {vision.visionStatement}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {vision.missionSummary}
            </p>
            {safeExternalUrl && !editing && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                {lang === 'fr'
                  ? 'Ouvrir le document externe de Charte Vision'
                  : 'Open external Vision Charter document'}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {isAdmin && !editing && (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              {lang === 'fr'
                ? 'Modifier Vision et priorités'
                : 'Edit Vision & Top Priorities'}
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-3xl surface-card p-5 sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr' ? 'Libellé du trimestre / cycle' : 'Quarter / Cycle Label'}
              </label>
              <input
                type="text"
                value={quarterLabel}
                onChange={(e) => setQuarterLabel(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'Lien vers le document Vision (optionnel)'
                  : 'Link to Vision Document (optional)'}
              </label>
              <input
                type="url"
                value={externalDocUrl}
                onChange={(e) => setExternalDocUrl(e.target.value)}
                placeholder="https://docs.google.com/..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'fr'
                ? 'Déclaration de Vision d’entreprise'
                : 'Company Vision Statement'}
            </label>
            <textarea
              rows={2}
              value={visionStatement}
              onChange={(e) => setVisionStatement(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'fr' ? 'Résumé de la mission' : 'Mission Summary'}
            </label>
            <textarea
              rows={2}
              value={missionSummary}
              onChange={(e) => setMissionSummary(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {lang === 'fr'
                  ? `Priorités majeures (${priorities.length}/${MAX_PRIORITIES} · utilisées par la notation IA Vitara)`
                  : `Top Priorities (${priorities.length}/${MAX_PRIORITIES} · Used by Vitara AI Scoring)`}
              </span>
              <button
                type="button"
                disabled={priorities.length >= MAX_PRIORITIES}
                onClick={addPriority}
                className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {lang === 'fr' ? '+ Ajouter une priorité' : '+ Add Priority'}
              </button>
            </div>

            {priorities.map((p, idx) => (
              <div
                key={p.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-[11px] font-semibold uppercase text-[var(--accent)]">
                    {lang === 'fr'
                      ? `Priorité #${idx + 1}`
                      : `Priority #${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    disabled={priorities.length <= 1}
                    onClick={() => removePriority(p.id)}
                    aria-label={
                      lang === 'fr'
                        ? `Retirer la priorité ${p.title}`
                        : `Remove priority ${p.title}`
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    {lang === 'fr' ? 'Retirer' : 'Remove'}
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Titre de la priorité' : 'Priority Title'}
                    </label>
                    <input
                      type="text"
                      value={p.title}
                      onChange={(e) =>
                        setPriorities((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, title: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={
                        lang === 'fr' ? 'Titre de la priorité' : 'Priority title'
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Équipe responsable' : 'Owner Team'}
                    </label>
                    <select
                      value={p.ownerTeam}
                      onChange={(e) =>
                        setPriorities((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  ownerTeam: e.target.value as TeamName,
                                }
                              : item
                          )
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      {TEAMS.map((t) => (
                        <option key={t} value={t}>
                          {translateTeam(t, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Poids (5–100)' : 'Weight (5–100)'}
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={p.weight}
                      onChange={(e) =>
                        setPriorities((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, weight: Number(e.target.value) }
                              : item
                          )
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Description' : 'Description'}
                    </label>
                    <input
                      type="text"
                      value={p.description}
                      onChange={(e) =>
                        setPriorities((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, description: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={
                        lang === 'fr'
                          ? 'Résultat opérationnel attendu'
                          : 'Operational outcome description'
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      {lang === 'fr'
                        ? 'Mots-clés IA (séparés par des virgules)'
                        : 'AI Keywords (comma-separated, min 2 chars each)'}
                    </label>
                    <input
                      type="text"
                      value={keywordDrafts[p.id] ?? p.keywords.join(', ')}
                      onChange={(e) =>
                        setKeywordDrafts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      onBlur={() => commitKeywordDraft(p.id)}
                      placeholder="inventory, treesyt, qr, warehouse"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? `Contenu du document Vision (${documentTitle})`
                  : `Vision Document Content (${documentTitle})`}
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]">
                <Upload className="h-3 w-3" />
                {lang === 'fr' ? 'Importer .md / .txt' : 'Upload .md / .txt'}
                <input
                  type="file"
                  accept=".md,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={6}
              value={documentContent}
              onChange={(e) => setDocumentContent(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-xl px-3 py-2 text-xs badge-danger">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              {lang === 'fr' ? 'Annuler' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
            >
              {saving
                ? lang === 'fr'
                  ? 'Enregistrement...'
                  : 'Saving...'
                : lang === 'fr'
                  ? 'Enregistrer Vision et priorités'
                  : 'Save Vision & Priorities'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <DonutChart
              title={
                lang === 'fr'
                  ? 'Répartition du poids des priorités'
                  : 'Priority Weight Allocation'
              }
              subtitle={
                lang === 'fr'
                  ? 'Poids de chaque objectif d’entreprise dans le score d’alignement IA'
                  : 'How heavily each company goal shapes AI alignment scores'
              }
              helpTitle={getConceptExplanation('vision_weight', lang).title}
              helpText={getConceptExplanation('vision_weight', lang).body}
              centerValue={`${totalWeight}%`}
              centerLabel={lang === 'fr' ? 'Poids total' : 'Total weight'}
              segments={weightSegments}
            />
            <HorizontalBarChart
              title={
                lang === 'fr'
                  ? 'Demandes alignées par priorité'
                  : 'Aligned Requests per Priority'
              }
              subtitle={
                lang === 'fr'
                  ? 'Nombre de demandes soumises correspondant à chaque objectif actif'
                  : 'How many submitted requests match each active company goal'
              }
              helpTitle={
                lang === 'fr' ? 'Couverture des priorités' : 'Priority Coverage'
              }
              helpText={
                lang === 'fr'
                  ? 'Indique quelles priorités d’entreprise concentrent le plus de demandes.'
                  : 'Shows which company priorities receive the most demand from teams.'
              }
              items={alignedBars}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {vision.topPriorities.map((p, idx) => {
              const alignedCount = requests.filter((r) =>
                r.aiAssessment?.matchedPriorities.includes(p.title)
              ).length;
              const tintVar = `var(--card-tint-${idx % 6})`;
              return (
                <div
                  key={p.id}
                  className="rounded-3xl surface-card p-1.5 shadow-sm card-interactive"
                >
                  <div
                    className="rounded-[20px] p-4"
                    style={{ backgroundColor: tintVar }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent)]">
                        {lang === 'fr'
                          ? `PRIORITÉ #${idx + 1} · POIDS ${p.weight}%`
                          : `PRIORITY #${idx + 1} · ${p.weight}% WEIGHT`}
                        <InfoHint
                          title={
                            getConceptExplanation('vision_weight', lang).title
                          }
                          content={
                            getConceptExplanation('vision_weight', lang).body
                          }
                          placement="top"
                        />
                      </span>
                      <span className="rounded-full border border-[var(--card-tag-border)] bg-[var(--card-tag-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                        {translateTeam(p.ownerTeam, lang)}
                      </span>
                    </div>
                    <h4 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                      {p.title}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {p.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-[11px] text-[var(--text-muted)]">
                    <div className="flex flex-wrap gap-1">
                      {p.keywords.slice(0, 6).map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[var(--text-secondary)]"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {lang === 'fr'
                        ? `${alignedCount} demande(s) alignée(s)`
                        : `${alignedCount} aligned request(s)`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="min-w-0 rounded-3xl surface-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <FileText className="h-4 w-4 text-[var(--accent)]" />
                {vision.documentTitle}
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                {lang === 'fr'
                  ? `Mis à jour par ${vision.updatedBy}`
                  : `Updated by ${vision.updatedBy}`}
              </span>
            </div>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-2xl bg-[var(--bg-elevated)] p-4 font-mono-tabular text-xs leading-relaxed text-[var(--text-secondary)]">
              {vision.documentContent}
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
