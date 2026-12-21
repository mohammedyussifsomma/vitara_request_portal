'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  TEAMS,
  type PrdDocument,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
  type TimingType,
} from '@/domain/types';
import { PRODUCT_EDITABLE_STATUSES, updateRequestSchema } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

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

export function UpdateRequestModal({
  request,
  prds,
  roadmap,
  onClose,
  onSave,
}: UpdateRequestModalProps) {
  const [status, setStatus] = useState<RequestRecord['status']>('Under review');
  const [timingType, setTimingType] = useState<TimingType>('not_estimated');
  const [timingLabel, setTimingLabel] = useState('');
  const [timingEndDate, setTimingEndDate] = useState('');
  const [nextReview, setNextReview] = useState('');
  const [priority, setPriority] = useState('Not yet assigned');
  const [roadmapLink, setRoadmapLink] = useState('');
  const [linkedRoadmapId, setLinkedRoadmapId] = useState<string>('');
  const [linkedPrdIds, setLinkedPrdIds] = useState<string[]>([]);
  const [impactedUnits, setImpactedUnits] = useState<TeamName[]>([]);
  const [complianceCheck, setComplianceCheck] = useState(false);
  const [complianceNote, setComplianceNote] = useState('');
  const [visibility, setVisibility] = useState<'team' | 'restricted'>('team');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!request) return;
    setStatus(
      request.status === 'Withdrawn' ? 'Under review' : request.status
    );
    setTimingType(request.timingType);
    setTimingLabel(request.timingLabel ?? '');
    setTimingEndDate(request.timingEndDate ?? '');
    setNextReview(request.nextReview ?? '');
    setPriority(request.priority);
    setRoadmapLink(request.roadmapLink ?? '');
    setLinkedRoadmapId(request.linkedRoadmapId ?? '');
    setLinkedPrdIds(request.linkedPrdIds ?? []);
    setImpactedUnits(request.impactedUnitNames ?? []);
    setComplianceCheck(request.complianceCheck);
    setComplianceNote(request.complianceNote ?? '');
    setVisibility(request.visibility);
    setReason('');
    setError(null);
  }, [request]);

  if (!request) return null;

  const togglePrd = (id: string) => {
    setLinkedPrdIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleUnit = (u: TeamName) => {
    setImpactedUnits((prev) =>
      prev.includes(u) ? prev.filter((x) => x !== u) : [...prev, u]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = updateRequestSchema.safeParse({
      requestId: request.id,
      status: status === 'Withdrawn' ? 'Under review' : status,
      timingType,
      timingLabel: timingType === 'not_estimated' ? null : timingLabel,
      timingEndDate: timingType === 'not_estimated' ? null : timingEndDate || null,
      nextReview: nextReview || null,
      priority,
      roadmapLink: roadmapLink || null,
      complianceCheck,
      complianceNote: complianceCheck ? complianceNote : null,
      visibility,
      impactedUnits,
      linkedPrdIds,
      linkedRoadmapId: linkedRoadmapId || null,
      reason,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid update fields.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...parsed.data,
        impactedUnits,
        linkedPrdIds,
        linkedRoadmapId: linkedRoadmapId || null,
      });
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl surface-card p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {request.displayId} · {request.team}
            </span>
            <h2 className="mt-0.5 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              Update status, timing &amp; roadmap links
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as RequestRecord['status'])
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {PRODUCT_EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Priority label
              </label>
              <input
                type="text"
                required
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Honest timing mode
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'not_estimated', label: 'Not estimated' },
                { key: 'provisional', label: 'Provisional estimate' },
                { key: 'committed', label: 'Committed date' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTimingType(opt.key as TimingType)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    timingType === opt.key
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {timingType === 'not_estimated' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Next review date or cycle
              </label>
              <input
                type="text"
                value={nextReview}
                onChange={(e) => setNextReview(e.target.value)}
                placeholder="e.g., January planning cycle or Weekly triage (Thu)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {timingType === 'committed'
                    ? 'Committed delivery date *'
                    : 'Provisional window *'}
                </label>
                <input
                  type="text"
                  required
                  value={timingLabel}
                  onChange={(e) => setTimingLabel(e.target.value)}
                  placeholder={
                    timingType === 'committed'
                      ? 'e.g., 15 Jan 2027'
                      : 'e.g., Sprint S2, 12 Jan to 23 Jan 2027'
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Window end date (for staleness alerts)
                </label>
                <input
                  type="date"
                  value={timingEndDate}
                  onChange={(e) => setTimingEndDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Roadmap item link
              </label>
              <select
                value={linkedRoadmapId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLinkedRoadmapId(id);
                  const found = roadmap.find((r) => r.id === id);
                  if (found) setRoadmapLink(`${found.code} · ${found.title}`);
                }}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="">None / Custom text below</option>
                {roadmap.map((rm) => (
                  <option key={rm.id} value={rm.id}>
                    {rm.code} · {rm.title} ({rm.quarter})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Roadmap label override
              </label>
              <input
                type="text"
                value={roadmapLink}
                onChange={(e) => setRoadmapLink(e.target.value)}
                placeholder="e.g., F11 · HR commissions reporting"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          {prds.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Linked PRDs
              </label>
              <div className="flex flex-wrap gap-1.5">
                {prds.map((p) => {
                  const active = linkedPrdIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePrd(p.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {p.code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Impacted units requiring confirmation
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TEAMS.map((u) => {
                const active = impactedUnits.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => toggleUnit(u)}
                    className={`rounded-full border px-2.5 py-1 text-xs cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {u}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={complianceCheck}
                onChange={(e) => setComplianceCheck(e.target.checked)}
                className="rounded"
              />
              Flag for Compliance / Data-handling check
            </label>
            {complianceCheck && (
              <textarea
                rows={2}
                required
                value={complianceNote}
                onChange={(e) => setComplianceNote(e.target.value)}
                placeholder="Explain the compliance consideration or approval needed..."
                className="mt-2 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as 'team' | 'restricted')
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="team">Team-wide</option>
                <option value="restricted">Restricted</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Explanation for change log &amp; watchers *
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain what changed and why (visible on the request timeline and sent to watchers)..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save & Notify Watchers'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
