'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  TEAMS,
  type IntakeLogEntry,
  type IntakeSettings,
  type TeamName,
} from '@/domain/types';
import {
  configureIntakeSettingsSchema,
  isValidHttpsUrl,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

interface IntakeTabProps {
  intakeSettings: IntakeSettings;
  intakeLogs: IntakeLogEntry[];
  isSuperAdmin: boolean;
  isLive: boolean;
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
  isLive,
  onOpenSubmitModal,
  onSimulateGoogleForm,
  onConfigureIntake,
}: IntakeTabProps) {
  const [formUrl, setFormUrl] = useState(intakeSettings.googleFormUrl);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Google Form test simulator (Sandbox only so live production never spoofs Google Form records)
  const [simTitle, setSimTitle] = useState(
    'Automate warehouse bag transfer reconciliation alerts'
  );
  const [simProblem, setSimProblem] = useState(
    'Logistics and Finance need instant reconciliation alerts whenever inter-warehouse bag transfers differ from inbound receipts.'
  );
  const [simTeam, setSimTeam] = useState<TeamName>('Logistics');
  const [simRequester, setSimRequester] = useState('Kofi Mensah');
  const [simBusy, setSimBusy] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    setFormUrl(intakeSettings.googleFormUrl);
  }, [intakeSettings.googleFormUrl]);

  const appsScriptSnippet = `// Paste into Google Form -> Script Editor -> Triggers (On form submit)
function onFormSubmit(e) {
  const responses = e.response.getItemResponses();
  const payload = {
    formResponseId: e.response.getId(),
    title: responses[0].getResponse(),
    problem: responses[1].getResponse(),
    team: responses[2].getResponse(),
    requesterName: responses[3].getResponse()
  };
  const optionalPriority = responses[4] ? String(responses[4].getResponse() || '').trim() : '';
  if (optionalPriority) {
    payload.priority = optionalPriority;
  }
  UrlFetchApp.fetch('${WEBHOOK_URL}', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Vitara-Intake-Secret': 'PASTE_ROTATED_SECRET_HERE' },
    payload: JSON.stringify(payload)
  });
}`;

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptSnippet);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      setConfigError('Could not access clipboard. Select and copy the script manually.');
    }
  };

  const handleSaveConfig = async (rotateSecret: boolean) => {
    setConfigError(null);
    const parsed = configureIntakeSettingsSchema.safeParse({
      googleFormUrl: formUrl.trim(),
      rotateSecret,
    });
    if (!parsed.success) {
      setConfigError(
        parsed.error.issues[0]?.message ?? 'Invalid Google Form URL.'
      );
      return;
    }

    setSavingConfig(true);
    try {
      const secret = await onConfigureIntake(
        parsed.data.googleFormUrl,
        parsed.data.rotateSecret
      );
      if (secret) setRevealedSecret(secret);
    } catch (err) {
      setConfigError(extractErrorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimError(null);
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
    } catch (err) {
      setSimError(extractErrorMessage(err));
    } finally {
      setSimBusy(false);
    }
  };

  const safeLinkedFormUrl =
    intakeSettings.googleFormUrl &&
    isValidHttpsUrl(intakeSettings.googleFormUrl)
      ? intakeSettings.googleFormUrl
      : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left: Google Forms Integration (min-w-0 prevents <pre> horizontal overflow on 390px mobile) */}
        <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Google Form Intake Bridge
              </div>
              <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                Connect Employee Google Form
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Submissions from Google Forms authenticate with a SHA-256 hashed
                secret, trigger the AI Alignment Engine, and notify impacted
                Unit Leads automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSubmitModal}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Portal Form
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Authenticated Webhook Endpoint
            </div>
            <div className="mt-1 break-all font-mono-tabular text-[var(--text-primary)]">
              {WEBHOOK_URL}
            </div>
          </div>

          {safeLinkedFormUrl && (
            <a
              href={safeLinkedFormUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Open linked Google Form
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {isSuperAdmin && (
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Public Google Form URL (https:// only · Super Admin)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://docs.google.com/forms/..."
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleSaveConfig(false)}
                  className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  Save URL
                </button>
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleSaveConfig(true)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold badge-warning cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Rotate Secret
                </button>
              </div>
              {revealedSecret && (
                <div className="rounded-2xl p-3.5 text-xs badge-success">
                  <div className="font-semibold">
                    New Webhook Secret (shown once — store in Apps Script):
                  </div>
                  <div className="mt-1 break-all font-mono-tabular text-[var(--text-primary)]">
                    {revealedSecret}
                  </div>
                </div>
              )}
              {configError && (
                <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                  {configError}
                </div>
              )}
            </div>
          )}

          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Google Apps Script Trigger Snippet
              </span>
              <button
                type="button"
                onClick={copyScript}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copiedScript ? (
                  <>
                    <Check className="h-3 w-3 text-[var(--accent)]" />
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
            <pre className="max-h-56 w-full overflow-x-auto rounded-2xl bg-[var(--bg-elevated)] p-3.5 font-mono-tabular text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {appsScriptSnippet}
            </pre>
          </div>
        </div>

        {/* Right: Sandbox Simulator or Live Webhook Guidance + Intake Log */}
        <div className="min-w-0 space-y-5">
          {!isLive ? (
            <form
              onSubmit={handleSimulate}
              className="space-y-3 rounded-3xl surface-card p-5"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Sandbox Google Form Intake Simulator
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Simulates an employee submitting via Google Forms in Sandbox
                  mode to preview AI auto-scoring and Unit Lead notifications.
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

              {simError && (
                <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                  {simError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={simBusy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  {simBusy ? 'Ingesting...' : 'Run Sandbox Form Intake'}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-3xl surface-card p-5 space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                <ShieldCheck className="h-4 w-4" />
                Live Production Intake Safeguard
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                In Live Firebase mode, Google Form submissions must arrive via
                the SHA-256 authenticated webhook endpoint with your rotated{' '}
                <code className="font-mono-tabular">
                  X-Vitara-Intake-Secret
                </code>{' '}
                header. Use the <strong>Portal Form</strong> button to submit
                attributed requests directly under your signed-in account.
              </p>
            </div>
          )}

          <div className="rounded-3xl surface-card p-5">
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
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                          {log.displayId}
                        </span>
                        <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          {log.source}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {log.team}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[var(--text-secondary)]">
                        {log.title}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold badge-accent">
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
