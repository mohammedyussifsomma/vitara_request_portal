'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Bookmark,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  Flag,
  Layers,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  TUTORIAL_SLIDES,
  type OnboardingTabKey,
  type OnboardingVisualKind,
} from '@/domain/onboarding';
import { ROLE_LABELS, type UserRole } from '@/domain/types';
import { ModalFrame } from './ModalFrame';

interface OnboardingModalProps {
  open: boolean;
  initialSlideIndex?: number;
  role: UserRole;
  isLive: boolean;
  checklistDismissed: boolean;
  allowedTabs?: OnboardingTabKey[];
  onClose: () => void;
  onComplete: () => void;
  onRestoreChecklist: () => void;
  onNavigateTab: (tab: OnboardingTabKey) => void;
  onOpenSubmitModal: () => void;
}

function TutorialVisualPreview({
  kind,
  isLive,
}: {
  kind: OnboardingVisualKind;
  isLive: boolean;
}) {
  switch (kind) {
    case 'welcome':
      return (
        <div className="space-y-3 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-[#52e58f]/20 px-2.5 py-0.5 font-semibold text-[#52e58f]">
              {isLive ? 'Live Workspace' : 'Preview Mode'}
            </span>
            <div className="flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-white/80">
              <span className="h-2 w-2 rounded-full bg-[#52e58f]" />
              Light · Forest · Moss
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'L1', title: 'Inventory QR', tint: 'bg-[#52e58f]/15' },
              { id: 'REQ-015', title: 'PRE Commission', tint: 'bg-emerald-300/15' },
            ].map((card) => (
              <div
                key={card.id}
                className={`rounded-xl border border-white/10 ${card.tint} p-2.5`}
              >
                <p className="font-mono-tabular text-[10px] text-white/70">
                  {card.id}
                </p>
                <p className="mt-1 font-semibold text-white">{card.title}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-white/75">
            Synced across Requests, Vision, Product Hub, and AI &amp; Tools.
          </p>
        </div>
      );

    case 'submit_ai':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center gap-2 text-[#52e58f]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="font-semibold">AI Auto-Draft</span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px] text-white/85">
            &ldquo;Warehouse needs offline QR scan sync when mobile drops during peak buying...&rdquo;
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#52e58f]/35 bg-[#52e58f]/15 px-3 py-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-[#a4e8c0]">
                Auto-Alignment Score
              </p>
              <p className="font-semibold text-white">
                Strong · Logistics + Ops
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#52e58f] font-mono-tabular text-xs font-bold text-[#52e58f]">
              88
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5 text-[#52e58f]" />
            <span>Compliance clear · 2 impacted units auto-detected</span>
          </div>
        </div>
      );

    case 'tracking':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <CalendarClock className="h-4 w-4 text-[#52e58f]" />
              Honest Delivery Signals
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[#52e58f]">
              <Bookmark className="h-3 w-3 fill-current" />
              Watching
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
              <span className="text-white/90">Estimate: Sprint S1 Jan</span>
              <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                Provisional
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
              <span className="text-white/90">Committed: 28 Jan 2027</span>
              <span className="rounded-full bg-[#52e58f]/20 px-2 py-0.5 text-[10px] font-medium text-[#52e58f]">
                Locked
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-400/15 px-2.5 py-1.5">
              <span className="text-amber-100">Estimate passed 13 Nov</span>
              <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                Update needed
              </span>
            </div>
          </div>
        </div>
      );

    case 'unit_leads':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <BellRing className="h-4 w-4 text-[#52e58f]" />
              Cross-Unit Impact Ping
            </span>
            <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] text-amber-200">
              Pending Finance
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px] text-white/90">
            PRE Export for Commission &amp; Reconciliation impacts Finance Ops
            sign-off flow.
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#52e58f]/40 bg-[#52e58f]/20 py-2 font-semibold text-[#52e58f]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirm Impact
            </div>
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-300/35 bg-rose-400/15 py-2 font-semibold text-rose-200">
              <Flag className="h-3.5 w-3.5" />
              Flag Concern
            </div>
          </div>
        </div>
      );

    case 'product_hub':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Compass className="h-4 w-4 text-[#52e58f]" />
            <span>Vision &rarr; Product Specs &rarr; Sprint Rank</span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-white/90">
                <Layers className="h-3.5 w-3.5 text-[#52e58f]" />
                Draft Product Spec with AI
              </span>
              <span className="font-mono-tabular text-[#52e58f]">1 click</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="text-white/90">Decision Matrix Capacity</span>
              <span className="font-mono-tabular text-white/80">
                40 pts / sprint
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="text-white/90">Roadmap Import</span>
              <span className="text-[#a4e8c0]">Notes · Excel · Google Doc</span>
            </div>
          </div>
        </div>
      );

    case 'ai_tools':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Bot className="h-4 w-4 text-[#52e58f]" />
              Connected Stack
            </span>
            <span className="font-mono-tabular text-[10px] text-[#52e58f]">
              Vitara AI · Fast
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-white/90">
              <MessageSquare className="h-3.5 w-3.5 text-[#52e58f]" />
              Google Chat
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-white/90">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#52e58f]" />
              Excel (.xlsx)
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-white/90">
              Google Docs &amp; Sheets
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-white/90">
              Slack · Teams · Forms
            </div>
          </div>
          <p className="text-[11px] text-[#a4e8c0]">
            Sends automatic Monday 9:00 AM reminders to connected tools.
          </p>
        </div>
      );
  }
}

export function OnboardingModal({
  open,
  initialSlideIndex = 0,
  role,
  isLive,
  checklistDismissed,
  allowedTabs,
  onClose,
  onComplete,
  onRestoreChecklist,
  onNavigateTab,
  onOpenSubmitModal,
}: OnboardingModalProps) {
  const [slideIndex, setSlideIndex] = useState(initialSlideIndex);

  useEffect(() => {
    if (open) {
      const clamped = Math.max(
        0,
        Math.min(TUTORIAL_SLIDES.length - 1, initialSlideIndex)
      );
      setSlideIndex(clamped);
    }
  }, [open, initialSlideIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSlideIndex((idx) => Math.min(TUTORIAL_SLIDES.length - 1, idx + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIndex((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const slide = TUTORIAL_SLIDES[slideIndex] ?? TUTORIAL_SLIDES[0];
  const isFirst = slideIndex === 0;
  const isLast = slideIndex === TUTORIAL_SLIDES.length - 1;
  const progressPercent = Math.round(
    ((slideIndex + 1) / TUTORIAL_SLIDES.length) * 100
  );

  const canNavigateSlideTarget =
    !allowedTabs || allowedTabs.includes(slide.targetTab);

  const handleActionClick = () => {
    onClose();
    if (slide.action === 'open_submit') {
      onNavigateTab('requests');
      onOpenSubmitModal();
    } else if (canNavigateSlideTarget) {
      onNavigateTab(slide.targetTab);
    } else {
      onNavigateTab('requests');
    }
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      labelledBy="onboarding-tutorial-title"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* LEFT SHOWCASE PANEL (Deep Pine Botanical Card) */}
          <div
            className="relative flex flex-col justify-between overflow-hidden rounded-3xl p-5 md:col-span-5"
            style={{
              backgroundColor: 'var(--cta-bg)',
              backgroundImage:
                'linear-gradient(155deg, var(--cta-bg) 0%, var(--cta-bg-2) 100%)',
              color: 'var(--cta-text)',
            }}
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 opacity-15"
              viewBox="0 0 240 240"
              fill="none"
            >
              <circle
                cx="140"
                cy="90"
                r="95"
                stroke="#86efac"
                strokeWidth="1.2"
              />
              <circle
                cx="160"
                cy="40"
                r="135"
                stroke="#86efac"
                strokeWidth="1"
              />
              <circle
                cx="50"
                cy="200"
                r="85"
                stroke="#86efac"
                strokeWidth="1"
              />
            </svg>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <img
                src="/brand/vitara-v-light.png"
                alt="Vitara V"
                className="h-7 w-auto"
              />
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'rgba(82, 229, 143, 0.16)',
                  color: 'var(--cta-btn-bg)',
                }}
              >
                {slide.badge}
              </span>
            </div>

            <div className="relative z-10 my-5">
              <TutorialVisualPreview kind={slide.visualKind} isLive={isLive} />
            </div>

            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--cta-muted)' }}>
                  Tour progress
                </span>
                <span className="font-mono-tabular font-semibold">
                  {slideIndex + 1} / {TUTORIAL_SLIDES.length}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progressPercent}%`,
                    backgroundColor: 'var(--cta-btn-bg)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* RIGHT CONTENT STAGE */}
          <div className="flex flex-col justify-between md:col-span-7">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Screen {slide.stepNumber} of {TUTORIAL_SLIDES.length} ·{' '}
                    {ROLE_LABELS[role]} Guide
                  </p>
                  <h2
                    id="onboarding-tutorial-title"
                    className="mt-1 font-serif-editorial text-2xl font-medium leading-tight text-[var(--text-primary)]"
                  >
                    {slide.title}
                  </h2>
                  <p className="mt-0.5 text-sm font-medium text-[var(--text-secondary)]">
                    {slide.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close tutorial"
                  className="rounded-full p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {slide.description}
              </p>

              <ul className="space-y-2">
                {slide.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--text-primary)]"
                  >
                    <span
                      className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div
                className="rounded-2xl border p-3.5 text-xs"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <p className="font-semibold text-[var(--accent)]">
                  Tip for {ROLE_LABELS[role]}
                </p>
                <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                  {slide.roleTips[role]}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
              {canNavigateSlideTarget ? (
                <button
                  type="button"
                  onClick={handleActionClick}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] cursor-pointer"
                >
                  <span>{slide.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Available when granted access by an Admin
                </span>
              )}
              <span className="text-[11px] text-[var(--text-muted)]">
                Use &larr; / &rarr; keys to browse
              </span>
            </div>
          </div>
        </div>

        {/* FOOTER NAVIGATION */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
            >
              Skip tour
            </button>
            {checklistDismissed && (
              <button
                type="button"
                onClick={onRestoreChecklist}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Show Getting Started checklist
              </button>
            )}
          </div>

          <div
            className="flex items-center gap-1.5"
            role="tablist"
            aria-label="Tutorial screen selector"
          >
            {TUTORIAL_SLIDES.map((s, idx) => {
              const active = idx === slideIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Screen ${idx + 1}: ${s.title}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    active ? 'w-6' : 'w-2 opacity-40 hover:opacity-75'
                  }`}
                  style={{
                    backgroundColor: active
                      ? 'var(--accent)'
                      : 'var(--text-muted)',
                  }}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
              disabled={isFirst}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Finish &amp; start using portal
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setSlideIndex((i) =>
                    Math.min(TUTORIAL_SLIDES.length - 1, i + 1)
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}
