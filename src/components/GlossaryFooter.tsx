'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

export function GlossaryFooter() {
  const [open, setOpen] = useState(false);
  const { lang } = useLanguage();

  return (
    <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <span>
          {lang === 'fr'
            ? 'Signification des statuts, délais et scores d’alignement IA'
            : 'What the statuses, timing badges & AI alignment scores mean'}
        </span>
      </button>

      {open && (
        <div className="mt-4 grid gap-6 rounded-3xl p-5 surface-card text-xs leading-relaxed text-[var(--text-secondary)] md:grid-cols-3">
          <div>
            <h4 className="mb-2 font-semibold uppercase tracking-wider text-[11px] text-[var(--text-primary)]">
              Request Lifecycle
            </h4>
            <ul className="space-y-1.5">
              <li>
                <strong className="text-[var(--text-primary)]">
                  Submitted:
                </strong>{' '}
                Received; waiting for weekly review.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Under review:
                </strong>{' '}
                Being scoped, clarified, or checked by Unit Leads.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">Backlog:</strong>{' '}
                Valid request retained for future planning (no commitment).
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">Planned:</strong>{' '}
                Selected for an upcoming sprint or period.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  In progress:
                </strong>{' '}
                Active engineering/product delivery has started.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">Done:</strong>{' '}
                Shipped and verified.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Declined:
                </strong>{' '}
                Will not be pursued; recorded reason retained.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Withdrawn:
                </strong>{' '}
                Requester no longer needs it; history preserved.
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-2 font-semibold uppercase tracking-wider text-[11px] text-[var(--text-primary)]">
              Honest Timing Standard
            </h4>
            <ul className="space-y-2">
              <li>
                <span className="inline-block rounded-lg border border-dashed border-[var(--border-strong)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]">
                  Estimate: Sprint S3
                </span>{' '}
                — Provisional window. May shift if higher-priority business
                needs emerge.
              </li>
              <li>
                <span className="inline-block rounded-lg px-2 py-0.5 text-[11px] font-medium badge-success">
                  Committed: 15 Jan 2027
                </span>{' '}
                — Explicitly agreed delivery date.
              </li>
              <li>
                <span className="inline-block rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  Not estimated
                </span>{' '}
                — Too early to estimate; shows a <em>Next review</em> cycle
                instead of an invented date.
              </li>
              <li>
                <span className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium badge-warning">
                  Update needed
                </span>{' '}
                — Automatically flagged when an estimate passes or an open item
                lacks timing &amp; next review.
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-2 font-semibold uppercase tracking-wider text-[11px] text-[var(--text-primary)]">
              AI Alignment &amp; Unit Checks
            </h4>
            <ul className="space-y-2">
              <li>
                <strong className="text-[var(--text-primary)]">
                  Auto-Scoring (0–100):
                </strong>{' '}
                Computed on submit against the Company Vision, Top Priorities,
                Existing Roadmap, and Team Scoring Rules.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Unit Lead Impact:
                </strong>{' '}
                Cross-unit requests notify impacted Unit Leads to confirm or
                flag operational concerns.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Watchers:
                </strong>{' '}
                Click the bookmark icon or <em>Watch</em> on any request to
                receive notifications whenever status or timing evolves.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
