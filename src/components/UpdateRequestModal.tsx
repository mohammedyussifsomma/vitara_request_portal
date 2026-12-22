'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  TEAMS,
  type PrdDocument,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
  type TimingType,
} from '@/domain/types';
import { deriveReviewDate, resolveReviewDate } from '@/domain/reviewDate';
import {
  formatValidationError,
  PRE_PLANNED_STATUSES,
  PRODUCT_EDITABLE_STATUSES,
  updateRequestSchema,
} from '@/domain/validation';
import { translateStatus, translateTeam } from '@/domain/i18n';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

interface UpdateRequestModalProps {
  request: RequestRecord | null;
  prds: PrdDocument[];
  roadmap: RoadmapItem[];
  onClose: () => void;
  onSave: (input: {
    requestId: string;
    status: RequestRecord['status'];
    timingType: TimingType;
    timingLabel: string | null;
    timingEndDate: string | null;
    nextReview: string | null;
    nextReviewDate?: string | null;
    priority: string;
    roadmapLink: string | null;
    complianceCheck: boolean;
    complianceNote: string | null;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    linkedPrdIds: string[];
    linkedRoadmapId: string | null;
    reason: string;
  }) => Promise<unknown>;
}

const MAX_UNITS = 6;
const MAX_PRDS = 10;

export function UpdateRequestModal({
  request,
  prds,
  roadmap,
  onClose,
  onSave,
}: UpdateRequestModalProps) {
  const { lang } = useLanguage();
  const [status, setStatus] = useState<RequestRecord['status']>('Under review');
  const [timingType, setTimingType] = useState<TimingType>('not_estimated');
  const [timingLabel, setTimingLabel] = useState('');
  const [timingEndDate, setTimingEndDate] = useState('');
  const [nextReview, setNextReviewLabel] = useState('');
  const [nextReviewDate, setNextReviewDate] = useState('');
  const [priority, setPriority] = useState('Not yet assigned');
  const [roadmapLink, setRoadmapLink] = useState('');
  const [linkedRoadmapId, setLinkedRoadmapId] = useState<string>('');
  const [linkedPrdIds, setLinkedPrdIds] = useState<string[]>([]);
  const [impactedUnits, setImpactedUnits] = useState<TeamName[]>([]);
  const [complianceCheck, setComplianceCheck] = useState(false);
  const [complianceNote, setComplianceNote] = useState('');
  const [visibility, setVisibility] = useState<'team' | 'restricted'>('team');
  const [reason, setReason] = useState('');
  const [legacyTimingAdjusted, setLegacyTimingAdjusted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!request) return;
    const initialStatus =
      request.status === 'Withdrawn' ? 'Under review' : request.status;
    const hasLegacyCommittedOnPrePlanned =
      (PRE_PLANNED_STATUSES as readonly string[]).includes(initialStatus) &&
      request.timingType === 'committed';
    const safeInitialTiming: TimingType = hasLegacyCommittedOnPrePlanned
      ? request.timingLabel && request.timingLabel.trim().length >= 2
        ? 'provisional'
        : 'not_estimated'
      : request.timingType;

    setStatus(initialStatus);
    setTimingType(safeInitialTiming);
    setLegacyTimingAdjusted(hasLegacyCommittedOnPrePlanned);
    setTimingLabel(request.timingLabel ?? '');
    setTimingEndDate(request.timingEndDate ?? '');
    setNextReviewLabel(request.nextReview ?? '');
    setNextReviewDate(
      resolveReviewDate(
        request.nextReview,
        request.nextReviewDate,
        new Date(request.latestUpdateAt)
      ) ?? ''
    );
    setPriority(request.priority);
    setRoadmapLink(request.roadmapLink ?? '');
    setLinkedRoadmapId(request.linkedRoadmapId ?? '');
    setLinkedPrdIds(
      request.visibility === 'restricted' ? [] : request.linkedPrdIds ?? []
    );
    setImpactedUnits((request.impactedUnitNames ?? []).slice(0, MAX_UNITS));
    setComplianceCheck(request.complianceCheck);
    setComplianceNote(request.complianceNote ?? '');
    setVisibility(request.visibility);
    setReason('');
    setError(null);
    setSaving(false);
  }, [request]);

  const storedReviewDate = request
    ? resolveReviewDate(
        request.nextReview,
        request.nextReviewDate,
        new Date(request.latestUpdateAt)
      )
    : null;
  // Left untouched, an overdue review is saved as is and stays flagged
  const keepsOverdueReview =
    storedReviewDate !== null &&
    nextReviewDate === storedReviewDate &&
    nextReview === (request?.nextReview ?? '') &&
    storedReviewDate < new Date().toISOString().slice(0, 10);

  const roadmapSuggestion =
    request?.aiAssessment?.roadmapOverlap?.slice(0, 160) ?? null;

  // Editing the label proposes the matching calendar date, which stays editable
  const setNextReview = (label: string) => {
    setNextReviewLabel(label);
    setNextReviewDate(deriveReviewDate(label, new Date()) ?? '');
  };

  const isPrePlanned = (PRE_PLANNED_STATUSES as readonly string[]).includes(
    status
  );

  const handleStatusChange = (nextStatus: RequestRecord['status']) => {
    setStatus(nextStatus);
    setLegacyTimingAdjusted(false);
    if (nextStatus === 'Declined') {
      setTimingType('not_estimated');
      setTimingLabel('');
      setTimingEndDate('');
      setNextReview('');
    } else if (nextStatus === 'Done') {
      setNextReview('');
      if (timingType !== 'not_estimated' && timingLabel.trim().length < 2) {
        setTimingType('not_estimated');
        setTimingLabel('');
        setTimingEndDate('');
      }
    } else if (
      (PRE_PLANNED_STATUSES as readonly string[]).includes(nextStatus) &&
      timingType === 'committed'
    ) {
      setTimingType(
        timingLabel.trim().length >= 2 ? 'provisional' : 'not_estimated'
      );
    }
  };

  const handleTimingTypeChange = (nextType: TimingType) => {
    if (nextType === 'committed' && isPrePlanned) return;
    setLegacyTimingAdjusted(false);
    setTimingType(nextType);
    if (nextType !== 'not_estimated') {
      setNextReview('');
    }
  };

  const togglePrd = (id: string) => {
    setLinkedPrdIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PRDS) return prev;
      return [...prev, id];
    });
  };

  const toggleUnit = (u: TeamName) => {
    setImpactedUnits((prev) => {
      if (prev.includes(u)) return prev.filter((x) => x !== u);
      if (prev.length >= MAX_UNITS) return prev;
      return [...prev, u];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request) return;
    setError(null);

    const isDeclined = status === 'Declined';
    const isDone = status === 'Done';
    const effectiveTimingType: TimingType = isDeclined
      ? 'not_estimated'
      : isDone && timingType !== 'not_estimated' && timingLabel.trim().length < 2
        ? 'not_estimated'
        : timingType;
    const effectiveNextReview =
      isDeclined || isDone || effectiveTimingType !== 'not_estimated'
        ? null
        : nextReview.trim() || nextReviewDate || null;

    const effectiveLinkedPrdIds =
      visibility === 'restricted' ? [] : linkedPrdIds;

    const parsed = updateRequestSchema.safeParse({
      requestId: request.id,
      status: status === 'Withdrawn' ? 'Under review' : status,
      timingType: effectiveTimingType,
      timingLabel:
        effectiveTimingType === 'not_estimated' ? null : timingLabel,
      timingEndDate:
        effectiveTimingType === 'not_estimated' ? null : timingEndDate || null,
      nextReview: effectiveNextReview,
      nextReviewDate:
        effectiveNextReview && !keepsOverdueReview
          ? nextReviewDate || null
          : null,
      priority,
      roadmapLink: roadmapLink || null,
      complianceCheck,
      complianceNote: complianceCheck ? complianceNote : null,
      visibility,
      impactedUnits,
      linkedPrdIds: effectiveLinkedPrdIds,
      linkedRoadmapId: linkedRoadmapId || null,
      reason,
    });

    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...parsed.data,
        impactedUnits,
        linkedPrdIds: effectiveLinkedPrdIds,
        linkedRoadmapId: linkedRoadmapId || null,
      });
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      open={Boolean(request)}
      onClose={onClose}
      labelledBy="update-request-title"
      maxWidthClass="max-w-2xl"
    >
      {request && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                {request.displayId} · {translateTeam(request.team, lang)}
              </span>
              <h2
                id="update-request-title"
                className="mt-0.5 font-serif-editorial text-xl font-medium text-[var(--text-primary)]"
              >
                {lang === 'fr'
                  ? 'Mettre à jour statut, délais et liens'
                  : 'Update status, timing & roadmap links'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={
                lang === 'fr'
                  ? 'Fermer la fenêtre de mise à jour'
                  : 'Close update dialog'
              }
              className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr' ? 'Statut' : 'Status'}
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    handleStatusChange(
                      e.target.value as RequestRecord['status']
                    )
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {PRODUCT_EDITABLE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {translateStatus(s, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr' ? 'Priorité' : 'Priority label'}
                </label>
                <input
                  type="text"
                  required
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            {status === 'Declined' ? (
              <div className="rounded-xl p-3 text-xs badge-warning">
                {lang === 'fr'
                  ? 'Les demandes refusées effacent automatiquement les estimations et dates de revue. Fournissez une explication claire ci-dessous (au moins 10 caractères).'
                  : 'Declined requests automatically clear timing estimates and next review dates. Provide a clear explanation below (minimum 10 characters).'}
              </div>
            ) : status === 'Done' ? (
              <div className="rounded-xl p-3 text-xs badge-success">
                {lang === 'fr'
                  ? 'Cette demande est marquée Terminée. Les champs de prochaine revue sont automatiquement effacés.'
                  : 'This request is marked Done. Next review reminders are automatically cleared.'}
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    {lang === 'fr'
                      ? 'Mode de délai honnête'
                      : 'Honest timing mode'}
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      {
                        key: 'not_estimated',
                        label: lang === 'fr' ? 'Non estimée' : 'Not estimated',
                      },
                      {
                        key: 'provisional',
                        label:
                          lang === 'fr'
                            ? 'Estimation provisoire'
                            : 'Provisional estimate',
                      },
                      {
                        key: 'committed',
                        label:
                          lang === 'fr' ? 'Date confirmée' : 'Committed date',
                      },
                    ].map((opt) => {
                      const optDisabled =
                        opt.key === 'committed' && isPrePlanned;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={optDisabled}
                          onClick={() =>
                            handleTimingTypeChange(opt.key as TimingType)
                          }
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            timingType === opt.key
                              ? 'badge-accent'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {legacyTimingAdjusted && (
                    <div className="mt-2 rounded-xl px-3 py-2 text-[11px] badge-warning">
                      {lang === 'fr'
                        ? 'Cette fiche portait une date confirmée alors qu’elle n’est pas encore planifiée. Elle a été ajustée en mode honnête (Estimation provisoire ou Non estimée) pour respecter les règles Vitara.'
                        : 'This legacy record had a committed date while unscheduled. Timing was adjusted to an honest Provisional estimate / Not estimated mode before saving.'}
                    </div>
                  )}
                  {isPrePlanned && (
                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                      {lang === 'fr'
                        ? 'Les demandes Soumises, En examen ou En réserve ne peuvent pas porter de date confirmée. Passez-les d’abord en Planifiée ou En cours.'
                        : 'Submitted, Under review, and Backlog items cannot carry a committed delivery date. Move the request to Planned or In progress first.'}
                    </p>
                  )}
                </div>

                {timingType === 'not_estimated' ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="next-review-label"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      {lang === 'fr'
                        ? 'Prochaine date ou cycle de revue'
                        : 'Next review date or cycle'}
                    </label>
                    <input
                      id="next-review-label"
                      type="text"
                      value={nextReview}
                      onChange={(e) => setNextReview(e.target.value)}
                      placeholder={
                        lang === 'fr'
                          ? 'ex. Cycle de planification janvier ou Tri hebdomadaire (jeu)'
                          : 'e.g., January planning cycle or Weekly triage (Thu)'
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="next-review-date"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      {lang === 'fr'
                        ? 'Signaler si non revue après le'
                        : 'Flag if not reviewed by'}
                    </label>
                    <input
                      id="next-review-date"
                      type="date"
                      value={nextReviewDate}
                      onChange={(e) => setNextReviewDate(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  {keepsOverdueReview && (
                    <p className="rounded-xl px-3 py-2 text-[11px] badge-warning sm:col-span-2">
                      {lang === 'fr'
                        ? 'Cette revue est en retard. Choisissez une nouvelle date pour retirer le signalement.'
                        : 'This review is overdue. Choose a new date to clear the flag.'}
                    </p>
                  )}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        {timingType === 'committed'
                          ? lang === 'fr'
                            ? 'Date de livraison confirmée *'
                            : 'Committed delivery date *'
                          : lang === 'fr'
                            ? 'Fenêtre provisoire *'
                            : 'Provisional window *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={timingLabel}
                        onChange={(e) => setTimingLabel(e.target.value)}
                        placeholder={
                          timingType === 'committed'
                            ? lang === 'fr'
                              ? 'ex. 15 janv. 2027'
                              : 'e.g., 15 Jan 2027'
                            : lang === 'fr'
                              ? 'ex. Cycle S2, 12 janv. au 23 janv. 2027'
                              : 'e.g., Sprint S2, 12 Jan to 23 Jan 2027'
                        }
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        {lang === 'fr'
                          ? 'Date de fin estimée (pour les rappels de mise à jour)'
                          : 'Window end date (for needs-update alerts)'}
                      </label>
                      <input
                        type="date"
                        value={timingEndDate}
                        onChange={(e) => setTimingEndDate(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Lien feuille de route'
                    : 'Roadmap item link'}
                </label>
                <select
                  value={linkedRoadmapId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setLinkedRoadmapId(id);
                    const found = roadmap.find((r) => r.id === id);
                    setRoadmapLink(
                      found ? `${found.code} · ${found.title}` : ''
                    );
                  }}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="">
                    {lang === 'fr'
                      ? 'Aucun / Texte personnalisé ci-dessous'
                      : 'None / Custom text below'}
                  </option>
                  {roadmap.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      {rm.code} · {rm.title} ({rm.quarter})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Libellé feuille de route personnalisé'
                    : 'Roadmap label override'}
                </label>
                <input
                  type="text"
                  value={roadmapLink}
                  onChange={(e) => setRoadmapLink(e.target.value)}
                  placeholder="e.g., F11 · HR commissions reporting"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
                {roadmapSuggestion && roadmapSuggestion !== roadmapLink && (
                  <button
                    type="button"
                    onClick={() => setRoadmapLink(roadmapSuggestion)}
                    className="mt-1.5 text-left text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {lang === 'fr'
                      ? `Utiliser la suggestion IA : ${roadmapSuggestion}`
                      : `Use AI suggestion: ${roadmapSuggestion}`}
                  </button>
                )}
              </div>
            </div>

            {prds.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                  <span>
                    {lang === 'fr'
                      ? 'Spécifications produit liées'
                      : 'Linked Product Specs'}
                  </span>
                  {visibility !== 'restricted' && (
                    <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      {linkedPrdIds.length}/{MAX_PRDS} max
                    </span>
                  )}
                </div>
                {visibility === 'restricted' ? (
                  <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
                    {lang === 'fr'
                      ? 'Les demandes restreintes ne peuvent pas être liées aux Spécifications produit partagées.'
                      : 'Restricted requests cannot be linked to shared Product Specs.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {prds.map((p) => {
                      const active = linkedPrdIds.includes(p.id);
                      const disabled =
                        !active && linkedPrdIds.length >= MAX_PRDS;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => togglePrd(p.id)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            active
                              ? 'badge-accent'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {p.code}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                <span>
                  {lang === 'fr'
                    ? 'Unités concernées nécessitant une validation'
                    : 'Impacted units requiring confirmation'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {impactedUnits.length}/{MAX_UNITS} max
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TEAMS.map((u) => {
                  const active = impactedUnits.includes(u);
                  const disabled = !active && impactedUnits.length >= MAX_UNITS;
                  return (
                    <button
                      key={u}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleUnit(u)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'badge-accent'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {translateTeam(u, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={complianceCheck}
                  onChange={(e) => setComplianceCheck(e.target.checked)}
                  className="rounded accent-[var(--accent)]"
                />
                {lang === 'fr'
                  ? 'Signaler pour vérification conformité / protection des données'
                  : 'Flag for Compliance / Data-handling check'}
              </label>
              {complianceCheck && (
                <textarea
                  rows={2}
                  required
                  value={complianceNote}
                  onChange={(e) => setComplianceNote(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? 'Expliquez le point de conformité ou l’approbation requise...'
                      : 'Explain the compliance consideration or approval needed...'
                  }
                  className="mt-2 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr' ? 'Visibilité' : 'Visibility'}
                </label>
                <select
                  value={visibility}
                  onChange={(e) => {
                    const nextVis = e.target.value as 'team' | 'restricted';
                    setVisibility(nextVis);
                    if (nextVis === 'restricted') {
                      setLinkedPrdIds([]);
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="team">
                    {lang === 'fr' ? 'Toute l’équipe' : 'Team-wide'}
                  </option>
                  <option value="restricted">
                    {lang === 'fr' ? 'Restreinte' : 'Restricted'}
                  </option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'Explication pour l’historique et les abonnés *'
                  : 'Explanation for change log & watchers *'}
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'Expliquez ce qui a changé et pourquoi (affiché dans l’historique et envoyé aux personnes qui suivent la demande)...'
                    : 'Explain what changed and why (visible on the request timeline and sent to watchers)...'
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            {error && (
              <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                {lang === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? lang === 'fr'
                    ? 'Enregistrement...'
                    : 'Saving...'
                  : lang === 'fr'
                    ? 'Enregistrer et notifier'
                    : 'Save & Notify Watchers'}
              </button>
            </div>
          </form>
        </>
      )}
    </ModalFrame>
  );
}
