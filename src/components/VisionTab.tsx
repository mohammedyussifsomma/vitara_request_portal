'use client';

import { useState } from 'react';
import { Compass, Edit3, FileText, Upload } from 'lucide-react';
import {
  TEAMS,
  type RequestRecord,
  type TeamName,
  type VisionConfig,
  type VisionPriority,
} from '@/domain/types';
import { updateVisionConfigSchema } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

interface VisionTabProps {
  vision: VisionConfig;
  requests: RequestRecord[];
  isAdmin: boolean;
  onSaveVision: (
    next: Omit<VisionConfig, 'id' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
}

export function VisionTab({
  vision,
  requests,
  isAdmin,
  onSaveVision,
}: VisionTabProps) {
  const [editing, setEditing] = useState(false);
  const [visionStatement, setVisionStatement] = useState(vision.visionStatement);
  const [missionSummary, setMissionSummary] = useState(vision.missionSummary);
  const [quarterLabel, setQuarterLabel] = useState(vision.quarterLabel);
  const [documentTitle, setDocumentTitle] = useState(vision.documentTitle);
  const [documentContent, setDocumentContent] = useState(vision.documentContent);
  const [externalDocUrl, setExternalDocUrl] = useState(
    vision.externalDocUrl ?? ''
  );
  const [priorities, setPriorities] = useState<VisionPriority[]>(
    vision.topPriorities
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setVisionStatement(vision.visionStatement);
    setMissionSummary(vision.missionSummary);
    setQuarterLabel(vision.quarterLabel);
    setDocumentTitle(vision.documentTitle);
    setDocumentContent(vision.documentContent);
    setExternalDocUrl(vision.externalDocUrl ?? '');
    setPriorities(vision.topPriorities);
    setError(null);
    setEditing(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDocumentTitle(file.name);
    setDocumentContent(text.slice(0, 20000));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = updateVisionConfigSchema.safeParse({
      visionStatement,
      missionSummary,
      quarterLabel,
      topPriorities: priorities,
      documentTitle,
      documentContent,
      externalDocUrl: externalDocUrl || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid vision fields.');
      return;
    }

    setSaving(true);
    try {
      await onSaveVision(parsed.data);
      setEditing(false);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl surface-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)]/15 px-3 py-0.5 text-xs font-medium text-[var(--accent)]">
              <Compass className="h-3.5 w-3.5" />
              {vision.quarterLabel}
            </span>
            <h3 className="mt-3 font-serif-editorial text-2xl font-medium leading-snug text-[var(--text-primary)]">
              {vision.visionStatement}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {vision.missionSummary}
            </p>
          </div>

          {isAdmin && !editing && (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Vision &amp; Top Priorities
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl surface-card p-6"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Quarter / Cycle Label
              </label>
              <input
                type="text"
                value={quarterLabel}
                onChange={(e) => setQuarterLabel(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                External Vision Doc URL (optional)
              </label>
              <input
                type="url"
                value={externalDocUrl}
                onChange={(e) => setExternalDocUrl(e.target.value)}
                placeholder="https://docs.google.com/..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Company Vision Statement
            </label>
            <textarea
              rows={2}
              value={visionStatement}
              onChange={(e) => setVisionStatement(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Mission Summary
            </label>
            <textarea
              rows={2}
              value={missionSummary}
              onChange={(e) => setMissionSummary(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Top Priorities (Used by AI Alignment Engine)
              </span>
              <button
                type="button"
                onClick={() =>
                  setPriorities((p) => [
                    ...p,
                    {
                      id: `vp-${Date.now()}`,
                      title: 'New Strategic Priority',
                      description: 'Describe target operational outcome...',
                      ownerTeam: 'Ops',
                      weight: 15,
                      keywords: ['treesyt', 'workflow'],
                    },
                  ])
                }
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                + Add Priority
              </button>
            </div>

            {priorities.map((p, idx) => (
              <div
                key={p.id}
                className="grid gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 sm:grid-cols-4"
              >
                <input
                  type="text"
                  value={p.title}
                  onChange={(e) =>
                    setPriorities((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, title: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Priority title"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-2"
                />
                <select
                  value={p.ownerTeam}
                  onChange={(e) =>
                    setPriorities((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, ownerTeam: e.target.value as TeamName }
                          : item
                      )
                    )
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={p.weight}
                  onChange={(e) =>
                    setPriorities((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, weight: Number(e.target.value) }
                          : item
                      )
                    )
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={p.description}
                  onChange={(e) =>
                    setPriorities((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, description: e.target.value }
                          : item
                      )
                    )
                  }
                  placeholder="Description"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-2"
                />
                <input
                  type="text"
                  value={p.keywords.join(', ')}
                  onChange={(e) =>
                    setPriorities((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              keywords: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter((s) => s.length >= 2),
                            }
                          : item
                      )
                    )
                  }
                  placeholder="AI keywords (comma-separated)"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-2"
                />
              </div>
            ))}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Vision Document Content ({documentTitle})
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]">
                <Upload className="h-3 w-3" />
                Upload .md / .txt
                <input
                  type="file"
                  accept=".md,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={6}
              value={documentContent}
              onChange={(e) => setDocumentContent(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono-tabular text-xs text-[var(--text-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Vision & Priorities'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {vision.topPriorities.map((p, idx) => {
              const alignedCount = requests.filter((r) =>
                r.aiAssessment?.matchedPriorities.includes(p.title)
              ).length;
              return (
                <div key={p.id} className="rounded-2xl surface-card p-5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono-tabular text-xs text-[var(--accent)]">
                      PRIORITY #{idx + 1} · {p.weight}% WEIGHT
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                      {p.ownerTeam}
                    </span>
                  </div>
                  <h4 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
                    {p.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {p.description}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
                    <div className="flex flex-wrap gap-1">
                      {p.keywords.slice(0, 5).map((kw) => (
                        <span
                          key={kw}
                          className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                    <span className="font-medium text-[var(--text-primary)]">
                      {alignedCount} aligned request(s)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl surface-card p-5">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <FileText className="h-4 w-4 text-[var(--accent)]" />
                {vision.documentTitle}
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Updated by {vision.updatedBy}
              </span>
            </div>
            <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-[var(--bg-elevated)] p-4 font-mono-tabular text-xs leading-relaxed text-[var(--text-secondary)]">
              {vision.documentContent}
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
