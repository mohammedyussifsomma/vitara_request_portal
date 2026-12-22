'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import {
  REQUESTER_PRIORITIES,
  TEAMS,
  type AiSettings,
  type DecisionFramework,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import { createRequestSchema, formatValidationError } from '@/domain/validation';
import {
  translatePriority,
  translateTeam,
  translateTier,
} from '@/domain/i18n';
import { extractErrorMessage } from '@/lib/api';
import { draftRequestWithFirebaseAi } from '@/lib/firebaseAi';
import { useLanguage } from './LanguageProvider';
import { Field, RequestDialog, UnitPicker } from './requests/RequestDialog';

interface SubmitRequestModalProps {
  open: boolean;
  onClose: () => void;
  vision: VisionConfig;
  hasLiveVision?: boolean;
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  aiSettings: AiSettings;
  isLive: boolean;
  prefill?: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
    visibility?: 'team' | 'restricted';
    source?: string;
  } | null;
  onSubmit: (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source?: string;
  }) => Promise<unknown>;
}

const MAX_UNITS = 6;

export function SubmitRequestModal({
  open,
  onClose,
  vision,
  hasLiveVision = true,
  roadmap,
  framework,
  aiSettings,
  isLive,
  prefill,
  onSubmit,
}: SubmitRequestModalProps) {
  const { lang } = useLanguage();
  const fr = lang === 'fr';
  const [roughIdea, setRoughIdea] = useState('');
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiDraftEngine, setAiDraftEngine] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [team, setTeam] = useState<TeamName>('Ops');
  const [priority, setPriority] = useState<string>('Not yet assigned');
  const [visibility, setVisibility] = useState<'team' | 'restricted'>('team');
  const [impactedUnits, setImpactedUnits] = useState<TeamName[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && prefill) {
      setTitle(prefill.title.slice(0, 160));
      setProblem(prefill.problem.slice(0, 3000));
      setTeam(prefill.team);
      setPriority(prefill.priority || 'Requester scored P1');
      setVisibility(prefill.visibility ?? 'team');
      setImpactedUnits([prefill.team]);
      setAiDraftEngine(
        prefill.source
          ? lang === 'fr'
            ? `Depuis ${prefill.source}`
            : `From ${prefill.source}`
          : lang === 'fr'
            ? 'Brouillon pré-rempli'
            : 'Prefilled Draft'
      );
      return;
    }
    if (!open) {
      setRoughIdea('');
      setAiDraftEngine(null);
      setTitle('');
      setProblem('');
      setTeam('Ops');
      setPriority('Not yet assigned');
      setVisibility('team');
      setImpactedUnits([]);
      setError(null);
      setSubmitting(false);
    }
  }, [open, prefill, lang]);

  const livePreview = useMemo(() => {
    if (title.trim().length < 5 || problem.trim().length < 10) return null;
    return computeDeterministicAlignment(
      {
        title,
        problem,
        team,
        priority,
        requestedImpactedUnits: impactedUnits,
      },
      vision,
      roadmap,
      framework
    );
  }, [title, problem, team, priority, impactedUnits, vision, roadmap, framework]);

  const toggleUnit = (u: TeamName) => {
    setImpactedUnits((prev) => {
      if (prev.includes(u)) return prev.filter((x) => x !== u);
      if (prev.length >= MAX_UNITS) return prev;
      return [...prev, u];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = createRequestSchema.safeParse({
      title,
      problem,
      team,
      priority,
      visibility,
      impactedUnits,
      source: prefill?.source || 'VitaraRequestPortal',
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillFromRoughIdea = async () => {
    setAiDrafting(true);
    setError(null);
    try {
      const res = await draftRequestWithFirebaseAi(
        roughIdea,
        vision,
        roadmap,
        framework,
        aiSettings,
        isLive && visibility !== 'restricted',
        lang
      );
      setTitle(res.title);
      setProblem(res.problem);
      setTeam(res.team);
      setPriority(res.priority);
      setImpactedUnits(res.impactedUnits.slice(0, MAX_UNITS));
      setAiDraftEngine(
        visibility === 'restricted'
          ? lang === 'fr'
            ? 'Vitara IA (Local · Confidentiel)'
            : 'Vitara AI (Local · Confidential)'
          : res.engine
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setAiDrafting(false);
    }
  };

  if (!open) return null;

  return (
    <RequestDialog
      onClose={onClose}
      title={fr ? 'Soumettre une nouvelle demande' : 'Submit a new request'}
      description={
        fr
          ? 'Vous recevrez un numéro de demande. Les chefs des unités concernées seront notifiés.'
          : 'You will get a request number, and the leads of affected units will be notified.'
      }
      closeLabel={
        fr ? 'Fermer la fenêtre de soumission' : 'Close submit request dialog'
      }
      className="sm:max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          label={
            fr
              ? 'Partir d’un message (facultatif)'
              : 'Start from a message (optional)'
          }
          hint={
            aiDraftEngine ??
            (fr
              ? 'L’IA remplit le formulaire. Vérifiez-le avant d’envoyer.'
              : 'AI fills in the form below. Check it before you submit.')
          }
          className="border-b pb-5"
        >
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                type="text"
                value={roughIdea}
                onChange={(e) => setRoughIdea(e.target.value)}
                placeholder={
                  fr
                    ? 'Collez un message ou une idée...'
                    : 'Paste a message or idea...'
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={aiDrafting || roughIdea.trim().length < 5}
                onClick={() => void fillFromRoughIdea()}
              >
                {aiDrafting
                  ? fr
                    ? 'Rédaction...'
                    : 'Drafting...'
                  : fr
                    ? 'Pré-remplir'
                    : 'Auto-fill'}
              </Button>
            </div>
          )}
        </Field>

        <Field label={fr ? 'Titre de la demande *' : 'Request title *'}>
          {(id) => (
            <Input
              id={id}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                fr
                  ? 'ex. Améliorer le rapprochement d’inventaire entre TreeSyt et Finance'
                  : 'e.g., Improve inventory reconciliation across TreeSyt and Finance'
              }
            />
          )}
        </Field>

        <Field
          label={
            fr
              ? 'Problème ou besoin opérationnel *'
              : 'Problem or operational need *'
          }
        >
          {(id) => (
            <Textarea
              id={id}
              required
              rows={4}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              placeholder={
                fr
                  ? 'Expliquez ce qui pose problème ou manque aujourd’hui, le processus touché et l’impact...'
                  : 'Explain what is broken or missing today, which workflow is affected, and the business impact...'
              }
              className="min-h-28"
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={fr ? 'Équipe demandeuse *' : 'Requesting team *'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={team}
                onChange={(e) => setTeam(e.target.value as TeamName)}
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {translateTeam(t, lang)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>

          <Field label={fr ? 'Priorité demandeur' : 'Your priority'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {REQUESTER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {translatePriority(p, lang)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>

          <Field label={fr ? 'Visibilité' : 'Visibility'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as 'team' | 'restricted')
                }
              >
                <option value="team">
                  {fr ? 'Toute l’équipe (Par défaut)' : 'Team-wide (Default)'}
                </option>
                <option value="restricted">
                  {fr
                    ? 'Restreinte (Demandeur + Produit + Chefs d’unité)'
                    : 'Restricted (Owner + Product + Unit Leads)'}
                </option>
              </NativeSelect>
            )}
          </Field>
        </div>

        <UnitPicker
          label={
            fr ? 'Autres unités concernées à notifier' : 'Other affected units to notify'
          }
          options={TEAMS.map((u) => ({
            value: u,
            label: translateTeam(u, lang),
          }))}
          selected={impactedUnits}
          max={MAX_UNITS}
          onToggle={toggleUnit}
        />

        {livePreview && (
          <div className="space-y-1 rounded-lg border bg-muted/50 p-3 text-sm">
            {isLive && !hasLiveVision ? (
              <p className="text-muted-foreground">
                {fr
                  ? 'Votre demande sera évaluée par rapport à la Vision et à la Feuille de route dès sa soumission.'
                  : 'Your request will be scored against the Company Vision and Roadmap when you submit it.'}
              </p>
            ) : (
              <>
                <p className="flex flex-wrap justify-between gap-2 font-medium">
                  <span>
                    {fr ? 'Alignement estimé' : 'Estimated alignment'}
                  </span>
                  <span className="tabular-nums">
                    {livePreview.alignmentScore}/100 ·{' '}
                    {translateTier(livePreview.alignmentTier, lang)}
                  </span>
                </p>
                <p className="text-muted-foreground">{livePreview.rationale}</p>
                {livePreview.impactedUnits.length > 0 && (
                  <p className="text-muted-foreground">
                    {fr
                      ? 'Unités détectées automatiquement :'
                      : 'Units detected automatically:'}{' '}
                    {livePreview.impactedUnits
                      .map((u) => translateTeam(u, lang))
                      .join(', ')}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {fr ? 'Annuler' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? fr
                ? 'Évaluation et envoi...'
                : 'Submitting...'
              : fr
                ? 'Soumettre la demande'
                : 'Submit request'}
          </Button>
        </DialogFooter>
      </form>
    </RequestDialog>
  );
}
