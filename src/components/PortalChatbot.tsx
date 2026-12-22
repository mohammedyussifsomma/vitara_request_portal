'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Compass,
  FilePlus2,
  Layers,
  RotateCcw,
  Send,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { getConceptExplanation } from '@/domain/explanations';
import {
  translatePriority,
  translateStatus,
  translateTeam,
  translateTier,
} from '@/domain/i18n';
import { REQUESTER_PRIORITIES, TEAMS, type TeamName } from '@/domain/types';
import {
  executePortalTool,
  getAvailablePortalTools,
  runAssistantTurn,
  type ChatMessage,
  type ChatRequestDraft,
  type PortalToolCategory,
  type PortalToolContext,
} from '@/lib/portalMcp';
import { HelpTooltip } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';

interface PortalChatbotProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: PortalToolContext;
  hasOtherModalOpen?: boolean;
  /** Off where the header's own Ask AI button is enough. */
  showLauncher?: boolean;
}

const CATEGORY_LABELS_EN: Record<PortalToolCategory, string> = {
  requests: 'Requests & Tracking',
  strategy: 'Company Vision',
  product: 'Product Hub & Specs',
  tools: 'Connected Tools & Export',
};

const CATEGORY_LABELS_FR: Record<PortalToolCategory, string> = {
  requests: 'Demandes et suivi',
  strategy: 'Vision d’entreprise',
  product: 'Espace Produit & Spécifications',
  tools: 'Outils connectés et export',
};

function renderFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      {lines.map((line, i) => (
        <p key={i}>{renderFormattedLine(line)}</p>
      ))}
    </div>
  );
}

export function PortalChatbot({
  open,
  onOpenChange,
  context,
  hasOtherModalOpen = false,
  showLauncher = true,
}: PortalChatbotProps) {
  const { lang, t } = useLanguage();
  const categoryLabels = lang === 'fr' ? CATEGORY_LABELS_FR : CATEGORY_LABELS_EN;
  const availableTools = useMemo(
    () => getAvailablePortalTools(context),
    [context]
  );

  const initialGreeting = useMemo<ChatMessage>(
    () => ({
      id: 'welcome',
      role: 'assistant',
      createdAt: new Date().toISOString(),
      content:
        lang === 'fr'
          ? `Bonjour ${context.displayName.split(' ')[0]} ! Décrivez un problème terrain, une idée ou un besoin dans vos mots et je préparerai une demande structurée avec son score IA. Vous pouvez aussi me demander un résumé, exporter vers Excel ou activer vos outils connectés.`
          : `Hi ${context.displayName.split(' ')[0]}! Describe any workflow problem, feature idea, or bug in plain words and I'll turn it into a scored request for you. You can also ask me to check statuses, export Excel, or trigger your connected tools.`,
      suggestedPrompts:
        lang === 'fr'
          ? [
              'Nous avons besoin d’alertes hors ligne sur le poids des sacs en entrepôt pour la Logistique.',
              'Donne-moi un résumé global des demandes',
              'Afficher les demandes qui nécessitent une mise à jour',
              ...(context.canViewVision
                ? ['Quelles sont les priorités actuelles de l’entreprise ?']
                : []),
            ]
          : [
              'We need offline bag weight alerts in TreeSyt for Logistics warehouse officers.',
              'Give me a quick overview of all requests',
              'Show open requests that need an update',
              ...(context.canViewVision
                ? ['What are our top company priorities right now?']
                : []),
            ],
    }),
    [context.displayName, context.canViewVision, lang]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([initialGreeting]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [showToolsCatalog, setShowToolsCatalog] = useState(false);
  const [submittingDraftMsgId, setSubmittingDraftMsgId] = useState<string | null>(
    null
  );
  const [draftEdits, setDraftEdits] = useState<
    Record<string, ChatRequestDraft>
  >({});

  const listEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome' ? [initialGreeting] : prev
    );
  }, [initialGreeting]);

  useEffect(() => {
    if (!open) return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking, open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasOtherModalOpen) onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, hasOtherModalOpen, onOpenChange]);

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || thinking) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    // H9: Merge any inline user draftEdits into history before running assistant turn
    const mergedMessages = messages.map((m) =>
      m.draft && draftEdits[m.id] ? { ...m, draft: draftEdits[m.id] } : m
    );
    const nextHistory = [...mergedMessages, userMsg];
    setMessages(nextHistory);
    if (!rawText) setInput('');
    setShowToolsCatalog(false);
    setThinking(true);

    try {
      const res = await runAssistantTurn(text, nextHistory, context);
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        toolLabel: res.toolLabel,
        draft: res.draft,
        requestRefs: res.requestRefs,
        suggestedPrompts: res.suggestedPrompts,
      };

      // H9: If user confirmed a draft via text ("yes"/"submit"), mark that draft submitted so it can't be double-submitted
      const submittedDisplayId =
        res.toolName === 'create_request'
          ? res.requestRefs?.[0]?.displayId ?? 'Submitted'
          : null;
      const pendingDraftMsgId = submittedDisplayId
        ? [...mergedMessages]
            .reverse()
            .find((m) => m.role === 'assistant' && m.draft && !m.draftSubmittedId)
            ?.id
        : null;

      setMessages((prev) => [
        ...prev.map((m) =>
          pendingDraftMsgId && m.id === pendingDraftMsgId && submittedDisplayId
            ? { ...m, draftSubmittedId: submittedDisplayId }
            : m
        ),
        assistantMsg,
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content:
            lang === 'fr'
              ? 'Un imprévu a interrompu cette action. Veuillez reformuler ou ouvrir le formulaire complet.'
              : 'Something interrupted that request. Please try phrasing it again or open the full request form.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const getDraftForMsg = (msg: ChatMessage): ChatRequestDraft | null => {
    if (!msg.draft) return null;
    return draftEdits[msg.id] ?? msg.draft;
  };

  const updateDraftField = (
    msgId: string,
    baseDraft: ChatRequestDraft,
    patch: Partial<
      Pick<
        ChatRequestDraft,
        'title' | 'problem' | 'team' | 'priority' | 'visibility'
      >
    >
  ) => {
    const current = draftEdits[msgId] ?? baseDraft;
    const nextTitle = patch.title ?? current.title;
    const nextProblem = patch.problem ?? current.problem;
    const nextTeam = patch.team ?? current.team;
    const nextPriority = patch.priority ?? current.priority;
    const nextVisibility = patch.visibility ?? current.visibility;

    const recalculated = computeDeterministicAlignment(
      {
        title: nextTitle,
        problem: nextProblem,
        team: nextTeam,
        priority: nextPriority,
      },
      context.vision,
      context.roadmap,
      context.framework
    );

    setDraftEdits((prev) => ({
      ...prev,
      [msgId]: {
        ...current,
        title: nextTitle,
        problem: nextProblem,
        team: nextTeam,
        priority: nextPriority,
        visibility: nextVisibility,
        impactedUnits: recalculated.impactedUnits,
        assessment: recalculated,
      },
    }));
  };

  const submitChatDraft = async (msgId: string, draft: ChatRequestDraft) => {
    if (submittingDraftMsgId === msgId) return;
    setSubmittingDraftMsgId(msgId);
    try {
      const res = await executePortalTool(
        'create_request',
        {
          title: draft.title,
          problem: draft.problem,
          team: draft.team,
          priority: draft.priority,
          impactedUnits: draft.impactedUnits,
          visibility: draft.visibility,
        },
        context,
        lang
      );

      const createdDisplayId = res.requestRefs?.[0]?.displayId ?? 'Submitted';
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                draftSubmittedId: res.ok ? createdDisplayId : undefined,
              }
            : m
        ),
        {
          id: `created-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          createdAt: new Date().toISOString(),
          toolLabel: res.toolLabel,
          requestRefs: res.requestRefs,
          suggestedPrompts: res.suggestedPrompts,
        },
      ]);
    } finally {
      setSubmittingDraftMsgId(null);
    }
  };

  const toolsByCategory = useMemo(() => {
    const map: Record<PortalToolCategory, typeof availableTools> = {
      requests: [],
      strategy: [],
      product: [],
      tools: [],
    };
    for (const tool of availableTools) {
      map[tool.category].push(tool);
    }
    return map;
  }, [availableTools]);

  return (
    <>
      {/* Floating Assistant Launcher */}
      {!open && showLauncher && (
        <div className="fixed bottom-5 right-5 z-40">
          <HelpTooltip
            title={getConceptExplanation('assistant_chatbot', lang).title}
            content={getConceptExplanation('assistant_chatbot', lang).body}
            placement="left"
          >
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              aria-label={
                lang === 'fr'
                  ? 'Ouvrir l’Assistant IA Vitara'
                  : 'Open Vitara AI Assistant'
              }
              className="inline-flex items-center gap-2 rounded-full border px-4 py-3 text-xs font-bold shadow-2xl animate-pulse-soft btn-tactile cursor-pointer"
              style={{
                backgroundColor: 'var(--header-bg)',
                borderColor: 'var(--header-accent)',
                color: 'var(--header-text)',
              }}
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--header-accent)',
                  color: '#072014',
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span>{t('askVitaraAi')}</span>
            </button>
          </HelpTooltip>
        </div>
      )}

      {/* Slide-in Assistant Drawer */}
      {open && (
        <aside
          aria-label="Vitara AI Assistant"
          className="fixed bottom-4 right-4 z-50 flex h-[min(680px,calc(100vh-2rem))] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl animate-drawer-in"
        >
          {/* Header */}
          <div
            className="flex items-center justify-between gap-2 border-b px-4 py-3.5"
            style={{
              backgroundColor: 'var(--header-bg)',
              borderColor: 'var(--header-border)',
              color: 'var(--header-text)',
            }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: 'var(--header-accent)',
                  color: '#072014',
                }}
              >
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">
                  {t('assistantName')}
                </h2>
                <p
                  className="truncate text-[11px]"
                  style={{ color: 'var(--header-muted)' }}
                >
                  {t('assistantSub')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowToolsCatalog((v) => !v)}
                aria-pressed={showToolsCatalog}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold btn-tactile cursor-pointer ${
                  showToolsCatalog ? 'opacity-100' : 'opacity-85 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: showToolsCatalog
                    ? 'var(--header-accent)'
                    : 'var(--header-surface)',
                  borderColor: 'var(--header-border)',
                  color: showToolsCatalog ? '#072014' : 'var(--header-text)',
                }}
              >
                <Wrench className="h-3 w-3" />
                {t('actionsBtn')} ({availableTools.length})
              </button>

              <button
                type="button"
                aria-label={
                  lang === 'fr'
                    ? 'Réinitialiser la conversation'
                    : 'Reset conversation'
                }
                onClick={() => {
                  setMessages([initialGreeting]);
                  setDraftEdits({});
                  setShowToolsCatalog(false);
                }}
                className="rounded-full p-1.5 opacity-80 hover:opacity-100 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                aria-label={
                  lang === 'fr'
                    ? 'Fermer l’Assistant Vitara'
                    : 'Close Vitara Assistant'
                }
                onClick={() => onOpenChange(false)}
                className="rounded-full p-1.5 opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Built-in Actions Catalog Drawer OR Chat Messages */}
          {showToolsCatalog ? (
            <div className="flex-1 space-y-4 overflow-y-auto p-4 animate-tab-enter">
              <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-primary)]">
                <p className="font-semibold text-[var(--accent)]">
                  {lang === 'fr'
                    ? `Actions intégrées (${availableTools.length} actives pour votre rôle)`
                    : `Built-in Assistant Actions (${availableTools.length} enabled for your role)`}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {lang === 'fr'
                    ? 'Cliquez sur une action ci-dessous pour essayer son exemple dans le chat.'
                    : 'Click any action below to try its example prompt in chat.'}
                </p>
              </div>

              {(
                Object.entries(toolsByCategory) as Array<
                  [PortalToolCategory, typeof availableTools]
                >
              )
                .filter(([, list]) => list.length > 0)
                .map(([cat, list]) => (
                  <div key={cat} className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {cat === 'strategy' ? (
                        <Compass className="h-3.5 w-3.5" />
                      ) : cat === 'product' ? (
                        <Layers className="h-3.5 w-3.5" />
                      ) : (
                        <Wrench className="h-3.5 w-3.5" />
                      )}
                      {categoryLabels[cat]}
                    </div>
                    <div className="space-y-2">
                      {list.map((tool) => (
                        <button
                          key={tool.name}
                          type="button"
                          onClick={() => void sendMessage(tool.examplePrompt)}
                          className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left card-interactive cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {tool.label}
                            </span>
                            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--accent)]" />
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                            {tool.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const draft = getDraftForMsg(msg);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-2 ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    {!isUser && msg.toolLabel && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        <Wrench className="h-2.5 w-2.5" />
                        {msg.toolLabel}
                      </span>
                    )}

                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs ${
                        isUser
                          ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                          : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      ) : (
                        <FormattedText text={msg.content} />
                      )}
                    </div>

                    {/* Interactive Editable Request Draft Card */}
                    {draft && !msg.draftSubmittedId && (
                      <div className="w-full rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent)]">
                            <FilePlus2 className="h-3.5 w-3.5" />
                            {lang === 'fr'
                              ? 'Brouillon de demande'
                              : 'Ready Request Draft'}
                          </span>
                          <span className="rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold badge-accent">
                            {lang === 'fr' ? 'IA' : 'AI'}{' '}
                            {draft.assessment.alignmentScore}/100 ·{' '}
                            {translateTier(draft.assessment.alignmentTier, lang)}
                          </span>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            {lang === 'fr' ? 'Titre' : 'Title'}
                          </label>
                          <input
                            type="text"
                            value={draft.title}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, {
                                title: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                              {lang === 'fr' ? 'Équipe responsable' : 'Owner Team'}
                            </label>
                            <select
                              value={draft.team}
                              onChange={(e) =>
                                updateDraftField(msg.id, draft, {
                                  team: e.target.value as TeamName,
                                })
                              }
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                            >
                              {TEAMS.map((teamOpt) => (
                                <option key={teamOpt} value={teamOpt}>
                                  {translateTeam(teamOpt, lang)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                              {lang === 'fr' ? 'Priorité' : 'Priority'}
                            </label>
                            <select
                              value={draft.priority}
                              onChange={(e) =>
                                updateDraftField(msg.id, draft, {
                                  priority: e.target
                                    .value as ChatRequestDraft['priority'],
                                })
                              }
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                            >
                              {REQUESTER_PRIORITIES.map((p) => (
                                <option key={p} value={p}>
                                  {translatePriority(p, lang)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            {lang === 'fr' ? 'Visibilité' : 'Visibility'}
                          </label>
                          <select
                            aria-label={
                              lang === 'fr'
                                ? 'Visibilité du brouillon'
                                : 'Draft visibility'
                            }
                            value={draft.visibility}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, {
                                visibility: e.target.value as
                                  | 'team'
                                  | 'restricted',
                              })
                            }
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="team">
                              {lang === 'fr'
                                ? 'Toute l’équipe'
                                : 'Team-wide'}
                            </option>
                            <option value="restricted">
                              {lang === 'fr'
                                ? 'Restreinte (Confidentiel)'
                                : 'Restricted (Confidential)'}
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            {lang === 'fr' ? 'Problème et impact' : 'Problem & Impact'}
                          </label>
                          <textarea
                            rows={3}
                            value={draft.problem}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, {
                                problem: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)]"
                          />
                        </div>

                        {draft.impactedUnits.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-muted)]">
                            <span>
                              {lang === 'fr'
                                ? 'Unités concernées :'
                                : 'Affected Units:'}
                            </span>
                            {draft.impactedUnits.map((u) => (
                              <span
                                key={u}
                                className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-secondary)]"
                              >
                                {translateTeam(u, lang)}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              context.openSubmitWithPrefill({
                                title: draft.title,
                                problem: draft.problem,
                                team: draft.team,
                                priority: draft.priority,
                                visibility: draft.visibility,
                                source: 'Portal Assistant',
                              })
                            }
                            className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] btn-tactile cursor-pointer"
                          >
                            {t('openFullFormBtn')}
                          </button>

                          <button
                            type="button"
                            disabled={submittingDraftMsgId === msg.id}
                            onClick={() => void submitChatDraft(msg.id, draft)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pill-active-bg)] px-4 py-1.5 text-[11px] font-semibold text-[var(--pill-active-text)] hover:opacity-90 btn-tactile disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {submittingDraftMsgId === msg.id
                              ? lang === 'fr'
                                ? 'Création...'
                                : 'Creating...'
                              : t('createRequestBtn')}
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.draftSubmittedId && (
                      <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold badge-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lang === 'fr'
                          ? `Soumise sous ${msg.draftSubmittedId}`
                          : `Submitted as ${msg.draftSubmittedId}`}
                      </div>
                    )}

                    {/* Clickable Request Chips */}
                    {msg.requestRefs && msg.requestRefs.length > 0 && (
                      <div className="flex w-full flex-col gap-1.5">
                        {msg.requestRefs.map((ref) => (
                          <button
                            key={ref.id}
                            type="button"
                            onClick={() => {
                              context.openRequest(ref.id);
                              onOpenChange(false);
                            }}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs hover:border-[var(--accent)] card-interactive cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-tabular font-bold text-[var(--accent)]">
                                  {ref.displayId}
                                </span>
                                <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                                  {translateStatus(ref.status, lang)}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate font-medium text-[var(--text-primary)]">
                                {ref.title}
                              </p>
                            </div>
                            {ref.aiScore !== null && (
                              <span className="shrink-0 rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold badge-accent">
                                {ref.aiScore}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Suggested Follow-Up Chips */}
                    {!isUser &&
                      msg.suggestedPrompts &&
                      msg.suggestedPrompts.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.suggestedPrompts.slice(0, 3).map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => void sendMessage(prompt)}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] btn-tactile cursor-pointer"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                );
              })}

              {thinking && (
                <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                  <Sparkles className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                  <span>
                    {lang === 'fr' ? 'Réflexion en cours...' : 'Thinking...'}
                  </span>
                </div>
              )}

              <div ref={listEndRef} />
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
          >
            <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 focus-within:border-[var(--accent)]">
              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={t('chatPlaceholder')}
                className="max-h-28 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              <button
                type="submit"
                disabled={thinking || input.trim().length === 0}
                aria-label={
                  lang === 'fr' ? 'Envoyer le message' : 'Send message'
                }
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--pill-active-bg)] text-[var(--pill-active-text)] transition-opacity hover:opacity-90 btn-tactile disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
}
