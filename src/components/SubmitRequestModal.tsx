'use client';

import { useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import {
  REQUESTER_PRIORITIES,
  TEAMS,
  type DecisionFramework,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import { createRequestSchema } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

interface SubmitRequestModalProps {
  open: boolean;
  onClose: () => void;
  vision: VisionConfig;
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  onSubmit: (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
  }) => Promise<unknown>;
}

export function SubmitRequestModal({
  open,
  onClose,
  vision,
  roadmap,
  framework,
  onSubmit,
}: SubmitRequestModalProps) {
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [team, setTeam] = useState<TeamName>('Ops');
  const [priority, setPriority] = useState<string>('Not yet assigned');
  const [visibility, setVisibility] = useState<'team' | 'restricted'>('team');
  const [impactedUnits, setImpactedUnits] = useState<TeamName[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (!open) return null;

  const toggleUnit = (u: TeamName) => {
    setImpactedUnits((prev) =>
      prev.includes(u) ? prev.filter((x) => x !== u) : [...prev, u]
    );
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
      source: 'VitaraRequestPortal',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your input.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
      setTitle('');
      setProblem('');
      setImpactedUnits([]);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl surface-card p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-serif-editorial text-2xl font-medium text-[var(--text-primary)]">
              Submit a new request
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Automatically assigned a unique REQ ID, scored against Vitara&apos;s Vision &amp; Roadmap, and routed to impacted Unit Leads.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Request title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Improve inventory reconciliation across TreeSyt and Finance"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Requesting team *
              </label>
              <select
                value={team}
                onChange={(e) => setTeam(e.target.value as TeamName)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Requester priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {REQUESTER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as 'team' | 'restricted')
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="team">Team-wide (Default)</option>
                <option value="restricted">Restricted (Owner + Product + Unit Leads)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Problem or operational need *
            </label>
            <textarea
              required
              rows={4}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              placeholder="Explain what is broken or missing today, which workflow is affected, and the business impact..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Other impacted units to notify for Unit Lead check (AI also auto-detects)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TEAMS.map((u) => {
                const selected = impactedUnits.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => toggleUnit(u)}
                    className={`rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {u}
                  </button>
                );
              })}
            </div>
          </div>

          {livePreview && (
            <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Live AI Alignment Preview
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {livePreview.alignmentScore}/100 · {livePreview.alignmentTier}
                </span>
              </div>
              <p className="mt-1.5 text-[var(--text-secondary)]">
                {livePreview.rationale}
              </p>
              {livePreview.impactedUnits.length > 0 && (
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Auto-detected unit checks: {livePreview.impactedUnits.join(', ')}
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Scoring & Submitting...' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
