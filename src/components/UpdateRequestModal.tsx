'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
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
import {
  ChoiceButton,
  Field,
  RequestDialog,
  UnitPicker,
} from './requests/RequestDialog';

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
  const fr = lang === 'fr';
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
  const latestLinksRef = useRef({ prds, roadmap });
  latestLinksRef.current = { prds, roadmap };

  useEffect(() => {
    if (!request) return;
    const { prds: currentPrds, roadmap: currentRoadmap } =
      latestLinksRef.current;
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
    const inferredRoadmapId =
      request.linkedRoadmapId ??
      currentRoadmap.find((rm) => rm.linkedRequestIds.includes(request.id))
        ?.id ??
      '';
    setLinkedRoadmapId(
      request.visibility === 'restricted' ? '' : inferredRoadmapId
    );
    const inferredPrdIds = Array.from(
      new Set([
        ...(request.linkedPrdIds ?? []),
        ...currentPrds
          .filter((p) => p.linkedRequestIds.includes(request.id))
          .map((p) => p.id),
      ])
    ).slice(0, MAX_PRDS);
    setLinkedPrdIds(
      request.visibility === 'restricted' ? [] : inferredPrdIds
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
    const effectiveLinkedRoadmapId =
      visibility === 'restricted' ? null : linkedRoadmapId || null;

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
      linkedRoadmapId: effectiveLinkedRoadmapId,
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
        linkedRoadmapId: effectiveLinkedRoadmapId,
      });
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!request) return null;

  const timingOptions: Array<{ key: TimingType; label: string }> = [
    { key: 'not_estimated', label: fr ? 'Non estimée' : 'Not estimated' },
    {
      key: 'provisional',
      label: fr ? 'Estimation provisoire' : 'Provisional estimate',
    },
    { key: 'committed', label: fr ? 'Date confirmée' : 'Committed date' },
  ];

  return (
    <RequestDialog
      onClose={onClose}
      title={
        fr
          ? `Mettre à jour ${request.displayId}`
          : `Update ${request.displayId}`
      }
      description={request.title}
      closeLabel={
        fr ? 'Fermer la fenêtre de mise à jour' : 'Close update dialog'
      }
      className="sm:max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={fr ? 'Statut' : 'Status'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={status}
                onChange={(e) =>
                  handleStatusChange(e.target.value as RequestRecord['status'])
                }
              >
                {PRODUCT_EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {translateStatus(s, lang)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label={fr ? 'Priorité' : 'Priority label'}>
            {(id) => (
              <Input
                id={id}
                type="text"
                required
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              />
            )}
          </Field>
        </div>

        {status === 'Declined' ? (
          <Alert variant="warning">
            <AlertDescription>
              {fr
                ? 'Les demandes refusées effacent automatiquement les estimations et dates de revue. Fournissez une explication claire ci-dessous (au moins 10 caractères).'
                : 'Declined requests automatically clear timing estimates and next review dates. Provide a clear explanation below (minimum 10 characters).'}
            </AlertDescription>
          </Alert>
        ) : status === 'Done' ? (
          <Alert>
            <AlertDescription>
              {fr
                ? 'Cette demande est marquée Terminée. Les champs de prochaine revue sont automatiquement effacés.'
                : 'This request is marked Done. Next review reminders are automatically cleared.'}
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4">
            <div
              role="group"
              aria-label={fr ? 'Délai prévu' : 'Timing'}
              className="space-y-1.5"
            >
              <span className="text-sm font-medium">
                {fr ? 'Délai prévu' : 'Timing'}
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                {timingOptions.map((opt) => (
                  <ChoiceButton
                    key={opt.key}
                    size="default"
                    selected={timingType === opt.key}
                    disabled={opt.key === 'committed' && isPrePlanned}
                    onClick={() => handleTimingTypeChange(opt.key)}
                  >
                    {opt.label}
                  </ChoiceButton>
                ))}
              </div>
              {isPrePlanned && (
                <p className="text-xs text-muted-foreground">
                  {fr
                    ? 'Les demandes Soumises, En examen ou En réserve ne peuvent pas porter de date confirmée. Passez-les d’abord en Planifiée ou En cours.'
                    : 'Submitted, Under review, and Backlog items cannot carry a committed delivery date. Move the request to Planned or In progress first.'}
                </p>
              )}
            </div>

            {legacyTimingAdjusted && (
              <Alert variant="warning">
                <AlertDescription>
                  {fr
                    ? 'Cette fiche portait une date confirmée alors qu’elle n’est pas encore planifiée. Elle a été ajustée en Estimation provisoire ou Non estimée avant l’enregistrement.'
                    : 'This legacy record had a committed date while unscheduled. Timing was adjusted to Provisional estimate or Not estimated before saving.'}
                </AlertDescription>
              </Alert>
            )}

            {timingType === 'not_estimated' ? (
              <div className="grid items-end gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="next-review-label">
                    {fr
                      ? 'Prochaine date ou cycle de revue'
                      : 'Next review date or cycle'}
                  </Label>
                  <Input
                    id="next-review-label"
                    type="text"
                    value={nextReview}
                    onChange={(e) => setNextReview(e.target.value)}
                    placeholder={
                      fr
                        ? 'ex. Cycle de planification janvier'
                        : 'e.g., January planning cycle'
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="next-review-date">
                    {fr
                      ? 'Signaler si non revue après le'
                      : 'Flag if not reviewed by'}
                  </Label>
                  <Input
                    id="next-review-date"
                    type="date"
                    value={nextReviewDate}
                    onChange={(e) => setNextReviewDate(e.target.value)}
                  />
                </div>
                {keepsOverdueReview && (
                  <Alert variant="warning" className="sm:col-span-2">
                    <AlertDescription>
                      {fr
                        ? 'Cette revue est en retard. Choisissez une nouvelle date pour retirer le signalement.'
                        : 'This review is overdue. Choose a new date to clear the flag.'}
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            ) : (
              <div className="grid items-end gap-4 sm:grid-cols-2">
                <Field
                  label={
                    timingType === 'committed'
                      ? fr
                        ? 'Date de livraison confirmée *'
                        : 'Committed delivery date *'
                      : fr
                        ? 'Fenêtre provisoire *'
                        : 'Provisional window *'
                  }
                >
                  {(id) => (
                    <Input
                      id={id}
                      type="text"
                      required
                      value={timingLabel}
                      onChange={(e) => setTimingLabel(e.target.value)}
                      placeholder={
                        timingType === 'committed'
                          ? fr
                            ? 'ex. 15 janv. 2027'
                            : 'e.g., 15 Jan 2027'
                          : fr
                            ? 'ex. Cycle S2, 12 janv. au 23 janv. 2027'
                            : 'e.g., Sprint S2, 12 Jan to 23 Jan 2027'
                      }
                    />
                  )}
                </Field>
                <Field
                  label={
                    fr
                      ? 'Date de fin (pour les rappels)'
                      : 'Window end date (for reminders)'
                  }
                >
                  {(id) => (
                    <Input
                      id={id}
                      type="date"
                      value={timingEndDate}
                      onChange={(e) => setTimingEndDate(e.target.value)}
                    />
                  )}
                </Field>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={fr ? 'Lien feuille de route' : 'Roadmap item link'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                disabled={visibility === 'restricted'}
                value={visibility === 'restricted' ? '' : linkedRoadmapId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setLinkedRoadmapId(nextId);
                  const found = roadmap.find((r) => r.id === nextId);
                  setRoadmapLink(found ? `${found.code} · ${found.title}` : '');
                }}
              >
                <option value="">
                  {visibility === 'restricted'
                    ? fr
                      ? 'Indisponible (demande restreinte)'
                      : 'Unavailable (restricted request)'
                    : fr
                      ? 'Aucun / Texte personnalisé'
                      : 'None / Custom text'}
                </option>
                {roadmap.map((rm) => (
                  <option key={rm.id} value={rm.id}>
                    {rm.code} · {rm.title} ({rm.quarter})
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field
            label={
              fr
                ? 'Libellé feuille de route personnalisé'
                : 'Roadmap label override'
            }
          >
            {(id) => (
              <>
                <Input
                  id={id}
                  type="text"
                  value={roadmapLink}
                  onChange={(e) => setRoadmapLink(e.target.value)}
                  placeholder="e.g., F11 · HR commissions reporting"
                />
                {roadmapSuggestion && roadmapSuggestion !== roadmapLink && (
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => setRoadmapLink(roadmapSuggestion)}
                    className="h-auto p-0 text-left text-xs whitespace-normal"
                  >
                    {fr
                      ? `Utiliser la suggestion IA : ${roadmapSuggestion}`
                      : `Use AI suggestion: ${roadmapSuggestion}`}
                  </Button>
                )}
              </>
            )}
          </Field>
        </div>

        {prds.length > 0 &&
          (visibility === 'restricted' ? (
            <p className="text-sm text-muted-foreground">
              {fr
                ? 'Les demandes restreintes ne peuvent pas être liées aux Spécifications produit partagées.'
                : 'Restricted requests cannot be linked to shared Product Specs.'}
            </p>
          ) : (
            <UnitPicker
              label={
                fr ? 'Spécifications produit liées' : 'Linked Product Specs'
              }
              options={prds.map((p) => ({ value: p.id, label: p.code }))}
              selected={linkedPrdIds}
              max={MAX_PRDS}
              onToggle={togglePrd}
            />
          ))}

        <UnitPicker
          label={
            fr
              ? 'Unités concernées nécessitant une validation'
              : 'Affected units that need to confirm'
          }
          options={TEAMS.map((u) => ({
            value: u,
            label: translateTeam(u, lang),
          }))}
          selected={impactedUnits}
          max={MAX_UNITS}
          onToggle={toggleUnit}
        />

        <Field label={fr ? 'Visibilité' : 'Visibility'}>
          {(id) => (
            <NativeSelect
              id={id}
              wrapperClassName="w-full sm:w-1/2"
              value={visibility}
              onChange={(e) => {
                const nextVis = e.target.value as 'team' | 'restricted';
                setVisibility(nextVis);
                if (nextVis === 'restricted') {
                  setLinkedPrdIds([]);
                  setLinkedRoadmapId('');
                }
              }}
            >
              <option value="team">
                {fr ? 'Toute l’équipe' : 'Team-wide'}
              </option>
              <option value="restricted">
                {fr ? 'Restreinte' : 'Restricted'}
              </option>
            </NativeSelect>
          )}
        </Field>

        <div className="space-y-2">
          <Label className="leading-snug font-normal">
            <Checkbox
              checked={complianceCheck}
              onCheckedChange={(checked) => setComplianceCheck(checked === true)}
            />
            {fr
              ? 'Signaler pour vérification conformité / protection des données'
              : 'Flag for Compliance / Data-handling check'}
          </Label>
          {complianceCheck && (
            <Textarea
              rows={2}
              required
              aria-label={fr ? 'Note de conformité' : 'Compliance note'}
              value={complianceNote}
              onChange={(e) => setComplianceNote(e.target.value)}
              placeholder={
                fr
                  ? 'Expliquez le point de conformité ou l’approbation requise...'
                  : 'Explain the compliance consideration or approval needed...'
              }
            />
          )}
        </div>

        <Field
          label={
            fr
              ? 'Explication pour l’historique et les abonnés *'
              : 'What changed and why *'
          }
        >
          {(id) => (
            <Textarea
              id={id}
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                fr
                  ? 'Expliquez ce qui a changé et pourquoi (affiché dans l’historique et envoyé aux personnes qui suivent la demande)...'
                  : 'Explain what changed and why (visible on the request timeline and sent to watchers)...'
              }
            />
          )}
        </Field>

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {fr ? 'Annuler' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? fr
                ? 'Enregistrement...'
                : 'Saving...'
              : fr
                ? 'Enregistrer et notifier'
                : 'Save & Notify Watchers'}
          </Button>
        </DialogFooter>
      </form>
    </RequestDialog>
  );
}
