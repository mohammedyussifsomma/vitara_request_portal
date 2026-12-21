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
import { ROLE_LABELS, type UserRole } from '@/domain/types';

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
  const roleLabel = ROLE_LABELS[role];

  return (
    <section
      aria-label="Getting started onboarding checklist"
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
            <span>Onboarding &middot; {roleLabel}</span>
          </span>

          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              {progress.completed} / {progress.total} completed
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
            Tutorial screens
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!state.checklistCollapsed}
            aria-label={
              state.checklistCollapsed
                ? 'Expand onboarding checklist'
                : 'Collapse onboarding checklist'
            }
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
          >
            {state.checklistCollapsed ? (
              <>
                <span>Expand</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                <span>Collapse</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss onboarding checklist"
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
                  You&rsquo;re all set up as {roleLabel}!
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  You can replay the interactive tour anytime from the account
                  menu in the top-right header.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenTutorial}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Replay tour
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
                  Dismiss
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step) => {
                const done = state.completedStepIds.includes(step.id);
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
                        aria-label={`Mark "${step.title}" ${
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
                          {step.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                          {step.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onRunStepAction(step)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent-border)] cursor-pointer"
                      >
                        <span>{step.ctaLabel}</span>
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
