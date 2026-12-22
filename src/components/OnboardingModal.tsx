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
import { translateRole } from '@/domain/i18n';
import type { UserRole } from '@/domain/types';
import { useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

const SLIDES_FR: Record<
  string,
  {
    badge: string;
    title: string;
    subtitle: string;
    description: string;
    highlights: string[];
    actionLabel: string;
    roleTips: Record<UserRole, string>;
  }
> = {
  welcome: {
    badge: 'Vue d’ensemble',
    title: 'Bienvenue sur le Portail des Demandes Vitara',
    subtitle: 'Un seul endroit pour soumettre, suivre et prioriser chaque demande Vitara',
    description:
      'Finis les tableurs dispersés et les relances manuelles. Voyez si votre demande est enregistrée, son statut actuel et la date prévue ou de prochaine revue.',
    highlights: [
      'Suivez toutes les demandes ouvertes, planifiées, terminées, refusées ou retirées',
      'Des délais honnêtes qui distinguent clairement les estimations des dates confirmées',
      'Trois thèmes verts Vitara (Clair, Forêt, Mousse) et support français Afrique de l’Ouest',
    ],
    actionLabel: 'Explorer les demandes',
    roleTips: {
      employee: 'Soumettez vos demandes en langage simple et suivez leur avancement sans relance.',
      unit_lead: 'Filtrez par unité pour confirmer ou signaler rapidement les demandes transverses.',
      admin: 'Maintenez des estimations honnêtes et reliez chaque demande aux Spécifications et à la Feuille de route.',
      super_admin: 'Gérez les rôles, invitations pré-connexion, paramètres IA et outils connectés.',
    },
  },
  submit: {
    badge: 'Soumission & IA',
    title: 'Soumission intelligente et notation IA automatique',
    subtitle: 'Décrivez votre besoin — l’IA structure, évalue et détecte les unités impactées',
    description:
      'Chaque demande soumise via le portail, Google Form ou l’Assistant IA est automatiquement évaluée selon la Vision d’entreprise, les priorités et la conformité.',
    highlights: [
      'Rédaction assistée par l’IA à partir d’une idée brute',
      'Score d’alignement automatique de 0 à 100 avec justification transparente',
      'Détection automatique des unités impactées et des points de conformité',
    ],
    actionLabel: 'Ouvrir le formulaire de demande',
    roleTips: {
      employee: 'Expliquez le problème terrain concret — l’IA propose le titre, l’équipe et les unités concernées.',
      unit_lead: 'Les demandes mentionnant votre unité déclenchent automatiquement une alerte de validation.',
      admin: 'Réévaluez toute demande en un clic après mise à jour de la Vision ou des priorités.',
      super_admin: 'Personnalisez le modèle IA et les règles de notation dans IA & Outils.',
    },
  },
  tracking: {
    badge: 'Délais honnêtes',
    title: 'Délais honnêtes, historique complet et suivi',
    subtitle: 'Chaque changement de statut ou de délai enregistre le qui, le quand et le pourquoi',
    description:
      'Une demande en réserve ne promet jamais une date inventée. Elle affiche soit une fenêtre provisoire, soit une date confirmée, soit un cycle de prochaine revue.',
    highlights: [
      'Badge « Mise à jour requise » dès qu’une estimation expire ou manque de revue',
      'Marque-page pour recevoir une notification à chaque évolution',
      'Retrait possible avec historique préservé si le besoin n’est plus d’actualité',
    ],
    actionLabel: 'Voir le suivi des demandes',
    roleTips: {
      employee: 'Cliquez sur le marque-page d’une carte pour être averti automatiquement.',
      unit_lead: 'Consultez l’historique d’activité avant de confirmer ou signaler un impact.',
      admin: 'Enregistrez toujours une brève explication à chaque mise à jour de statut ou de délai.',
      super_admin: 'Lancez la vérification hebdomadaire pour détecter les éléments à actualiser.',
    },
  },
  unit_leads: {
    badge: 'Validation inter-unités',
    title: 'Validations inter-unités et alertes',
    subtitle: 'Zéro surprise pour la Finance, la Logistique, les Opérations ou le Développement commercial',
    description:
      'Lorsque l’IA ou un administrateur identifie des équipes impactées, leurs chefs d’unité reçoivent une notification pour confirmer ou signaler un risque.',
    highlights: [
      'Boutons Confirmer / Signaler directement dans les détails de la demande',
      'Filtre rapide « Validation chef d’unité » pour ne rien manquer',
      'Notifications ciblées par rôle et par demande suivie',
    ],
    actionLabel: 'Ouvrir les notifications',
    roleTips: {
      employee: 'Vous voyez immédiatement quelles unités ont validé ou signalé votre demande.',
      unit_lead: 'Confirmez ou signalez les impacts en attente directement depuis vos notifications.',
      admin: 'Ajoutez ou retirez jusqu’à 6 unités concernées lors de la mise à jour d’une demande.',
      super_admin: 'Assignez les chefs d’unité dans Admin & Accès pour automatiser le routage.',
    },
  },
  product_hub: {
    badge: 'Stratégie & Specs',
    title: 'Vision, Spécifications produit et Feuille de route',
    subtitle: 'Reliez chaque demande aux priorités trimestrielles et aux livrables concrets',
    description:
      'Consultez la Vision Vitara, les Spécifications produit rédigées avec l’IA, la Feuille de route trimestrielle et le classement des candidats du prochain cycle.',
    highlights: [
      'Charte de Vision et priorités pondérées utilisées par le moteur de notation IA',
      'Création de Spécifications produit assistée par l’IA en un clic',
      'Import Excel/CSV de la Feuille de route et matrice de priorisation transparente',
    ],
    actionLabel: 'Ouvrir Espace Produit',
    roleTips: {
      employee: 'Consultez la Vision pour comprendre pourquoi certaines demandes obtiennent un score élevé.',
      unit_lead: 'Vérifiez comment les besoins de votre unité soutiennent les priorités trimestrielles.',
      admin: 'Rédigez des Spécifications produit avec l’IA et liez-les aux demandes ouvertes.',
      super_admin: 'Contrôlez quelles sections sont visibles pour chaque membre dans Admin & Accès.',
    },
  },
  ai_tools: {
    badge: 'Automatisations',
    title: 'Assistant IA, Formulaires, Excel et Outils connectés',
    subtitle: 'Automatisez la collecte, les rapports Excel et les alertes d’équipe',
    description:
      'Discutez avec l’Assistant Vitara en français ou en anglais, importez des fichiers Excel/CSV ou Google Docs, et synchronisez Google Chat, Google Sheets, Slack ou Teams.',
    highlights: [
      'Assistant IA intégré pour rechercher, résumer ou créer une demande par chat',
      'Export CSV compatible Excel français (UTF-8) et classeur Excel 4 feuilles',
      'Formulaire Google TREESYT connecté et suivi des incidents terrain mobiles',
    ],
    actionLabel: 'Ouvrir IA & Outils',
    roleTips: {
      employee: 'Cliquez sur Assistant IA en haut à droite pour décrire un besoin ou chercher une demande.',
      unit_lead: 'Exportez un classeur Excel ou demandez un résumé rapide à l’Assistant IA.',
      admin: 'Importez des listes Excel/CSV en masse et générez des synthèses exécutives IA.',
      super_admin: 'Configurez et testez vos outils connectés et la sécurité du formulaire Google.',
    },
  },
};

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
  lang,
}: {
  kind: OnboardingVisualKind;
  isLive: boolean;
  lang: 'en' | 'fr';
}) {
  const isFr = lang === 'fr';
  switch (kind) {
    case 'welcome':
      return (
        <div className="space-y-3 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-[#52e58f]/20 px-2.5 py-0.5 font-semibold text-[#52e58f]">
              {isLive
                ? isFr
                  ? 'Espace en direct'
                  : 'Live Workspace'
                : isFr
                  ? 'Mode Aperçu'
                  : 'Preview Mode'}
            </span>
            <div className="flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-white/80">
              <span className="h-2 w-2 rounded-full bg-[#52e58f]" />
              {isFr ? 'Clair · Forêt · Mousse' : 'Light · Forest · Moss'}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              {
                id: 'L1',
                title: isFr ? 'Inventaire QR' : 'Inventory QR',
                tint: 'bg-[#52e58f]/15',
              },
              {
                id: 'REQ-015',
                title: isFr ? 'Commissions PRE' : 'PRE Commission',
                tint: 'bg-emerald-300/15',
              },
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
            {isFr
              ? 'Synchronisé entre Demandes, Vision, Espace Produit et IA & Outils.'
              : 'Synced across Requests, Vision, Product Hub, and AI & Tools.'}
          </p>
        </div>
      );

    case 'submit_ai':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center gap-2 text-[#52e58f]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="font-semibold">
              {isFr ? 'Rédaction assistée IA' : 'AI Auto-Draft'}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px] text-white/85">
            {isFr
              ? '« L’entrepôt a besoin d’une synchronisation hors ligne des scans QR lors des achats... »'
              : '“Warehouse needs offline QR scan sync when mobile drops during peak buying...”'}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#52e58f]/35 bg-[#52e58f]/15 px-3 py-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-[#a4e8c0]">
                {isFr ? 'Score d’alignement IA' : 'Auto-Alignment Score'}
              </p>
              <p className="font-semibold text-white">
                {isFr
                  ? 'Fort · Logistique + Opérations'
                  : 'Strong · Logistics + Ops'}
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#52e58f] font-mono-tabular text-xs font-bold text-[#52e58f]">
              88
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5 text-[#52e58f]" />
            <span>
              {isFr
                ? 'Conformité conforme · 2 unités détectées'
                : 'Compliance clear · 2 impacted units auto-detected'}
            </span>
          </div>
        </div>
      );

    case 'tracking':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <CalendarClock className="h-4 w-4 text-[#52e58f]" />
              {isFr ? 'Signaux de délai honnêtes' : 'Honest Delivery Signals'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-[#52e58f]">
              <Bookmark className="h-3 w-3 fill-current" />
              {isFr ? 'Suivie' : 'Watching'}
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
              <span className="text-white/90">
                {isFr ? 'Estimation : Cycle S1 Jan' : 'Estimate: Sprint S1 Jan'}
              </span>
              <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                {isFr ? 'Provisoire' : 'Provisional'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
              <span className="text-white/90">
                {isFr ? 'Confirmée : 28 janv. 2027' : 'Committed: 28 Jan 2027'}
              </span>
              <span className="rounded-full bg-[#52e58f]/20 px-2 py-0.5 text-[10px] font-medium text-[#52e58f]">
                {isFr ? 'Confirmée' : 'Locked'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-400/15 px-2.5 py-1.5">
              <span className="text-amber-100">
                {isFr ? 'Estimation dépassée (13 nov.)' : 'Estimate passed 13 Nov'}
              </span>
              <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                {isFr ? 'Mise à jour requise' : 'Update needed'}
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
              {isFr ? 'Alerte d’impact d’unité' : 'Cross-Unit Impact Ping'}
            </span>
            <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] text-amber-200">
              {isFr ? 'En attente Finance' : 'Pending Finance'}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px] text-white/90">
            {isFr
              ? 'L’export PRE pour les commissions impacte le circuit de validation Finance.'
              : 'PRE Export for Commission & Reconciliation impacts Finance Ops sign-off flow.'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#52e58f]/40 bg-[#52e58f]/20 py-2 font-semibold text-[#52e58f]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isFr ? 'Confirmer' : 'Confirm Impact'}
            </div>
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-300/35 bg-rose-400/15 py-2 font-semibold text-rose-200">
              <Flag className="h-3.5 w-3.5" />
              {isFr ? 'Signaler' : 'Flag Concern'}
            </div>
          </div>
        </div>
      );

    case 'product_hub':
      return (
        <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/25 p-4 text-xs backdrop-blur-sm">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Compass className="h-4 w-4 text-[#52e58f]" />
            <span>
              {isFr
                ? 'Vision → Spécifications → Classement'
                : 'Vision → Product Specs → Sprint Rank'}
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-white/90">
                <Layers className="h-3.5 w-3.5 text-[#52e58f]" />
                {isFr
                  ? 'Rédiger une Spécification avec l’IA'
                  : 'Draft Product Spec with AI'}
              </span>
              <span className="font-mono-tabular text-[#52e58f]">
                {isFr ? '1 clic' : '1 click'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="text-white/90">
                {isFr ? 'Capacité du cycle' : 'Decision Matrix Capacity'}
              </span>
              <span className="font-mono-tabular text-white/80">
                {isFr ? '40 pts / cycle' : '40 pts / sprint'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <span className="text-white/90">
                {isFr ? 'Import feuille de route' : 'Roadmap Import'}
              </span>
              <span className="text-[#a4e8c0]">
                {isFr ? 'Notes · Excel · Google Doc' : 'Notes · Excel · Google Doc'}
              </span>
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
              {isFr ? 'Outils connectés' : 'Connected Stack'}
            </span>
            <span className="font-mono-tabular text-[10px] text-[#52e58f]">
              {isFr ? 'IA Vitara · Rapide' : 'Vitara AI · Fast'}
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
              {isFr ? 'Slack · Teams · Forms' : 'Slack · Teams · Forms'}
            </div>
          </div>
          <p className="text-[11px] text-[#a4e8c0]">
            {isFr
              ? 'Envoie automatiquement les rappels du lundi à 9h00 aux outils connectés.'
              : 'Sends automatic Monday 9:00 AM reminders to connected tools.'}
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
  const { lang } = useLanguage();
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
  const frSlide = lang === 'fr' ? SLIDES_FR[slide.id] : undefined;
  const slideBadge = frSlide?.badge ?? slide.badge;
  const slideTitle = frSlide?.title ?? slide.title;
  const slideSubtitle = frSlide?.subtitle ?? slide.subtitle;
  const slideDescription = frSlide?.description ?? slide.description;
  const slideHighlights = frSlide?.highlights ?? slide.highlights;
  const slideActionLabel = frSlide?.actionLabel ?? slide.actionLabel;
  const slideRoleTip = frSlide?.roleTips[role] ?? slide.roleTips[role];
  const roleLabel = translateRole(role, lang);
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
                {slideBadge}
              </span>
            </div>

            <div className="relative z-10 my-5">
              <TutorialVisualPreview
                kind={slide.visualKind}
                isLive={isLive}
                lang={lang}
              />
            </div>

            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--cta-muted)' }}>
                  {lang === 'fr' ? 'Progression du guide' : 'Tour progress'}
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
                    {lang === 'fr'
                      ? `Écran ${slide.stepNumber} sur ${TUTORIAL_SLIDES.length} · Guide ${roleLabel}`
                      : `Screen ${slide.stepNumber} of ${TUTORIAL_SLIDES.length} · ${roleLabel} Guide`}
                  </p>
                  <h2
                    id="onboarding-tutorial-title"
                    className="mt-1 font-serif-editorial text-2xl font-medium leading-tight text-[var(--text-primary)]"
                  >
                    {slideTitle}
                  </h2>
                  <p className="mt-0.5 text-sm font-medium text-[var(--text-secondary)]">
                    {slideSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={
                    lang === 'fr' ? 'Fermer le guide' : 'Close tutorial'
                  }
                  className="rounded-full p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {slideDescription}
              </p>

              <ul className="space-y-2">
                {slideHighlights.map((item) => (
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
                  {lang === 'fr'
                    ? `Conseil pour ${roleLabel}`
                    : `Tip for ${roleLabel}`}
                </p>
                <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                  {slideRoleTip}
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
                  <span>{slideActionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Disponible lorsque l’accès est accordé par un Admin'
                    : 'Available when granted access by an Admin'}
                </span>
              )}
              <span className="text-[11px] text-[var(--text-muted)]">
                {lang === 'fr'
                  ? 'Utilisez ← / → pour naviguer'
                  : 'Use ← / → keys to browse'}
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
              {lang === 'fr' ? 'Passer le guide' : 'Skip tour'}
            </button>
            {checklistDismissed && (
              <button
                type="button"
                onClick={onRestoreChecklist}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                {lang === 'fr'
                  ? 'Afficher la liste de démarrage'
                  : 'Show Getting Started checklist'}
              </button>
            )}
          </div>

          <div
            className="flex items-center gap-1.5"
            role="tablist"
            aria-label={
              lang === 'fr'
                ? 'Sélecteur d’écran du guide'
                : 'Tutorial screen selector'
            }
          >
            {TUTORIAL_SLIDES.map((s, idx) => {
              const active = idx === slideIndex;
              const dotTitle =
                lang === 'fr' ? SLIDES_FR[s.id]?.title ?? s.title : s.title;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={
                    lang === 'fr'
                      ? `Écran ${idx + 1} : ${dotTitle}`
                      : `Screen ${idx + 1}: ${dotTitle}`
                  }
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
              {lang === 'fr' ? 'Précédent' : 'Back'}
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
                {lang === 'fr'
                  ? 'Terminer et utiliser le portail'
                  : 'Finish & start using portal'}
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
                {lang === 'fr' ? 'Suivant' : 'Next'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}
