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
  emp_submit: {
    title: 'Soumettre ou rédiger une demande',
    description:
      'Décrivez un besoin en termes simples et laissez l’IA évaluer automatiquement son alignement.',
    ctaLabel: 'Nouvelle demande',
  },
  emp_watch: {
    title: 'Suivre une demande ouverte',
    description:
      'Cliquez sur le marque-page d’une carte pour être averti dès que son statut ou délai évolue.',
    ctaLabel: 'Voir les demandes',
  },
  emp_vision: {
    title: 'Consulter la Vision et priorités',
    description:
      'Découvrez les priorités trimestrielles de Vitara pour comprendre les scores d’alignement.',
    ctaLabel: 'Ouvrir Vision',
  },
  emp_notifs: {
    title: 'Consulter vos notifications',
    description:
      'Retrouvez toutes les mises à jour sur vos demandes et celles que vous suivez.',
    ctaLabel: 'Notifications',
  },
  ul_respond: {
    title: 'Répondre à une validation d’unité',
    description:
      'Confirmez ou signalez l’impact opérationnel sur les demandes concernant votre équipe.',
    ctaLabel: 'Filtrer validations',
  },
  ul_watch: {
    title: 'Suivre les demandes transverses',
    description:
      'Ajoutez un marque-page sur les demandes clés touchant votre unité.',
    ctaLabel: 'Voir les demandes',
  },
  ul_notifs: {
    title: 'Consulter vos alertes chef d’unité',
    description:
      'Restez informé dès qu’une nouvelle demande mentionne votre unité.',
    ctaLabel: 'Notifications',
  },
  ul_vision: {
    title: 'Vérifier les priorités trimestrielles',
    description:
      'Comparez les demandes entrantes aux objectifs trimestriels de Vitara.',
    ctaLabel: 'Ouvrir Vision',
  },
  adm_triage: {
    title: 'Trier les éléments à mettre à jour',
    description:
      'Mettez à jour le statut, les délais honnêtes ou la prochaine revue des demandes ouvertes.',
    ctaLabel: 'Voir à mettre à jour',
  },
  adm_product: {
    title: 'Gérer Spécifications et Feuille de route',
    description:
      'Reliez les demandes aux Spécifications produit, à la Feuille de route et aux cycles.',
    ctaLabel: 'Espace Produit',
  },
  adm_vision: {
    title: 'Actualiser Vision et priorités',
    description:
      'Maintenez à jour la charte de Vision qui alimente le score IA automatique.',
    ctaLabel: 'Ouvrir Vision',
  },
  adm_tools: {
    title: 'Utiliser IA, Excel et formulaires',
    description:
      'Importez des classeurs Excel, des Google Docs ou générez une synthèse exécutive.',
    ctaLabel: 'Ouvrir IA & Outils',
  },
  sa_users: {
    title: 'Gérer Admins, rôles et invitations',
    description:
      'Ajoutez des Super Admins, Admins Produit, Chefs d’unité ou invitations pré-connexion.',
    ctaLabel: 'Admin & Accès',
  },
  sa_ai: {
    title: 'Configurer le modèle et les règles IA',
    description:
      'Choisissez le modèle IA et activez la notation automatique, les unités et la conformité.',
    ctaLabel: 'Paramètres IA',
  },
  sa_connectors: {
    title: 'Connecter Chat, Sheets, Slack ou Teams',
    description:
      'Testez les synchronisations Google Sheets et notifications d’équipe.',
    ctaLabel: 'Outils connectés',
  },
  sa_sweep: {
    title: 'Lancer la vérification hebdomadaire',
    description:
      'Contrôlez les demandes ouvertes dépassées et les validations en attente.',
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
                        aria-label={`Mark "${displayTitle}" ${
                          done ? 'incomplete' : 'complete'
                        }`}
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
