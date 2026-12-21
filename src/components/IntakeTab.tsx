'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  KeyRound,
  MessageSquare,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import {
  exportPortalWorkbook,
  parseExcelWorkbookFile,
  type ParsedExcelRequestRow,
} from '@/domain/excelUtils';
import { CONCEPT_EXPLANATIONS } from '@/domain/explanations';
import {
  buildTreesytFormAppsScript,
  composeTreesytFormRequest,
  DEFAULT_VITARA_GOOGLE_FORM_URL,
  TREESYT_FORM_QUESTIONS,
} from '@/domain/googleForm';
import {
  AI_BACKEND_LABELS,
  AI_BACKENDS,
  AI_MODEL_LABELS,
  AI_MODELS,
  AUTOMATION_EVENTS,
  CONNECTOR_PROVIDERS,
  CONNECTOR_PROVIDER_LABELS,
  TEAMS,
  type AiBackend,
  type AiModel,
  type AiSettings,
  type AutomationEvent,
  type AutomationLogEntry,
  type ConnectorProvider,
  type ConnectorPublicConfig,
  type IntakeLogEntry,
  type IntakeSettings,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import {
  isValidHttpsUrl,
  upsertConnectorSchema,
  validateConnectorWebhookUrl,
} from '@/domain/validation';
import { translateAutomationEvent } from '@/domain/i18n';
import { extractErrorMessage } from '@/lib/api';
import { IS_STAGING } from '@/lib/firebase';
import { generateExecutiveDigestWithFirebaseAi } from '@/lib/firebaseAi';
import { InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';

interface IntakeTabProps {
  intakeSettings: IntakeSettings;
  intakeLogs: IntakeLogEntry[];
  aiSettings: AiSettings;
  connectors: ConnectorPublicConfig[];
  automationLogs: AutomationLogEntry[];
  requests: RequestRecord[];
  roadmap: RoadmapItem[];
  vision: VisionConfig;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isLive: boolean;
  canExportData?: boolean;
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
  onConfigureAiSettings: (
    next: Omit<AiSettings, 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onUpsertConnector: (input: {
    id?: string;
    name: string;
    provider: ConnectorProvider;
    enabled: boolean;
    webhookUrl?: string;
    signingSecret?: string | null;
    events: AutomationEvent[];
    teamFilter: TeamName | 'ALL';
  }) => Promise<void>;
  onDeleteConnector: (connectorId: string) => Promise<void>;
  onTestConnector: (
    connectorId: string
  ) => Promise<{ ok: boolean; statusCode: number; detail: string }>;
  onBulkImportRequests: (
    sourceLabel: string,
    rows: ParsedExcelRequestRow[]
  ) => Promise<{ count: number; displayIds: string[] }>;
  onImportGoogleDoc: (input: {
    docUrl: string;
    target: 'vision' | 'prd' | 'roadmap';
    ownerTeam: TeamName;
    prdCode?: string;
    titleOverride?: string;
  }) => Promise<{ ok: boolean; target: string; title: string; chars: number }>;
  onRunAutomationSweep: () => Promise<{
    openCount: number;
    staleCount: number;
    pendingUnits: string[];
    summary: string;
  }>;
  onError: (err: unknown) => void;
}

const ENV_SUFFIX = IS_STAGING ? '?env=staging' : '';
const FORM_WEBHOOK_URL =
  `https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook${ENV_SUFFIX}`;
const CHAT_WEBHOOK_URL =
  `https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleChatWebhook${ENV_SUFFIX}`;

const EVENT_LABELS: Record<string, string> = {
  'request.created': 'New request submitted',
  'request.updated': 'Request updated',
  'unit.impact_requested': 'Unit check requested',
  'digest.stale_requests': 'Weekly check summary',
  'bulk.import': 'Spreadsheet bulk import',
  'gdoc.import.vision': 'Vision doc imported',
  'gdoc.import.prd': 'Product spec imported',
  'gdoc.import.roadmap': 'Roadmap doc imported',
};

function formatEventLabel(event: string): string {
  return EVENT_LABELS[event] ?? event;
}

export function IntakeTab({
  intakeSettings,
  intakeLogs,
  aiSettings,
  connectors,
  automationLogs,
  requests,
  roadmap,
  vision,
  isAdmin,
  isSuperAdmin,
  isLive,
  canExportData = true,
  onOpenSubmitModal,
  onSimulateGoogleForm,
  onConfigureIntake,
  onConfigureAiSettings,
  onUpsertConnector,
  onDeleteConnector,
  onTestConnector,
  onBulkImportRequests,
  onImportGoogleDoc,
  onRunAutomationSweep,
  onError,
}: IntakeTabProps) {
  const { lang, formatDateTime } = useLanguage();
  const [subTab, setSubTab] = useState<
    'ai' | 'connectors' | 'excel_docs' | 'forms' | 'logs'
  >('ai');

  // ── 1. Firebase AI Studio State ─────────────────────────────────────
  const [aiModel, setAiModel] = useState<AiModel>(aiSettings.model);
  const [aiBackend, setAiBackend] = useState<AiBackend>(aiSettings.backend);
  const [autoScore, setAutoScore] = useState(aiSettings.autoScoreOnSubmit);
  const [autoUnits, setAutoUnits] = useState(aiSettings.autoDetectImpactedUnits);
  const [autoCompliance, setAutoCompliance] = useState(
    aiSettings.autoFlagCompliance
  );
  const [autoDigest, setAutoDigest] = useState(aiSettings.autoWeeklyDigest);
  const [savingAi, setSavingAi] = useState(false);
  const [digestText, setDigestText] = useState('');
  const [digestEngine, setDigestEngine] = useState('');
  const [generatingDigest, setGeneratingDigest] = useState(false);
  const [copiedDigest, setCopiedDigest] = useState(false);

  useEffect(() => {
    setAiModel(aiSettings.model);
    setAiBackend(aiSettings.backend);
    setAutoScore(aiSettings.autoScoreOnSubmit);
    setAutoUnits(aiSettings.autoDetectImpactedUnits);
    setAutoCompliance(aiSettings.autoFlagCompliance);
    setAutoDigest(aiSettings.autoWeeklyDigest);
  }, [aiSettings]);

  // ── 2. Tool Connectors State ────────────────────────────────────────
  const [connName, setConnName] = useState('');
  const [connProvider, setConnProvider] =
    useState<ConnectorProvider>('google_chat');
  const [connUrl, setConnUrl] = useState('');
  const [connSecret, setConnSecret] = useState('');
  const [connTeamFilter, setConnTeamFilter] = useState<TeamName | 'ALL'>('ALL');
  const [connEvents, setConnEvents] = useState<AutomationEvent[]>([
    'request.created',
    'request.updated',
    'unit.impact_requested',
    'digest.stale_requests',
  ]);
  const [connError, setConnError] = useState<string | null>(null);
  const [savingConn, setSavingConn] = useState(false);
  const [copiedSheetsScript, setCopiedSheetsScript] = useState(false);

  // ── 3. Excel & Google Docs State ────────────────────────────────────
  const [excelFileLabel, setExcelFileLabel] = useState('');
  const [excelPreview, setExcelPreview] = useState<ParsedExcelRequestRow[]>([]);
  const [excelBusy, setExcelBusy] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);

  const [gdocUrl, setGdocUrl] = useState('');
  const [gdocTarget, setGdocTarget] = useState<'vision' | 'prd' | 'roadmap'>(
    'prd'
  );
  const [gdocTeam, setGdocTeam] = useState<TeamName>('Product Committee');
  const [gdocTitle, setGdocTitle] = useState('');
  const [gdocBusy, setGdocBusy] = useState(false);
  const [gdocError, setGdocError] = useState<string | null>(null);

  // ── 4. Google Forms State ───────────────────────────────────────────
  const [formUrl, setFormUrl] = useState(
    intakeSettings.googleFormUrl || DEFAULT_VITARA_GOOGLE_FORM_URL
  );
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [simRequester, setSimRequester] = useState('Kofi Mensah');
  const [simEmail, setSimEmail] = useState('kofi.mensah@vitara.ag');
  const [simTeam, setSimTeam] = useState<TeamName>('Logistics');
  const [simProblem, setSimProblem] = useState(
    'Warehouse bag transfers between regional depots take manual spreadsheets to reconcile against inbound receipts.'
  );
  const [simOutcome, setSimOutcome] = useState(
    'Automatic alert and variance summary whenever dispatched bag counts differ from inbound warehouse receipts.'
  );
  const [simModel, setSimModel] = useState(
    'Similar to the existing PRE reconciliation status view in TreeSyt.'
  );
  const [simConsequences, setSimConsequences] = useState(
    'Finance and Logistics spend 4+ hours each week chasing stock discrepancies.'
  );
  const [simBusy, setSimBusy] = useState(false);

  // ── 5. Sweep State ──────────────────────────────────────────────────
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepSummary, setSweepSummary] = useState<string | null>(null);

  useEffect(() => {
    setFormUrl(intakeSettings.googleFormUrl || DEFAULT_VITARA_GOOGLE_FORM_URL);
  }, [intakeSettings.googleFormUrl]);

  const appsScriptSnippet = buildTreesytFormAppsScript(
    FORM_WEBHOOK_URL,
    revealedSecret
  );

  const sheetsAppsScript = `// Google Sheet -> Extensions -> Apps Script -> Deploy as Web App
// Optional: set SHARED_SECRET to match the Signing Secret configured in Connected Tools.
const SHARED_SECRET = '';

function safeCell_(val) {
  const s = val === null || val === undefined ? '' : String(val);
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
}

function doPost(e) {
  const rawBody = e && e.postData ? String(e.postData.contents || '') : '';
  const data = JSON.parse(rawBody || '{}');
  if (SHARED_SECRET) {
    const sig = (e && e.parameter && e.parameter.secret) || data.sharedSecret || '';
    if (sig !== SHARED_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Requests')
    || SpreadsheetApp.getActiveSpreadsheet().insertSheet('Requests');
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['ID','Title','Team','Requester','Status','Timing','AI Score','Updated']);
  }
  const rows = sheet.getDataRange().getValues();
  const rawId = String(data.displayId || '');
  const safeId = safeCell_(rawId);
  const idx = rows.findIndex(r => String(r[0]) === rawId);
  const row = [
    safeId,
    safeCell_(data.title),
    safeCell_(data.team),
    safeCell_(data.requesterName),
    safeCell_(data.status),
    safeCell_(data.timing),
    safeCell_(data.aiScore),
    safeCell_(data.updatedAt)
  ];
  if (idx > 0) sheet.getRange(idx + 1, 1, 1, row.length).setValues([row]);
  else sheet.appendRow(row);
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      await onConfigureAiSettings({
        model: aiModel,
        backend: aiBackend,
        autoScoreOnSubmit: autoScore,
        autoDetectImpactedUnits: autoUnits,
        autoFlagCompliance: autoCompliance,
        autoWeeklyDigest: autoDigest,
      });
    } catch (err) {
      onError(err);
    } finally {
      setSavingAi(false);
    }
  };

  const handleGenerateDigest = async () => {
    setGeneratingDigest(true);
    try {
      const res = await generateExecutiveDigestWithFirebaseAi(
        requests,
        vision,
        aiSettings,
        isLive
      );
      setDigestText(res.digest);
      setDigestEngine(res.engine);
    } catch (err) {
      onError(err);
    } finally {
      setGeneratingDigest(false);
    }
  };

  const handleAddConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnError(null);
    const check = validateConnectorWebhookUrl(connUrl, connProvider);
    if (!check.ok) {
      setConnError(check.message);
      return;
    }
    const parsed = upsertConnectorSchema.safeParse({
      name: connName,
      provider: connProvider,
      enabled: true,
      webhookUrl: connUrl,
      signingSecret: connSecret.trim() || null,
      events: connEvents,
      teamFilter: connTeamFilter,
    });
    if (!parsed.success) {
      setConnError(parsed.error.issues[0]?.message ?? 'Invalid connector.');
      return;
    }
    setSavingConn(true);
    try {
      await onUpsertConnector(parsed.data);
      setConnName('');
      setConnUrl('');
      setConnSecret('');
    } catch (err) {
      setConnError(extractErrorMessage(err));
    } finally {
      setSavingConn(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelError(null);
    try {
      const rows = await parseExcelWorkbookFile(file);
      setExcelFileLabel(file.name);
      setExcelPreview(rows);
      if (rows.length === 0) {
        setExcelError(
          'No valid rows detected. Include Title and Problem/Description columns.'
        );
      }
    } catch (err) {
      setExcelError(extractErrorMessage(err));
    }
  };

  const handleCommitExcelImport = async () => {
    if (excelPreview.length === 0) return;
    setExcelBusy(true);
    setExcelError(null);
    try {
      await onBulkImportRequests(excelFileLabel || 'Excel (.xlsx)', excelPreview);
      setExcelPreview([]);
      setExcelFileLabel('');
    } catch (err) {
      setExcelError(extractErrorMessage(err));
    } finally {
      setExcelBusy(false);
    }
  };

  const handleImportGoogleDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setGdocBusy(true);
    setGdocError(null);
    try {
      await onImportGoogleDoc({
        docUrl: gdocUrl.trim(),
        target: gdocTarget,
        ownerTeam: gdocTeam,
        titleOverride: gdocTitle.trim() || undefined,
      });
      setGdocUrl('');
      setGdocTitle('');
    } catch (err) {
      setGdocError(extractErrorMessage(err));
    } finally {
      setGdocBusy(false);
    }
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
    if (isLive) {
      onError(
        'Live Google Form simulation is Preview-only so test entries do not affect live production records.'
      );
      return;
    }
    setSimBusy(true);
    try {
      const composed = composeTreesytFormRequest({
        requesterName: simRequester,
        requesterEmail: simEmail,
        problemSummary: simProblem,
        expectedOutcome: simOutcome,
        referenceModel: simModel,
        consequences: simConsequences,
      });
      await onSimulateGoogleForm({
        title: composed.title,
        problem: composed.problem,
        team: simTeam,
        priority: 'Requester scored P1',
        visibility: 'team',
        impactedUnits: [simTeam],
        source: 'Google Form',
        requesterNameOverride: composed.requesterName,
      });
    } catch (err) {
      onError(err);
    } finally {
      setSimBusy(false);
    }
  };

  const handleRunSweep = async () => {
    setSweepBusy(true);
    try {
      const res = await onRunAutomationSweep();
      setSweepSummary(res.summary);
    } catch (err) {
      onError(err);
    } finally {
      setSweepBusy(false);
    }
  };

  const toggleEvent = (ev: AutomationEvent) => {
    setConnEvents((prev) =>
      prev.includes(ev)
        ? prev.length > 1
          ? prev.filter((x) => x !== ev)
          : prev
        : [...prev, ev]
    );
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            {
              key: 'ai',
              label: lang === 'fr' ? 'Assistant IA' : 'AI Assistant',
              icon: Sparkles,
            },
            {
              key: 'connectors',
              label:
                lang === 'fr'
                  ? `Outils connectés (${connectors.length})`
                  : `Connected Tools (${connectors.length})`,
              icon: Webhook,
            },
            {
              key: 'excel_docs',
              label:
                lang === 'fr'
                  ? 'Excel (.xlsx) et Google Docs'
                  : 'Excel (.xlsx) & Google Docs',
              icon: FileSpreadsheet,
            },
            {
              key: 'forms',
              label: lang === 'fr' ? 'Formulaires Google' : 'Google Forms',
              icon: FileText,
            },
            {
              key: 'logs',
              label:
                lang === 'fr'
                  ? `Contrôles hebdo et activité (${automationLogs.length})`
                  : `Weekly Checks & Activity (${automationLogs.length})`,
              icon: Activity,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSubTab(item.key as typeof subTab)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. AI ASSISTANT */}
      {subTab === 'ai' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form
            onSubmit={handleSaveAi}
            className="min-w-0 space-y-4 rounded-3xl surface-card p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-accent">
                  <Bot className="h-3.5 w-3.5" />
                  {lang === 'fr' ? 'Assistant IA Vitara' : 'Vitara AI Assistant'}
                </span>
                <div className="flex items-center gap-1.5">
                  <h3 className="mt-2 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Mode IA actif et règles d’automatisation'
                      : 'Active AI Mode & Automation Policy'}
                  </h3>
                  <InfoHint
                    title={CONCEPT_EXPLANATIONS.ai_assistant.title}
                    content={CONCEPT_EXPLANATIONS.ai_assistant.body}
                    placement="top"
                  />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Pilote la notation automatique, le tri Google Chat/Form, la rédaction de Spécifications produit par l’IA et la Feuille de route.'
                    : 'Powers automatic priority scoring, Google Chat/Form triage, AI Product Spec drafting, and Roadmap organization.'}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr' ? 'Mode IA' : 'AI Mode'}
                </label>
                <select
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value as AiModel)}
                  disabled={!isSuperAdmin}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {AI_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {AI_MODEL_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {lang === 'fr' ? 'Niveau de service IA' : 'AI Service Tier'}
                </label>
                <select
                  value={aiBackend}
                  onChange={(e) => setAiBackend(e.target.value as AiBackend)}
                  disabled={!isSuperAdmin}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {AI_BACKENDS.map((b) => (
                    <option key={b} value={b}>
                      {AI_BACKEND_LABELS[b]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs">
              {[
                {
                  label:
                    lang === 'fr'
                      ? 'Évaluer automatiquement chaque demande selon la Vision et la Feuille de route'
                      : 'Auto-score every submitted request against Vision & Roadmap',
                  checked: autoScore,
                  set: setAutoScore,
                },
                {
                  label:
                    lang === 'fr'
                      ? 'Détecter automatiquement les unités concernées et notifier les chefs d’unité'
                      : 'Auto-detect impacted units & notify Unit Leads',
                  checked: autoUnits,
                  set: setAutoUnits,
                },
                {
                  label:
                    lang === 'fr'
                      ? 'Signaler automatiquement les risques de conformité et données personnelles'
                      : 'Auto-flag personal-details & stock-transfer compliance risks',
                  checked: autoCompliance,
                  set: setAutoCompliance,
                },
                {
                  label:
                    lang === 'fr'
                      ? 'Exécuter le contrôle hebdomadaire automatique (lundi 09h00)'
                      : 'Run automated Monday 09:00 needs-update & alignment summary',
                  checked: autoDigest,
                  set: setAutoDigest,
                },
              ].map((t) => (
                <label
                  key={t.label}
                  className="flex items-center gap-2.5 text-[var(--text-primary)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={t.checked}
                    disabled={!isSuperAdmin}
                    onChange={(e) => t.set(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>

            {isSuperAdmin && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingAi}
                  className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                >
                  {savingAi
                    ? lang === 'fr'
                      ? 'Enregistrement...'
                      : 'Saving...'
                    : lang === 'fr'
                      ? 'Enregistrer la politique IA'
                      : 'Save AI Policy'}
                </button>
              </div>
            )}
          </form>

          {/* AI Executive Digest Generator */}
          <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  {lang === 'fr'
                    ? 'Synthèse hebdomadaire direction par l’IA'
                    : 'AI Weekly Leadership Digest'}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Utilise l’IA Vitara pour résumer les demandes ouvertes, dates confirmées, estimations dépassées et validations en attente.'
                    : 'Uses Vitara AI to summarize open requests, committed dates, overdue estimates, and pending Unit Lead checks for Google Chat or email.'}
                </p>
              </div>
              <button
                type="button"
                disabled={generatingDigest}
                onClick={handleGenerateDigest}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50 btn-tactile cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatingDigest
                  ? lang === 'fr'
                    ? 'Rédaction...'
                    : 'Drafting...'
                  : lang === 'fr'
                    ? 'Rédiger avec l’IA'
                    : 'Draft with AI'}
              </button>
            </div>

            {digestText ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Generated via {digestEngine}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(digestText);
                      setCopiedDigest(true);
                      setTimeout(() => setCopiedDigest(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] cursor-pointer"
                  >
                    {copiedDigest ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedDigest ? 'Copied!' : 'Copy digest'}
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-[var(--bg-elevated)] p-3.5 font-mono-tabular text-xs leading-relaxed text-[var(--text-primary)]">
                  {digestText}
                </pre>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-8 text-center text-xs text-[var(--text-muted)]">
                Click <strong>Draft with AI</strong> to synthesize a Google Chat-ready digest across {requests.length} requests.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. CONNECTED TOOLS (Google Chat, Sheets, Slack, Teams, Webhooks) */}
      {subTab === 'connectors' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  Active Tool Automations ({connectors.length})
                </h3>
                <InfoHint
                  title={CONCEPT_EXPLANATIONS.connected_tools.title}
                  content={CONCEPT_EXPLANATIONS.connected_tools.body}
                  placement="top"
                />
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Automatically send Google Chat summary cards, update Google Sheets rows, or notify Slack / Teams / Zapier / ClickUp on every portal update.
              </p>
            </div>

            <div className="space-y-3">
              {connectors.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No tool connections added yet. Add Google Chat, Google Sheets, Slack, or another tool on the right.
                </p>
              ) : (
                connectors.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {c.name}
                          </span>
                          <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-accent">
                            {CONNECTOR_PROVIDER_LABELS[c.provider]}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              c.lastStatus === 'ok'
                                ? 'badge-success'
                                : c.lastStatus === 'error'
                                  ? 'badge-danger'
                                  : 'badge-neutral'
                            }`}
                          >
                            {c.lastStatus === 'ok'
                              ? 'Healthy'
                              : c.lastStatus === 'error'
                                ? 'Delivery error'
                                : 'Untested'}
                          </span>
                        </div>
                        <div className="mt-1 break-all font-mono-tabular text-[11px] text-[var(--text-muted)]">
                          {c.maskedUrl} · Team: {c.teamFilter}
                        </div>
                      </div>

                      {isSuperAdmin && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void onTestConnector(c.id).catch(onError)
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            Test
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${c.name}`}
                            onClick={() =>
                              void onDeleteConnector(c.id).catch(onError)
                            }
                            className="rounded-full p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {c.events.map((ev) => (
                        <span
                          key={ev}
                          className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
                        >
                          {formatEventLabel(ev)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Inbound Google Chat Bot & Google Sheets Apps Script */}
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Google Chat Bot Link (`status REQ-104` or `/request Team | Title | Problem`)
                </div>
                <div className="mt-1 break-all font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                  {CHAT_WEBHOOK_URL}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Google Sheets Auto-Sync Setup
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(sheetsAppsScript);
                      setCopiedSheetsScript(true);
                      setTimeout(() => setCopiedSheetsScript(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] cursor-pointer"
                  >
                    {copiedSheetsScript ? 'Copied' : 'Copy script'}
                  </button>
                </div>
                <pre className="max-h-40 overflow-auto rounded-2xl bg-[var(--bg-elevated)] p-3 font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                  {sheetsAppsScript}
                </pre>
              </div>
            </div>
          </div>

          {/* Add Connector Form */}
          <form
            onSubmit={handleAddConnector}
            className="min-w-0 space-y-3.5 rounded-3xl surface-card p-5"
          >
            <div>
              <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                Add Tool Connection
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Connection links and security keys are stored safely on the server and never exposed publicly.
              </p>
            </div>

            {!isSuperAdmin ? (
              <div className="rounded-2xl px-4 py-3 text-xs badge-warning">
                Only Super Admins can add, test, or remove tool connections.
              </div>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Connector name *
                    </label>
                    <input
                      type="text"
                      required
                      value={connName}
                      onChange={(e) => setConnName(e.target.value)}
                      placeholder="e.g., Finance Google Chat Space"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Provider
                    </label>
                    <select
                      value={connProvider}
                      onChange={(e) =>
                        setConnProvider(e.target.value as ConnectorProvider)
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      {CONNECTOR_PROVIDERS.map((p) => (
                        <option key={p} value={p}>
                          {CONNECTOR_PROVIDER_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Connection Link *
                  </label>
                  <input
                    type="url"
                    required
                    value={connUrl}
                    onChange={(e) => setConnUrl(e.target.value)}
                    placeholder={
                      connProvider === 'google_chat'
                        ? 'https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...'
                        : connProvider === 'google_sheets'
                          ? 'https://script.google.com/macros/s/.../exec'
                          : connProvider === 'slack'
                            ? 'https://hooks.slack.com/services/...'
                            : 'https://hooks.zapier.com/hooks/catch/...'
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Team Scope Filter
                    </label>
                    <select
                      value={connTeamFilter}
                      onChange={(e) =>
                        setConnTeamFilter(e.target.value as TeamName | 'ALL')
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      <option value="ALL">All teams &amp; units</option>
                      {TEAMS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Security Key (optional)
                    </label>
                    <input
                      type="password"
                      value={connSecret}
                      onChange={(e) => setConnSecret(e.target.value)}
                      placeholder="Optional security key"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Subscribed Automation Events
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {AUTOMATION_EVENTS.map((ev) => {
                      const active = connEvents.includes(ev);
                      return (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => toggleEvent(ev)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {translateAutomationEvent(ev, lang)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {connError && (
                  <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                    {connError}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingConn}
                    className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                  >
                    {savingConn ? 'Saving...' : 'Save Connector'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* 3. EXCEL (.xlsx) & GOOGLE DOCS */}
      {subTab === 'excel_docs' && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Excel Export + Bulk Import */}
          <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  {lang === 'fr'
                    ? 'Export Excel (.xlsx) et import massif IA'
                    : 'Excel (.xlsx) Export & Bulk AI Import'}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Téléchargez un classeur 4 feuilles (Demandes, Feuille de route, Vision, Indicateurs) ou importez un fichier Excel/CSV pour noter et router en masse.'
                    : 'Download a 4-sheet formatted workbook (Requests, Roadmap, Vision, KPIs) or upload an Excel/CSV backlog to auto-score & route in bulk.'}
                </p>
              </div>
              {canExportData && (
                <button
                  type="button"
                  onClick={() =>
                    void exportPortalWorkbook(requests, roadmap, vision).catch(
                      onError
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {lang === 'fr'
                    ? 'Exporter Excel (.xlsx)'
                    : 'Export Excel (.xlsx)'}
                </button>
              )}
            </div>

            {isAdmin && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Import Requests from Excel (.xlsx / .csv)
                  </span>
                  <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    Choose .xlsx / .csv
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      onChange={handleExcelUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {excelPreview.length > 0 && (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {excelFileLabel} — {excelPreview.length} valid row(s) ready
                      </span>
                      <button
                        type="button"
                        disabled={excelBusy}
                        onClick={handleCommitExcelImport}
                        className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] disabled:opacity-50 btn-tactile cursor-pointer"
                      >
                        {excelBusy
                          ? 'AI Scoring & Importing...'
                          : `Import ${excelPreview.length} Row(s)`}
                      </button>
                    </div>
                    <div className="max-h-40 space-y-1.5 overflow-auto">
                      {excelPreview.slice(0, 8).map((r, i) => (
                        <div
                          key={i}
                          className="rounded-xl bg-[var(--bg-surface)] px-3 py-1.5"
                        >
                          <span className="font-semibold text-[var(--text-primary)]">
                            {r.title}
                          </span>{' '}
                          <span className="text-[var(--text-muted)]">
                            · {r.team} · {r.requesterName}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {excelError && (
                  <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                    {excelError}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Google Docs Direct Importer */}
          <form
            onSubmit={handleImportGoogleDoc}
            className="min-w-0 space-y-3.5 rounded-3xl surface-card p-5"
          >
            <div>
              <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                Google Docs Live Importer
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Paste a Google Docs link (<code className="font-mono-tabular">https://docs.google.com/document/d/...</code>) to import directly into Company Vision, Product Specs, or Quarterly Roadmap.
              </p>
            </div>

            {!isAdmin ? (
              <div className="rounded-2xl px-4 py-3 text-xs badge-warning">
                Sign in as Product Admin or Super Admin to import Google Docs.
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Google Doc URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={gdocUrl}
                    onChange={(e) => setGdocUrl(e.target.value)}
                    placeholder="https://docs.google.com/document/d/1AbC.../edit"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Import Target
                    </label>
                    <select
                      value={gdocTarget}
                      onChange={(e) =>
                        setGdocTarget(
                          e.target.value as 'vision' | 'prd' | 'roadmap'
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      <option value="prd">Product Specs</option>
                      <option value="roadmap">Roadmap Items</option>
                      <option value="vision">Company Vision</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Owner Team
                    </label>
                    <select
                      value={gdocTeam}
                      onChange={(e) => setGdocTeam(e.target.value as TeamName)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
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
                      Title Override
                    </label>
                    <input
                      type="text"
                      value={gdocTitle}
                      onChange={(e) => setGdocTitle(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                {gdocError && (
                  <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                    {gdocError}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={gdocBusy}
                    className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
                  >
                    {gdocBusy ? 'Importing Google Doc...' : 'Import Google Doc'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* 4. GOOGLE FORMS */}
      {subTab === 'forms' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Google Form Connection
                </div>
                <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  Connect TREESYT Feature Request Form
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Form submissions are verified with your security key, scored automatically by AI, and routed to impacted Unit Leads and connected tools.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Connected Form Questions
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TREESYT_FORM_QUESTIONS.map((q) => (
                  <span
                    key={q}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                  >
                    {q}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                Team is matched automatically from the requester&apos;s profile or request details.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Form Connection Link
              </div>
              <div className="mt-1 break-all font-mono-tabular text-[var(--text-primary)]">
                {FORM_WEBHOOK_URL}
              </div>
            </div>

            {(intakeSettings.googleFormUrl || DEFAULT_VITARA_GOOGLE_FORM_URL) &&
              isValidHttpsUrl(
                intakeSettings.googleFormUrl || DEFAULT_VITARA_GOOGLE_FORM_URL
              ) && (
                <a
                  href={
                    intakeSettings.googleFormUrl ||
                    DEFAULT_VITARA_GOOGLE_FORM_URL
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Open TREESYT Feature Request Form
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

            {isSuperAdmin && (
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Google Form Link (Super Admin)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder={DEFAULT_VITARA_GOOGLE_FORM_URL}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleSaveConfig(false)}
                    className="rounded-full border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    Save Link
                  </button>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleSaveConfig(true)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold badge-warning hover:opacity-90 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Generate New Key
                  </button>
                </div>
                {revealedSecret && (
                  <div className="rounded-2xl p-3 text-xs badge-success">
                    <div className="font-semibold">
                      New Security Key (shown once — already inserted into the script below):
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

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                3-Step Form Setup
              </div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                <li>
                  Click <strong>Save Link</strong> &amp; <strong>Generate New Key</strong> above so the script below fills in your security key automatically.
                </li>
                <li>
                  Open the Google Form → <strong>⋮</strong> (More) → <strong>Script editor</strong> → paste the script and save.
                </li>
                <li>
                  Open <strong>Triggers</strong> (alarm clock icon) → <strong>Add Trigger</strong> → <code>onFormSubmit</code> → <strong>On form submit</strong>. Run <code>backfillExistingFormResponses</code> once if you want to import past entries.
                </li>
              </ol>
            </div>

            <div className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Google Form Auto-Connect Script
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(appsScriptSnippet);
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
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
              <pre className="max-h-52 w-full overflow-auto rounded-2xl bg-[var(--bg-elevated)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {appsScriptSnippet}
              </pre>
            </div>
          </div>

          <div className="min-w-0 space-y-5">
            <form
              onSubmit={handleSimulate}
              className="space-y-3 rounded-3xl surface-card p-5"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Test Google Form Flow {isLive ? '(Preview Only)' : ''}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isLive
                    ? 'Use Staging Preview mode to test Google Form entries without adding test items to your live workspace.'
                    : 'Simulates an employee submitting the TREESYT Feature Request Google Form to preview AI scoring and Unit Lead alerts.'}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={simRequester}
                  onChange={(e) => setSimRequester(e.target.value)}
                  placeholder="Name of feature requester"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="email"
                  value={simEmail}
                  onChange={(e) => setSimEmail(e.target.value)}
                  placeholder="Requester email"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={simTeam}
                  onChange={(e) => setSimTeam(e.target.value as TeamName)}
                  aria-label="Inferred or selected team"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={simProblem}
                  onChange={(e) => setSimProblem(e.target.value)}
                  placeholder="What problem are you facing that this feature/change would solve?"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              <textarea
                rows={2}
                required
                value={simOutcome}
                onChange={(e) => setSimOutcome(e.target.value)}
                placeholder="What specific outcome do you expect from this feature/change?"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <textarea
                  rows={2}
                  value={simModel}
                  onChange={(e) => setSimModel(e.target.value)}
                  placeholder="Similar features seen or used elsewhere"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
                />
                <textarea
                  rows={2}
                  value={simConsequences}
                  onChange={(e) => setSimConsequences(e.target.value)}
                  placeholder="Consequences if not implemented"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={simBusy || isLive}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  {simBusy
                    ? 'Importing...'
                    : isLive
                      ? 'Available in Preview'
                      : 'Run Google Form Test'}
                </button>
              </div>
            </form>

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
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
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
                        <div className="truncate text-[var(--text-secondary)]">
                          {log.title}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full px-2 py-0.5 font-mono-tabular text-[11px] font-semibold badge-accent">
                        AI {log.aiScore}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. AUTOMATED SWEEPS & LOGS */}
      {subTab === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl surface-card p-5">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
                  Weekly Checks &amp; Activity Log
                </h3>
                <InfoHint
                  title={CONCEPT_EXPLANATIONS.weekly_checks.title}
                  content={CONCEPT_EXPLANATIONS.weekly_checks.body}
                  placement="top"
                />
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Runs automatically every Monday at 9:00 AM or on demand to flag overdue estimates and notify connected tools.
              </p>
              {sweepSummary && (
                <p className="mt-2 rounded-xl px-3 py-2 text-xs badge-success">
                  {sweepSummary}
                </p>
              )}
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={sweepBusy}
                onClick={handleRunSweep}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {sweepBusy ? 'Checking...' : 'Run Weekly Check Now'}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {automationLogs.length === 0 ? (
              <div className="rounded-3xl surface-card p-10 text-center text-xs text-[var(--text-muted)]">
                No automated activity recorded yet.
              </div>
            ) : (
              automationLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl surface-card px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          log.status === 'sent'
                            ? 'badge-success'
                            : log.status === 'failed'
                              ? 'badge-danger'
                              : 'badge-neutral'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {log.connectorName}
                      </span>
                      <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {translateAutomationEvent(log.event, lang)}
                      </span>
                      {log.requestDisplayId && (
                        <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-tabular text-[10px] text-[var(--accent)]">
                          {log.requestDisplayId}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {log.detail}
                    </p>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
