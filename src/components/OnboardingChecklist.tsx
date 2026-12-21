'use client';

import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getOnboardingChecklist,
  type OnboardingState,
  type OnboardingStep,
  type OnboardingTabKey,
} from '@/domain/onboarding';
import { translateRole } from '@/domain/i18n';
import type { UserRole } from '@/domain/types';
import { useLanguage } from './LanguageProvider';

const STEP_FR: Record<
  string,
  { title: string; description: string; ctaLabel: string }
> = {
  emp_explore: {
    title: 'Explorer les demandes de l’équipe',
    description:
      'Filtrez par équipe, statut ou score IA pour voir les travaux en cours.',
    ctaLabel: 'Parcourir',
  },
  emp_submit: {
    title: 'Tester la soumission assistée IA',
    description:
      'Transformez une idée ou un message en demande structurée et évaluée.',
    ctaLabel: 'Rédiger avec IA',
  },
  emp_watch: {
    title: 'Suivre une demande ouverte',
    description:
      'Cliquez sur le marque-page d’une carte pour être averti dès que son statut ou délai évolue.',
    ctaLabel: 'Choisir',
  },
  emp_vision: {
    title: 'Consulter la Vision et priorités',
    description:
      'Découvrez les priorités trimestrielles de Vitara pour comprendre les scores d’alignement.',
    ctaLabel: 'Ouvrir Vision',
  },
  ul_check: {
    title: 'Repérer les demandes en attente d’unité',
    description:
      'Filtrez la file pour voir les demandes ouvertes en attente de votre département.',
    ctaLabel: 'Voir validations',
  },
  ul_respond: {
    title: 'Confirmer ou signaler un impact d’unité',
    description:
      'Ouvrez les détails d’une demande et enregistrez la décision de votre unité.',
    ctaLabel: 'Ouvrir alertes',
  },
  ul_watch: {
    title: 'Suivre une demande clé',
    description:
      'Cliquez sur le marque-page d’une carte pour suivre les mises à jour de délai.',
    ctaLabel: 'Voir demandes',
  },
  ul_notifs: {
    title: 'Consulter vos alertes chef d’unité',
    description:
      'Restez informé dès qu’une nouvelle demande mentionne votre unité.',
    ctaLabel: 'Notifications',
  },
  adm_stale: {
    title: 'Revoir les éléments « Mise à jour requise »',
    description:
      'Vérifiez les demandes dont l’estimation provisoire est dépassée.',
    ctaLabel: 'Voir en retard',
  },
  adm_product: {
    title: 'Gérer Spécifications et candidats de cycle',
    description:
      'Consultez le classement de priorité et rédigez une Spécification avec l’IA.',
    ctaLabel: 'Espace Produit',
  },
  adm_vision: {
    title: 'Vérifier Vision et poids des priorités',
    description:
      'Confirmez les priorités trimestrielles qui alimentent le score IA automatique.',
    ctaLabel: 'Ouvrir Vision',
  },
  adm_tools: {
    title: 'Essayer Excel ou l’import Google Doc',
    description:
      'Téléchargez un classeur 4 feuilles ou importez un document Google partagé.',
    ctaLabel: 'IA & Outils',
  },
  sa_users: {
    title: 'Gérer les rôles et accès d’équipe',
    description:
      'Assignez Employé, Chef d’unité, Admin Produit ou Super Admin.',
    ctaLabel: 'Admin & Accès',
  },
  sa_ai: {
    title: 'Configurer les paramètres IA Vitara',
    description:
      'Choisissez le mode IA et activez le tri automatique.',
    ctaLabel: 'Assistant IA',
  },
  sa_connectors: {
    title: 'Connecter Google Chat ou Slack',
    description:
      'Ajoutez un lien de connexion pour les mises à jour automatiques.',
    ctaLabel: 'Outils connectés',
  },
  sa_sweep: {
    title: 'Lancer la vérification hebdomadaire',
    description:
      'Envoyez les alertes de délais dépassés et consultez les journaux.',
    ctaLabel: 'Contrôle hebdo',
  },
};

interface OnboardingChecklistProps {
  role: UserRole;
  state: OnboardingState;
  allowedTabs?: OnboardingTabKey[];
  onToggleStep: (stepId: string) => void;
  onRunStepAction: (step: OnboardingStep) => void;
  onOpenTutorial: () => void;
  onToggleCollapse: () => void;
  onDismiss: () => void;
}

export function OnboardingChecklist({
  role,
  state,
  allowedTabs,
  onToggleStep,
  onRunStepAction,
  onOpenTutorial,
  onToggleCollapse,
  onDismiss,
}: OnboardingChecklistProps) {
  const { lang } = useLanguage();
  const allSteps = getOnboardingChecklist(role);
  const steps = allowedTabs
    ? allSteps.filter((s) => allowedTabs.includes(s.targetTab))
    : allSteps;
  const completedCount = steps.filter((s) =>
    state.completedStepIds.includes(s.id)
  ).length;
  const totalCount = steps.length;
  const progress = {
    completed: completedCount,
    total: totalCount,
    percent:
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
    allDone: totalCount > 0 && completedCount === totalCount,
  };
  const roleLabel = translateRole(role, lang);

  return (
    <section
      aria-label={
        lang === 'fr'
          ? 'Liste de démarrage du portail'
          : 'Getting started onboarding checklist'
      }
      className="rounded-3xl surface-card p-4 shadow-sm sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
          >
            <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              {lang === 'fr' ? 'Démarrage' : 'Onboarding'} &middot; {roleLabel}
            </span>
          </span>

          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              {progress.completed} / {progress.total}{' '}
              {lang === 'fr' ? 'terminées' : 'completed'}
            </span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progress.percent}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenTutorial}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] cursor-pointer"
          >
            <Sparkles className="h-3 w-3 text-[var(--accent)]" />
            {lang === 'fr' ? 'Écrans du guide' : 'Tutorial screens'}
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!state.checklistCollapsed}
            aria-label={
              state.checklistCollapsed
                ? lang === 'fr'
                  ? 'Déplier la liste de démarrage'
                  : 'Expand onboarding checklist'
                : lang === 'fr'
                  ? 'Réduire la liste de démarrage'
                  : 'Collapse onboarding checklist'
            }
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
          >
            {state.checklistCollapsed ? (
              <>
                <span>{lang === 'fr' ? 'Déplier' : 'Expand'}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                <span>{lang === 'fr' ? 'Réduire' : 'Collapse'}</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={
              lang === 'fr'
                ? 'Masquer la liste de démarrage'
                : 'Dismiss onboarding checklist'
            }
            className="rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!state.checklistCollapsed && (
        <div className="mt-4">
          {progress.allDone ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
              }}
            >
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">
                  {lang === 'fr'
                    ? `Vous êtes prêt(e) en tant que ${roleLabel} !`
                    : `You’re all set up as ${roleLabel}!`}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Vous pouvez relancer la visite interactive à tout moment depuis le bouton ? ou le menu du compte.'
                    : 'You can replay the interactive tour anytime from the ? help button or the account menu.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenTutorial}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  {lang === 'fr' ? 'Revoir la visite' : 'Replay tour'}
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="rounded-full px-3 py-1.5 text-[11px] font-bold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {lang === 'fr' ? 'Masquer' : 'Dismiss'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step) => {
                const done = state.completedStepIds.includes(step.id);
                const frStep = lang === 'fr' ? STEP_FR[step.id] : undefined;
                const displayTitle = frStep?.title ?? step.title;
                const displayDesc = frStep?.description ?? step.description;
                const displayCta = frStep?.ctaLabel ?? step.ctaLabel;
                return (
                  <div
                    key={step.id}
                    className={`flex min-w-0 flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition-colors ${
                      done
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]/50'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleStep(step.id)}
                        aria-pressed={done}
                        aria-label={
                          lang === 'fr'
                            ? `Marquer « ${displayTitle} » comme ${
                                done ? 'incomplète' : 'terminée'
                              }`
                            : `Mark "${displayTitle}" ${
                                done ? 'incomplete' : 'complete'
                              }`
                        }
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer"
                        style={{
                          backgroundColor: done
                            ? 'var(--accent)'
                            : 'var(--bg-surface)',
                          borderColor: done
                            ? 'var(--accent)'
                            : 'var(--border-strong)',
                          color: done ? 'var(--accent-contrast)' : 'transparent',
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold leading-snug ${
                            done
                              ? 'text-[var(--text-secondary)] line-through'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {displayTitle}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                          {displayDesc}
                        </p>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onRunStepAction(step)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent-border)] cursor-pointer"
                      >
                        <span>{displayCta}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
