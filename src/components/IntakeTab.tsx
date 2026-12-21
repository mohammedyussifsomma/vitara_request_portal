'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Send,
} from 'lucide-react';
import {
  TEAMS,
  type IntakeLogEntry,
  type IntakeSettings,
  type TeamName,
} from '@/domain/types';
import { extractErrorMessage } from '@/lib/api';

interface IntakeTabProps {
  intakeSettings: IntakeSettings;
  intakeLogs: IntakeLogEntry[];
  isSuperAdmin: boolean;
  onOpenSubmitModal: () => void;
  onSimulateGoogleForm: (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source: string;
    requesterNameOverride: string;
  }) => Promise<unknown>;
  onConfigureIntake: (
    googleFormUrl: string,
    rotateSecret: boolean
  ) => Promise<string | null>;
}

const WEBHOOK_URL =
  'https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook';

export function IntakeTab({
  intakeSettings,
  intakeLogs,
  isSuperAdmin,
  onOpenSubmitModal,
  onSimulateGoogleForm,
  onConfigureIntake,
}: IntakeTabProps) {
  const [formUrl, setFormUrl] = useState(intakeSettings.googleFormUrl);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Google Form test simulator
  const [simTitle, setSimTitle] = useState(
    'Automate warehouse bag transfer reconciliation alerts'
  );
  const [simProblem, setSimProblem] = useState(
    'Logistics and Finance need instant reconciliation alerts whenever inter-warehouse bag transfers differ from inbound receipts.'
  );
  const [simTeam, setSimTeam] = useState<TeamName>('Logistics');
  const [simRequester, setSimRequester] = useState('Kofi Mensah');
  const [simBusy, setSimBusy] = useState(false);

  const appsScriptSnippet = `// Paste into Google Form -> Script Editor -> Triggers (On form submit)
function onFormSubmit(e) {
  const responses = e.response.getItemResponses();
  const payload = {
    formResponseId: e.response.getId(),
    title: responses[0].getResponse(),
    problem: responses[1].getResponse(),
    team: responses[2].getResponse(),
    requesterName: responses[3].getResponse(),
    priority: responses[4] ? responses[4].getResponse() : 'Not yet assigned'
  };
  UrlFetchApp.fetch('${WEBHOOK_URL}', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Vitara-Intake-Secret': 'PASTE_ROTATED_SECRET_HERE' },
    payload: JSON.stringify(payload)
  });
}`;

  const copyScript = async () => {
    await navigator.clipboard.writeText(appsScriptSnippet);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  const handleSaveConfig = async (rotateSecret: boolean) => {
    setSavingConfig(true);
    setConfigError(null);
    try {
      const secret = await onConfigureIntake(formUrl.trim(), rotateSecret);
      if (secret) setRevealedSecret(secret);
    } catch (err) {
      setConfigError(extractErrorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimBusy(true);
    try {
      await onSimulateGoogleForm({
        title: simTitle,
        problem: simProblem,
        team: simTeam,
        priority: 'Requester scored P1',
        visibility: 'team',
        impactedUnits: [simTeam],
        source: 'Google Form',
        requesterNameOverride: simRequester,
      });
    } finally {
      setSimBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left: Google Forms Integration */}
        <div className="rounded-2xl surface-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Google Form Intake Bridge
              </div>
              <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                Connect Employee Google Form
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Submissions from Google Forms authenticate with a SHA-256 hashed secret, trigger the AI Alignment Engine, and notify impacted Unit Leads automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSubmitModal}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--pill-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Portal Form
            </button>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Authenticated Webhook Endpoint
            </div>
            <div className="mt-1 break-all font-mono-tabular text-[var(--text-primary)]">
              {WEBHOOK_URL}
            </div>
          </div>

          {intakeSettings.googleFormUrl && (
            <a
              href={intakeSettings.googleFormUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Open linked Google Form
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {isSuperAdmin && (
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Public Google Form URL (Super Admin)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://docs.google.com/forms/..."
                  className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleSaveConfig(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  Save URL
                </button>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleSaveConfig(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Rotate Secret
                </button>
              </div>
              {revealedSecret && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <div className="font-semibold text-emerald-400">
                    New Webhook Secret (shown once — store in Apps Script):
                  </div>
                  <div className="mt-1 break-all font-mono-tabular text-[var(--text-primary)]">
                    {revealedSecret}
                  </div>
                </div>
              )}
              {configError && (
                <div className="text-xs text-red-400">{configError}</div>
              )}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Google Apps Script Trigger Snippet
              </span>
              <button
                type="button"
                onClick={copyScript}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copiedScript ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy script
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-52 overflow-auto rounded-xl bg-[var(--bg-elevated)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {appsScriptSnippet}
            </pre>
          </div>
        </div>

        {/* Right: Simulate / Test Google Form Intake + Intake Log */}
        <div className="space-y-5">
          <form
            onSubmit={handleSimulate}
            className="rounded-2xl surface-card p-5 space-y-3"
          >
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Test Google Form Submission Flow
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Simulates an employee submitting via Google Forms to preview AI auto-scoring and Unit Lead notifications.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={simRequester}
                onChange={(e) => setSimRequester(e.target.value)}
                placeholder="Requester name"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
              <select
                value={simTeam}
                onChange={(e) => setSimTeam(e.target.value as TeamName)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              required
              value={simTitle}
              onChange={(e) => setSimTitle(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <textarea
              rows={2}
              required
              value={simProblem}
              onChange={(e) => setSimProblem(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={simBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {simBusy ? 'Ingesting...' : 'Run Google Form Intake'}
              </button>
            </div>
          </form>

          <div className="rounded-2xl surface-card p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Recent Intake Activity Log
            </h3>
            <div className="mt-3 space-y-2">
              {intakeLogs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No intake events logged yet.
                </p>
              ) : (
                intakeLogs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                          {log.displayId}
                        </span>
                        <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {log.source}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {log.team}
                        </span>
                      </div>
                      <div className="truncate text-[var(--text-secondary)]">
                        {log.title}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-[var(--accent)]">
                      AI {log.aiScore}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
