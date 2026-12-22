'use client';

import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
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
import { ModalFrame } from './ModalFrame';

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

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      labelledBy="submit-request-title"
      maxWidthClass="max-w-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="submit-request-title"
            className="font-serif-editorial text-2xl font-medium text-[var(--text-primary)]"
          >
            {lang === 'fr' ? 'Soumettre une nouvelle demande' : 'Submit a new request'}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {lang === 'fr'
              ? 'Reçoit automatiquement un numéro unique, un score d’alignement IA et notifie les chefs d’unité concernés.'
              : "Automatically assigned a unique request number, scored against Vitara's Vision & Roadmap, and routed to impacted Unit Leads."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={
            lang === 'fr'
              ? 'Fermer la fenêtre de soumission'
              : 'Close submit request dialog'
          }
          className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <label className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              {lang === 'fr'
                ? 'Rédiger automatiquement depuis une idée ou un message (IA)'
                : 'Auto-draft from a rough idea or chat message (AI)'}
            </span>
            {aiDraftEngine && (
              <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                {aiDraftEngine}
              </span>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={roughIdea}
              onChange={(e) => setRoughIdea(e.target.value)}
              placeholder={
                lang === 'fr'
                  ? 'Collez un message ou une idée, ex. Finance & Logistique ont besoin d’alertes d’écart de poids...'
                  : 'Paste a message or idea, e.g., Finance & Logistics need automated bag weight mismatch alerts...'
              }
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              disabled={aiDrafting || roughIdea.trim().length < 5}
              onClick={async () => {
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
              }}
              className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50 btn-tactile cursor-pointer"
            >
              {aiDrafting
                ? lang === 'fr'
                  ? 'Rédaction...'
                  : 'Drafting...'
                : lang === 'fr'
                  ? 'Pré-remplir'
                  : 'Auto-fill'}
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            {lang === 'fr' ? 'Titre de la demande *' : 'Request title *'}
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              lang === 'fr'
                ? 'ex. Améliorer le rapprochement d’inventaire entre TreeSyt et Finance'
                : 'e.g., Improve inventory reconciliation across TreeSyt and Finance'
            }
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'fr' ? 'Équipe demandeuse *' : 'Requesting team *'}
            </label>
            <select
              value={team}
              onChange={(e) => setTeam(e.target.value as TeamName)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              {TEAMS.map((t) => (
                <option key={t} value={t}>
                  {translateTeam(t, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'fr' ? 'Priorité demandeur' : 'Requester priority'}
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              {REQUESTER_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {translatePriority(p, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'fr' ? 'Visibilité' : 'Visibility'}
            </label>
            <select
              value={visibility}
              onChange={(e) =>
                setVisibility(e.target.value as 'team' | 'restricted')
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="team">
                {lang === 'fr' ? 'Toute l’équipe (Par défaut)' : 'Team-wide (Default)'}
              </option>
              <option value="restricted">
                {lang === 'fr'
                  ? 'Restreinte (Demandeur + Produit + Chefs d’unité)'
                  : 'Restricted (Owner + Product + Unit Leads)'}
              </option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            {lang === 'fr'
              ? 'Problème ou besoin opérationnel *'
              : 'Problem or operational need *'}
          </label>
          <textarea
            required
            rows={4}
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder={
              lang === 'fr'
                ? 'Expliquez ce qui pose problème ou manque aujourd’hui, le processus touché et l’impact...'
                : 'Explain what is broken or missing today, which workflow is affected, and the business impact...'
            }
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>
              {lang === 'fr'
                ? 'Autres unités concernées à notifier (détection IA incluse)'
                : 'Other impacted units to notify (AI also auto-detects)'}
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {impactedUnits.length}/{MAX_UNITS} max
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEAMS.map((u) => {
              const selected = impactedUnits.includes(u);
              const disabled = !selected && impactedUnits.length >= MAX_UNITS;
              return (
                <button
                  key={u}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleUnit(u)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selected
                      ? 'badge-accent'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {translateTeam(u, lang)}
                </button>
              );
            })}
          </div>
        </div>

        {livePreview && (
          isLive && !hasLiveVision ? (
            <div className="rounded-2xl p-4 text-xs badge-accent">
              <div className="flex items-center gap-1.5 font-semibold">
                <Sparkles className="h-3.5 w-3.5" />
                {lang === 'fr'
                  ? 'Évaluation IA à la soumission'
                  : 'Automatic AI Alignment on Submit'}
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'Votre demande sera évaluée automatiquement côté serveur par rapport à la Vision d’entreprise et la Feuille de route en direct dès sa soumission.'
                  : 'Your request will be scored automatically against Vitara’s live Company Vision and Roadmap as soon as you submit.'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl p-4 text-xs badge-accent">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-3.5 w-3.5" />
                  {lang === 'fr'
                    ? 'Aperçu en direct de l’alignement IA'
                    : 'Live AI Alignment Preview'}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {livePreview.alignmentScore}/100 ·{' '}
                  {translateTier(livePreview.alignmentTier, lang)}
                </span>
              </div>
              <p className="mt-1.5 text-[var(--text-secondary)]">
                {livePreview.rationale}
              </p>
              {livePreview.impactedUnits.length > 0 && (
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Unités détectées automatiquement :'
                    : 'Auto-detected unit checks:'}{' '}
                  {livePreview.impactedUnits
                    .map((u) => translateTeam(u, lang))
                    .join(', ')}
                </p>
              )}
            </div>
          )
        )}

        {error && (
          <div className="rounded-xl px-3 py-2 text-xs badge-danger">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            {lang === 'fr' ? 'Annuler' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? lang === 'fr'
                ? 'Évaluation et envoi...'
                : 'Scoring & Submitting...'
              : lang === 'fr'
                ? 'Soumettre la demande'
                : 'Submit request'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
