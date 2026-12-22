'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Link2,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { getAlignmentTierExplanation } from '@/domain/explanations';
import {
  formatHistoryChangeValue,
  formatHistoryFieldLabel,
  translatePriority,
  translateRole,
  translateTeam,
  translateTier,
} from '@/domain/i18n';
import { isOpenStatus, type computeNeedsUpdate } from '@/domain/staleness';
import type {
  AiSettings,
  HistoryEntry,
  PrdDocument,
  RequestRecord,
  TeamName,
  UnitImpactStatus,
  VisionConfig,
} from '@/domain/types';
import type { ActivePersona } from '@/hooks/usePortalState';
import { subscribeToHistory } from '@/lib/api';
import { copyTextToClipboard } from '@/lib/clipboard';
import { draftPrdWithFirebaseAi } from '@/lib/firebaseAi';
import { useLanguage } from '../LanguageProvider';
import { DialogCloseButton, useReturnFocus } from './RequestDialog';
import { StatusLabel, TimingLabel } from './RequestLabels';

interface RequestDetailsProps {
  request: RequestRecord;
  staleness: ReturnType<typeof computeNeedsUpdate>;
  prds: PrdDocument[];
  vision: VisionConfig;
  aiSettings: AiSettings;
  persona: ActivePersona;
  isAdmin: boolean;
  isLive: boolean;
  sandboxHistory: HistoryEntry[];
  onClose: () => void;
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

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Property({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** Mount with a request to open, unmount to close. */
export function RequestDetails({
  request: req,
  staleness,
  prds,
  vision,
  aiSettings,
  persona,
  isAdmin,
  isLive,
  sandboxHistory,
  onClose,
  onEdit,
  onDecline,
  onWithdraw,
  onToggleWatch,
  onRespondUnit,
  onRescore,
  onDraftPrd,
  onShowToast,
  onError,
}: RequestDetailsProps) {
  const { lang, t, formatDate } = useLanguage();
  const fr = lang === 'fr';
  const returnFocus = useReturnFocus();
  const [liveHistory, setLiveHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [unitNoteDraft, setUnitNoteDraft] = useState<Record<string, string>>(
    {}
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isLive) return;
    setHistoryLoading(true);
    return subscribeToHistory(
      req.id,
      (entries) => {
        setLiveHistory(entries);
        setHistoryLoading(false);
      },
      (msg) => {
        setHistoryLoading(false);
        onError(msg);
      }
    );
  }, [req.id, isLive, onError]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const history = isLive ? liveHistory : sandboxHistory;

  const run = async (key: string, action: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await action();
    } catch (err) {
      onError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const copyLink = async () => {
    const url = `${window.location.origin}/?req=${encodeURIComponent(req.displayId)}`;
    if (await copyTextToClipboard(url)) {
      setCopied(true);
      onShowToast?.('Request link copied to clipboard.');
    } else {
      onShowToast?.('Could not copy link.', 'error');
    }
  };

  const respondUnit = (
    unit: TeamName,
    decision: Exclude<UnitImpactStatus, 'pending'>
  ) =>
    run(`unit-${unit}`, async () => {
      await onRespondUnit({
        requestId: req.id,
        unit,
        decision,
        note: unitNoteDraft[unit]?.trim() || null,
      });
      setUnitNoteDraft((d) => ({ ...d, [unit]: '' }));
    });

  const isWatching = req.watchers.includes(persona.uid);
  const isOpen = isOpenStatus(req.status);
  // Owners can withdraw. Product Admins can too when the request came from a
  // Google Form or Chat, because those have no signed-in owner.
  const canWithdraw =
    isOpen &&
    (req.requesterUid === persona.uid ||
      (isAdmin &&
        (req.requesterUid === 'google-form-intake' ||
          req.requesterUid === 'google-chat-intake' ||
          req.source === 'Google Form' ||
          req.source === 'Google Chat')));
  const canUpdate = isAdmin && req.status !== 'Withdrawn';
  const isScorable =
    isAdmin && req.status !== 'Withdrawn' && req.status !== 'Declined';
  const linkedPrds =
    req.visibility === 'restricted'
      ? []
      : prds.filter(
          (p) =>
            req.linkedPrdIds.includes(p.id) || p.linkedRequestIds.includes(req.id)
        );
  const ai = req.aiAssessment;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={returnFocus}
        className="w-full gap-0 overflow-y-auto text-sm data-[state=open]:duration-200 sm:max-w-2xl"
      >
        <div className="space-y-5 p-5 sm:p-6">
          <header className="space-y-1.5 pr-10">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
              <span className="tabular-nums">{req.displayId}</span>
              <StatusLabel status={req.status} className="text-foreground" />
              {req.visibility === 'restricted' && (
                <Badge variant="warning">
                  {fr ? 'Restreinte' : 'Restricted'}
                </Badge>
              )}
            </div>
            <SheetTitle className="text-xl leading-snug">{req.title}</SheetTitle>
          </header>

          <div className="flex flex-wrap items-center gap-2">
            {canUpdate && (
              <Button type="button" size="sm" onClick={() => onEdit(req)}>
                {fr ? 'Mettre à jour la demande' : 'Update request'}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyAction === 'watch'}
              aria-pressed={isWatching}
              onClick={() => void run('watch', () => onToggleWatch(req.id))}
            >
              {isWatching ? <BellRing className="text-primary" /> : <Bell />}
              {isWatching
                ? fr
                  ? `Suivie (${req.watchers.length})`
                  : `Watching (${req.watchers.length})`
                : fr
                  ? `Suivre (${req.watchers.length})`
                  : `Watch (${req.watchers.length})`}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copyLink()}
            >
              {copied ? <Check className="text-primary" /> : <Link2 />}
              {copied
                ? fr
                  ? 'Lien copié'
                  : 'Link copied'
                : fr
                  ? 'Copier le lien'
                  : 'Copy link'}
            </Button>
            {isScorable && req.visibility !== 'restricted' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction === 'prd'}
                onClick={() =>
                  void run('prd', async () => {
                    await onDraftPrd(
                      await draftPrdWithFirebaseAi(
                        req,
                        vision,
                        aiSettings,
                        isLive,
                        lang
                      )
                    );
                  })
                }
              >
                {busyAction === 'prd'
                  ? fr
                    ? 'Rédaction en cours...'
                    : 'Drafting spec...'
                  : fr
                    ? 'Rédiger la spécification produit avec l’IA'
                    : 'Draft Product Spec with AI'}
              </Button>
            )}
            {canWithdraw && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onWithdraw(req)}
              >
                {fr ? 'Retirer la demande' : 'Withdraw request'}
              </Button>
            )}
            {isAdmin && isOpen && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onDecline(req)}
                className="text-destructive hover:text-destructive"
              >
                {fr ? 'Refuser' : 'Decline'}
              </Button>
            )}
          </div>

          {staleness.needed && staleness.reason && (
            <Alert variant="warning">
              <TriangleAlert />
              <AlertTitle>
                {fr ? 'Mise à jour requise' : 'Needs an update'}
              </AlertTitle>
              <AlertDescription>{staleness.reason}</AlertDescription>
            </Alert>
          )}

          {req.complianceCheck && (
            <Alert variant="danger">
              <ShieldAlert />
              <AlertTitle>
                {fr ? 'Vérification conformité' : 'Compliance check'}
              </AlertTitle>
              <AlertDescription>
                {req.complianceNote ||
                  (fr
                    ? 'Signalée pour vérification des règles de conformité et de gestion des données Vitara.'
                    : 'Flagged for Vitara compliance and data-handling verification.')}
              </AlertDescription>
            </Alert>
          )}

          <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 border-t pt-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Property label={fr ? 'Délai prévu' : 'When to expect it'}>
              <TimingLabel request={req} />
              {req.timingType === 'not_estimated' && req.nextReview && (
                <div className="text-muted-foreground">
                  {fr ? 'Prochaine revue :' : 'Next review:'} {req.nextReview}
                  {req.nextReviewDate &&
                    req.nextReviewDate !== req.nextReview &&
                    (fr
                      ? ` (au plus tard le ${formatDate(req.nextReviewDate)})`
                      : ` (by ${formatDate(req.nextReviewDate)})`)}
                </div>
              )}
            </Property>
            <Property label={fr ? 'Priorité' : 'Priority'}>
              {translatePriority(req.priority, lang)}
            </Property>
            <Property label={fr ? 'Demandé par' : 'Requested by'}>
              {req.requesterName} · {translateTeam(req.team, lang)}
            </Property>
            <Property label={fr ? 'Soumise le' : 'Submitted'}>
              {formatDate(req.createdAt)} · {req.source}
            </Property>
            <Property label={fr ? 'Feuille de route' : 'Roadmap'}>
              {req.roadmapLink || (
                <span className="text-muted-foreground">
                  {fr ? 'Pas encore reliée' : 'Not yet linked'}
                </span>
              )}
            </Property>
            {linkedPrds.length > 0 && (
              <Property label={fr ? 'Spécifications' : 'Product specs'}>
                {linkedPrds.map((p) => (
                  <div key={p.id}>
                    {p.code} · {p.title}
                  </div>
                ))}
              </Property>
            )}
          </dl>

          <Section title={fr ? 'Dernière mise à jour' : 'Latest update'}>
            <p className="leading-relaxed">{req.latestUpdate}</p>
            <p className="text-muted-foreground">
              {fr
                ? `${formatDate(req.latestUpdateAt)}, par ${req.latestUpdateBy}`
                : `${formatDate(req.latestUpdateAt)}, by ${req.latestUpdateBy}`}
            </p>
          </Section>

          <Section title={fr ? 'Le problème' : 'Problem'}>
            <p className="leading-relaxed whitespace-pre-line">{req.problem}</p>
          </Section>

          <Section title={fr ? 'Validation des unités' : 'Unit checks'}>
            {req.impactedUnits.length === 0 ? (
              <p className="text-muted-foreground">
                {fr
                  ? 'Aucune validation inter-unités assignée.'
                  : 'No cross-unit checks assigned.'}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {req.impactedUnits.map((ui) => {
                  const canRespond =
                    isOpen &&
                    (isAdmin ||
                      (persona.role === 'unit_lead' && persona.unit === ui.unit));
                  const busy = busyAction === `unit-${ui.unit}`;
                  return (
                    <li key={ui.unit} className="space-y-2 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {translateTeam(ui.unit, lang)}
                        </span>
                        {ui.status === 'confirmed' ? (
                          <Badge variant="success">
                            {fr ? 'Confirmée' : 'Confirmed'}
                          </Badge>
                        ) : ui.status === 'flagged' ? (
                          <Badge variant="danger">
                            {fr ? 'Signalée' : 'Flagged'}
                          </Badge>
                        ) : (
                          <Badge variant="outline">
                            {fr ? 'En attente' : 'Pending'}
                          </Badge>
                        )}
                      </div>
                      {ui.note && (
                        <p className="text-muted-foreground">
                          {ui.note}
                          {ui.leadName && ` (${ui.leadName})`}
                        </p>
                      )}
                      {canRespond && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            type="text"
                            aria-label={
                              fr
                                ? `Note pour ${translateTeam(ui.unit, 'fr')}`
                                : `Note for ${ui.unit}`
                            }
                            value={unitNoteDraft[ui.unit] ?? ''}
                            onChange={(e) =>
                              setUnitNoteDraft((d) => ({
                                ...d,
                                [ui.unit]: e.target.value,
                              }))
                            }
                            placeholder={
                              fr
                                ? 'Note (obligatoire pour signaler)'
                                : 'Note (required to flag)'
                            }
                            className="h-8 min-w-40 flex-1"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void respondUnit(ui.unit, 'confirmed')}
                          >
                            {fr ? 'Confirmer' : 'Confirm'}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void respondUnit(ui.unit, 'flagged')}
                          >
                            {fr ? 'Signaler' : 'Flag'}
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          {ai && (
            <Section
              title={fr ? 'Score d’alignement IA' : 'AI alignment score'}
              aside={
                <div className="flex items-center gap-2">
                  <span
                    className="font-medium tabular-nums"
                    title={getAlignmentTierExplanation(ai.alignmentTier, lang).body}
                  >
                    {ai.alignmentScore}/100 ·{' '}
                    {translateTier(ai.alignmentTier, lang)}
                  </span>
                  {isScorable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={busyAction === 'rescore'}
                      onClick={() =>
                        void run('rescore', () => onRescore(req.id))
                      }
                    >
                      <RefreshCw />
                      {fr ? 'Réévaluer' : 'Re-score'}
                    </Button>
                  )}
                </div>
              }
            >
              <p className="leading-relaxed">{ai.rationale}</p>
              {ai.roadmapOverlap && ai.roadmapOverlap !== req.roadmapLink && (
                <p className="text-muted-foreground">
                  {fr
                    ? `Lien possible avec la feuille de route, non confirmé : ${ai.roadmapOverlap}`
                    : `Possible roadmap match, not confirmed: ${ai.roadmapOverlap}`}
                </p>
              )}
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 pt-1">
                {ai.frameworkBreakdown.map((fb) => (
                  <div key={fb.criterion} className="contents">
                    <dt className="text-muted-foreground">
                      {fb.criterion} ({fb.weight}%)
                    </dt>
                    <dd className="text-right tabular-nums">{fb.score}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-muted-foreground">
                {fr ? `Évalué par ${ai.engine}` : `Scored by ${ai.engine}`}
              </p>
            </Section>
          )}

          <Section title={fr ? 'Historique' : 'History'}>
            {historyLoading ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                {fr
                  ? 'Chargement de l’historique...'
                  : 'Loading activity history...'}
              </p>
            ) : history.length === 0 ? (
              <p className="text-muted-foreground">
                {fr
                  ? `Soumission initiale enregistrée le ${formatDate(req.createdAt)}.`
                  : `Initial submission recorded on ${formatDate(req.createdAt)}.`}
              </p>
            ) : (
              <ol className="space-y-4">
                {history.map((entry) => (
                  <li key={entry.id} className="space-y-1">
                    <p>
                      <span className="font-medium">{entry.actorName}</span>{' '}
                      <span className="text-muted-foreground">
                        {translateRole(entry.actorRole, lang)} ·{' '}
                        {formatDate(entry.createdAt)}
                      </span>
                    </p>
                    <p>{entry.reason}</p>
                    {entry.changes.map((ch, idx) => (
                      <p key={idx} className="text-muted-foreground">
                        {formatHistoryFieldLabel(ch.field, lang)}:{' '}
                        {formatHistoryChangeValue(ch.field, ch.from, lang)} →{' '}
                        {formatHistoryChangeValue(ch.field, ch.to, lang)}
                      </p>
                    ))}
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
        <DialogCloseButton
          label={
            fr ? 'Fermer les détails de la demande' : 'Close request details'
          }
        />
      </SheetContent>
    </Sheet>
  );
}
