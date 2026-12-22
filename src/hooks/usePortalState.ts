'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { useLanguage } from '@/components/LanguageProvider';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { DEFAULT_VITARA_GOOGLE_FORM_URL } from '@/domain/googleForm';
import { parseRoadmapText } from '@/domain/roadmapParser';
import {
  SEED_AI_SETTINGS,
  SEED_AUTOMATION_LOGS,
  SEED_CONNECTORS,
  SEED_FRAMEWORK,
  SEED_HISTORY,
  SEED_INTAKE_LOGS,
  SEED_NOTIFICATIONS,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_ROLE_INVITES,
  SEED_USERS,
  SEED_VISION,
  BOOTSTRAP_SUPER_ADMIN_EMAILS,
  PRIMARY_SUPER_ADMIN_EMAIL,
  SANDBOX_ADMIN_NAME,
  SANDBOX_ADMIN_UID,
  SANDBOX_EMPLOYEE_NAME,
  SANDBOX_EMPLOYEE_UID,
  SANDBOX_SUPER_ADMIN_NAME,
  SANDBOX_SUPER_ADMIN_UID,
  SANDBOX_UNIT_LEAD_NAME,
  SANDBOX_UNIT_LEAD_UID,
  STAGING_DUMMY_ACCOUNTS,
  STAGING_DUMMY_PASSWORD,
  type StagingDummyAccount,
} from '@/domain/seedData';
import {
  DEFAULT_NEXT_REVIEW_LABEL,
  nextWeeklyTriageDate,
  reviewDateForUpdate,
} from '@/domain/reviewDate';
import { computeNeedsUpdate, isOpenStatus } from '@/domain/staleness';
import { buildSandboxIssuesReport } from '@/domain/seedIssuesData';
import {
  formatValidationError,
  respondUnitImpactSchema,
} from '@/domain/validation';
import {
  hasPortalPermission,
  PORTAL_PERMISSIONS,
  type AiSettings,
  type AutomationLogEntry,
  type ConnectorPublicConfig,
  type DecisionFramework,
  type HistoryEntry,
  type IntakeLogEntry,
  type IntakeSettings,
  type IssuesAnalysisReport,
  type IssuesEnvironment,
  type PortalNotification,
  type PortalPermission,
  type PrdDocument,
  type RequestAttachmentImage,
  RequestRecord,
  RoadmapItem,
  type RoleInvite,
  TeamName,
  UnitImpactStatus,
  UserProfile,
  UserRole,
  VisionConfig,
} from '@/domain/types';
import {
  api,
  extractErrorMessage,
  subscribeToAiSettings,
  subscribeToAutomationLogs,
  subscribeToConnectors,
  subscribeToFramework,
  subscribeToIntakeLogs,
  subscribeToNotifications,
  subscribeToPrds,
  subscribeToRequests,
  subscribeToRoadmap,
  subscribeToUserProfiles,
  subscribeToVision,
} from '@/lib/api';
import {
  firebaseAuth,
  hasFirebaseConfig,
  IS_STAGING,
  PORTAL_ENV,
} from '@/lib/firebase';
import { loadPreviewState, savePreviewState } from '@/lib/previewStorage';

export type PortalTab =
  | 'requests'
  | 'vision'
  | 'product'
  | 'issues'
  | 'intake'
  | 'notifications'
  | 'admin';

export interface ActivePersona {
  uid: string;
  displayName: string;
  email: string | null;
  role: UserRole;
  unit: TeamName | null;
  permissions: PortalPermission[];
  isLive: boolean;
}

const MAX_IMPACTED_UNITS = 6;
const STAGING_DUMMY_SESSION_KEY = 'vrp_staging_dummy_account_v1';

const PREVIEW_DEFAULTS = {
  requests: SEED_REQUESTS,
  history: SEED_HISTORY,
  attachments: {} as Record<string, RequestAttachmentImage>,
  vision: SEED_VISION,
  prds: SEED_PRDS,
  roadmap: SEED_ROADMAP,
  framework: SEED_FRAMEWORK,
  notifications: SEED_NOTIFICATIONS,
  intakeLogs: SEED_INTAKE_LOGS,
  users: SEED_USERS,
  roleInvites: SEED_ROLE_INVITES,
  intakeSettings: {
    googleFormUrl: DEFAULT_VITARA_GOOGLE_FORM_URL,
    hasSecret: true,
    updatedAt: '2026-12-20T09:00:00Z',
  } as IntakeSettings,
  aiSettings: SEED_AI_SETTINGS,
  connectors: SEED_CONNECTORS,
  automationLogs: SEED_AUTOMATION_LOGS,
  nextSeq: 108,
};

function parseClaimPermissions(raw: unknown): PortalPermission[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is PortalPermission =>
      typeof p === 'string' &&
      (PORTAL_PERMISSIONS as readonly string[]).includes(p)
  );
}

function getSandboxPersona(
  role: UserRole,
  sandboxUsers: UserProfile[],
  dummyAccount: StagingDummyAccount | null
): ActivePersona {
  if (dummyAccount) {
    const matchedUser = sandboxUsers.find((u) => u.uid === dummyAccount.uid);
    const effectiveRole = matchedUser?.role ?? dummyAccount.role;
    const effectiveUnit =
      matchedUser !== undefined ? matchedUser.unit : dummyAccount.unit;
    const effectivePerms =
      effectiveRole === 'admin' || effectiveRole === 'super_admin'
        ? [...PORTAL_PERMISSIONS]
        : matchedUser?.permissions ?? dummyAccount.permissions;
    return {
      uid: dummyAccount.uid,
      displayName: matchedUser?.displayName ?? dummyAccount.displayName,
      email: dummyAccount.email,
      role: effectiveRole,
      unit: effectiveUnit,
      permissions: effectivePerms,
      isLive: false,
    };
  }

  const findEmail = (uid: string) =>
    sandboxUsers.find((u) => u.uid === uid)?.email ?? null;
  const findPerms = (uid: string, fallback: PortalPermission[]) =>
    sandboxUsers.find((u) => u.uid === uid)?.permissions ?? fallback;

  switch (role) {
    case 'super_admin':
      return {
        uid: SANDBOX_SUPER_ADMIN_UID,
        displayName: SANDBOX_SUPER_ADMIN_NAME,
        email: PRIMARY_SUPER_ADMIN_EMAIL,
        role: 'super_admin',
        unit: null,
        permissions: [...PORTAL_PERMISSIONS],
        isLive: false,
      };
    case 'admin':
      return {
        uid: SANDBOX_ADMIN_UID,
        displayName: SANDBOX_ADMIN_NAME,
        email: findEmail(SANDBOX_ADMIN_UID),
        role: 'admin',
        unit: 'Product Committee',
        permissions: [...PORTAL_PERMISSIONS],
        isLive: false,
      };
    case 'unit_lead':
      return {
        uid: SANDBOX_UNIT_LEAD_UID,
        displayName: SANDBOX_UNIT_LEAD_NAME,
        email: findEmail(SANDBOX_UNIT_LEAD_UID),
        role: 'unit_lead',
        unit: 'Finance',
        permissions: findPerms(SANDBOX_UNIT_LEAD_UID, [
          'view_vision',
          'export_data',
        ]),
        isLive: false,
      };
    default:
      return {
        uid: SANDBOX_EMPLOYEE_UID,
        displayName: SANDBOX_EMPLOYEE_NAME,
        email: findEmail(SANDBOX_EMPLOYEE_UID),
        role: 'employee',
        unit: 'Ops',
        permissions: findPerms(SANDBOX_EMPLOYEE_UID, []),
        isLive: false,
      };
  }
}

export function localizeToastMessage(message: string, lang: 'en' | 'fr'): string {
  if (lang !== 'fr') return message;
  const exact: Record<string, string> = {
    'Request updated and watchers notified.': 'Demande mise à jour et observateurs notifiés.',
    'Request updated (Preview).': 'Demande mise à jour (Aperçu).',
    'Request updated (Preview) & watchers notified.': 'Demande mise à jour (Aperçu) et observateurs notifiés.',
    'Request declined with recorded reason.': 'Demande refusée avec motif enregistré.',
    'Request declined and logged in audit history.': 'Demande refusée et enregistrée dans l’historique.',
    'Request declined (Preview).': 'Demande refusée (Aperçu).',
    'Request withdrawn; history retained.': 'Demande retirée ; historique conservé.',
    'Request withdrawn by requester.': 'Demande retirée par le demandeur.',
    'Request withdrawn (Preview).': 'Demande retirée (Aperçu).',
    'Watching request — you will be notified of status updates.': 'Vous suivez désormais cette demande — vous serez averti des évolutions.',
    'Stopped watching request.': 'Vous ne suivez plus cette demande.',
    'Watching request — notifications enabled (Preview).': 'Vous suivez cette demande — alertes activées (Aperçu).',
    'Stopped watching request (Preview).': 'Vous ne suivez plus cette demande (Aperçu).',
    'Company vision & priorities updated.': 'Vision et priorités de l’entreprise mises à jour.',
    'Company vision & priorities updated (Preview).': 'Vision et priorités mises à jour (Aperçu).',
    'Decision-making framework saved.': 'Grille de décision enregistrée.',
    'Decision-making framework saved (Preview).': 'Grille de décision enregistrée (Aperçu).',
    'Signed out of Staging Test Account.': 'Déconnecté du compte de test Staging.',
    'Signed out — switched to Staging Preview.': 'Déconnecté — passage en mode Aperçu Staging.',
    'Signed out successfully.': 'Déconnexion réussie.',
    'Signed out.': 'Déconnecté.',
    'Request link copied to clipboard.': 'Lien de la demande copié.',
    'Could not copy link.': 'Impossible de copier le lien.',
    'Restricted requests cannot be linked to shared Product Specs.':
      'Les demandes restreintes ne peuvent pas être liées à une spécification produit partagée.',
    'AI assistant settings updated.': 'Paramètres de l’assistant IA mis à jour.',
    'AI assistant settings updated (Preview).': 'Paramètres de l’assistant IA mis à jour (Aperçu).',
    'Security key updated — copy it now!': 'Clé de sécurité mise à jour — copiez-la maintenant !',
    'Google Form intake settings updated.': 'Paramètres du formulaire Google mis à jour.',
    'Intake settings updated (Preview).': 'Paramètres de réception mis à jour (Aperçu).',
    'All starter Vitara records are already present.': 'Toutes les données initiales Vitara sont déjà présentes.',
    'Preview data restored to Vitara defaults.': 'Données d’aperçu restaurées aux valeurs Vitara par défaut.',
    'Pending role invite removed.': 'Invitation de rôle en attente supprimée.',
    'Pending role invite removed (Preview).': 'Invitation de rôle en attente supprimée (Aperçu).',
    'Tool connection removed.': 'Connexion d’outil supprimée.',
    'Tool connection removed (Preview).': 'Connexion d’outil supprimée (Aperçu).',
  };
  if (exact[message]) return exact[message];
  if (message.startsWith('Signed in as ')) {
    return message
      .replace('Signed in as ', 'Connecté en tant que ')
      .replace(' — Staging Test Account', ' — Compte test Staging');
  }
  if (message.startsWith('AI re-scored: ')) {
    return message.replace('AI re-scored: ', 'Score IA recalculé : ');
  }
  if (message.startsWith('Updated role & permissions for ')) {
    return message
      .replace('Updated role & permissions for ', 'Rôle et accès mis à jour pour ')
      .replace(' (Preview).', ' (Aperçu).');
  }
  if (message.startsWith('Pre-assigned ')) {
    return message
      .replace('Pre-assigned ', 'Invitation pré-attribuée : ')
      .replace(' — applies automatically on first sign-in.', ' — appliquée automatiquement à la première connexion.')
      .replace(' invite for ', ' pour ')
      .replace(' (Preview).', ' (Aperçu).');
  }
  if (message.startsWith('Imported ')) {
    return message
      .replace('Imported & AI-scored ', 'Importées et évaluées par l’IA : ')
      .replace('Imported Google Doc into ', 'Google Doc importé dans ')
      .replace('Imported ', 'Importé : ')
      .replace(' roadmap items from ', ' éléments de feuille de route depuis ')
      .replace(' roadmap items (Preview).', ' éléments de feuille de route (Aperçu).')
      .replace(' request(s) from ', ' demande(s) depuis ')
      .replace(' request(s) (Preview).', ' demande(s) (Aperçu).')
      .replace(' from Google Docs.', ' depuis Google Docs.')
      .replace(' (Preview).', ' (Aperçu).');
  }
  if (message.includes('submitted (Preview)')) {
    return message.replace(
      'submitted (Preview) · AI Alignment',
      'soumise (Aperçu) · Alignement IA'
    );
  }
  if (message.includes('submitted · AI Alignment')) {
    return message.replace(
      'submitted · AI Alignment',
      'soumise · Alignement IA'
    );
  }
  if (message.endsWith(' saved to Product Specs.')) {
    return message.replace(
      ' saved to Product Specs.',
      ' enregistrée dans les Spécifications produit.'
    );
  }
  if (message.endsWith(' saved (Preview).') && !message.startsWith('Tool ')) {
    return message.replace(' saved (Preview).', ' enregistrée (Aperçu).');
  }
  if (message.startsWith('Tool "')) {
    return message
      .replace('Tool "', 'Outil « ')
      .replace('" saved (Preview).', ' » enregistré (Aperçu).')
      .replace('" saved.', ' » enregistré.');
  }
  if (message.endsWith(' unit check recorded.')) {
    return message.replace(
      ' unit check recorded.',
      ' : validation d’unité enregistrée.'
    );
  }
  if (/\bunit (confirmed|flagged) \(Preview\)\.$/.test(message)) {
    return message
      .replace(' unit confirmed (Preview).', ' : impact confirmé (Aperçu).')
      .replace(' unit flagged (Preview).', ' : point signalé (Aperçu).');
  }
  if (message.startsWith('Restored ') && message.includes('starter Vitara requests')) {
    return message
      .replace('Restored ', 'Restauré : ')
      .replace(' starter Vitara requests.', ' demandes Vitara de démarrage.');
  }
  if (message.startsWith('Added ') && message.includes('starter Vitara requests')) {
    return message
      .replace('Added ', 'Ajouté : ')
      .replace(' starter Vitara requests.', ' demandes Vitara de démarrage.');
  }
  if (message.startsWith('Weekly check complete: ')) {
    return message
      .replace('Weekly check complete: ', 'Vérification hebdomadaire terminée : ')
      .replace(' item(s) need an update.', ' élément(s) à actualiser.');
  }
  if (message.startsWith('Simulated test delivery to ')) {
    return message.replace('Simulated test delivery to ', 'Envoi test simulé vers ');
  }
  return message;
}

function isSandboxWatcherAuthorizedForRestricted(
  uid: string,
  requesterUid: string,
  impactedUnitNames: readonly TeamName[],
  users: readonly UserProfile[]
): boolean {
  if (!uid) return false;
  if (uid === requesterUid) return true;
  if (uid === SANDBOX_ADMIN_UID || uid === SANDBOX_SUPER_ADMIN_UID) return true;
  const user = users.find((u) => u.uid === uid);
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'super_admin') return true;
  if (
    user.role === 'unit_lead' &&
    user.unit &&
    impactedUnitNames.includes(user.unit)
  ) {
    return true;
  }
  return false;
}

export function usePortalState() {
  const { lang } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [authReady, setAuthReady] = useState(!hasFirebaseConfig);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [liveAuthorized, setLiveAuthorized] = useState(false);
  const [liveRole, setLiveRole] = useState<UserRole>('employee');
  const [liveUnit, setLiveUnit] = useState<TeamName | null>(null);
  const [livePermissions, setLivePermissions] = useState<PortalPermission[]>(
    []
  );
  const preserveRejectionBannerRef = useRef(false);

  const [sandboxRole, setSandboxRole] = useState<UserRole>('employee');
  const [stagingDummyAccount, setStagingDummyAccount] =
    useState<StagingDummyAccount | null>(null);
  const [stagingDummyHydrated, setStagingDummyHydrated] = useState(
    process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging'
  );
  const [sandboxRequests, setSandboxRequests] =
    useState<RequestRecord[]>(SEED_REQUESTS);
  const [sandboxHistory, setSandboxHistory] =
    useState<Record<string, HistoryEntry[]>>(SEED_HISTORY);
  const [sandboxAttachments, setSandboxAttachments] = useState<
    Record<string, RequestAttachmentImage>
  >(PREVIEW_DEFAULTS.attachments);
  const [sandboxVision, setSandboxVision] = useState<VisionConfig>(SEED_VISION);
  const [sandboxPrds, setSandboxPrds] = useState<PrdDocument[]>(SEED_PRDS);
  const [sandboxRoadmap, setSandboxRoadmap] =
    useState<RoadmapItem[]>(SEED_ROADMAP);
  const [sandboxFramework, setSandboxFramework] =
    useState<DecisionFramework>(SEED_FRAMEWORK);
  const [sandboxNotifications, setSandboxNotifications] =
    useState<PortalNotification[]>(SEED_NOTIFICATIONS);
  const [sandboxIntakeLogs, setSandboxIntakeLogs] =
    useState<IntakeLogEntry[]>(SEED_INTAKE_LOGS);
  const [sandboxUsers, setSandboxUsers] = useState<UserProfile[]>(SEED_USERS);
  const [sandboxRoleInvites, setSandboxRoleInvites] =
    useState<RoleInvite[]>(SEED_ROLE_INVITES);
  const [sandboxIntakeSettings, setSandboxIntakeSettings] =
    useState<IntakeSettings>(PREVIEW_DEFAULTS.intakeSettings);
  const [sandboxAiSettings, setSandboxAiSettings] =
    useState<AiSettings>(SEED_AI_SETTINGS);
  const [sandboxConnectors, setSandboxConnectors] =
    useState<ConnectorPublicConfig[]>(SEED_CONNECTORS);
  const [sandboxAutomationLogs, setSandboxAutomationLogs] = useState<
    AutomationLogEntry[]
  >(SEED_AUTOMATION_LOGS);
  const [sandboxNextSeq, setSandboxNextSeq] = useState(PREVIEW_DEFAULTS.nextSeq);

  const [liveRequests, setLiveRequests] = useState<RequestRecord[]>([]);
  const [liveRequestsLoaded, setLiveRequestsLoaded] = useState(false);
  const [liveVision, setLiveVision] = useState<VisionConfig | null>(null);
  const [livePrds, setLivePrds] = useState<PrdDocument[]>([]);
  const [liveRoadmap, setLiveRoadmap] = useState<RoadmapItem[]>([]);
  const [liveFramework, setLiveFramework] = useState<DecisionFramework | null>(
    null
  );
  const [liveNotifications, setLiveNotifications] = useState<
    PortalNotification[]
  >([]);
  const [liveIntakeLogs, setLiveIntakeLogs] = useState<IntakeLogEntry[]>([]);
  const [liveUsers, setLiveUsers] = useState<UserProfile[]>([]);
  const [liveRoleInvites, setLiveRoleInvites] = useState<RoleInvite[]>([]);
  const [liveUserEmails, setLiveUserEmails] = useState<Record<string, string>>(
    {}
  );
  const [liveSuperAdmins, setLiveSuperAdmins] = useState<{
    primary: string | null;
    emails: string[];
  }>({ primary: null, emails: [] });
  const [liveIntakeSettings, setLiveIntakeSettings] =
    useState<IntakeSettings | null>(null);
  const [liveAiSettings, setLiveAiSettings] = useState<AiSettings | null>(null);
  const [liveConnectors, setLiveConnectors] = useState<ConnectorPublicConfig[]>(
    []
  );
  const [liveAutomationLogs, setLiveAutomationLogs] = useState<
    AutomationLogEntry[]
  >([]);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({
        message: localizeToastMessage(message, langRef.current),
        tone,
      });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, 4800);
    },
    []
  );

  const reportError = useCallback(
    (err: unknown) => {
      const msg = typeof err === 'string' ? err : extractErrorMessage(err);
      setErrorBanner(msg);
      showToast(msg, 'error');
    },
    [showToast]
  );

  const clearError = useCallback(() => setErrorBanner(null), []);

  // Hydrate Staging-only preview edits and dummy login session from localStorage (tree-shaken out of Production builds)
  useEffect(() => {
    if (
      process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging' ||
      typeof window === 'undefined'
    ) {
      setStagingDummyHydrated(true);
      return;
    }
    const saved = loadPreviewState(PREVIEW_DEFAULTS);
    if (saved) {
      setSandboxRequests(saved.requests);
      setSandboxHistory(saved.history);
      setSandboxAttachments(saved.attachments);
      setSandboxVision(saved.vision);
      setSandboxPrds(saved.prds);
      setSandboxRoadmap(saved.roadmap);
      setSandboxFramework(saved.framework);
      setSandboxNotifications(saved.notifications);
      setSandboxIntakeLogs(saved.intakeLogs);
      setSandboxUsers(saved.users);
      setSandboxRoleInvites(saved.roleInvites);
      setSandboxIntakeSettings(saved.intakeSettings);
      setSandboxAiSettings(saved.aiSettings);
      setSandboxConnectors(saved.connectors);
      setSandboxAutomationLogs(saved.automationLogs);
      setSandboxNextSeq(saved.nextSeq);
    }
    try {
      const raw = window.localStorage.getItem(STAGING_DUMMY_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StagingDummyAccount;
        const preset = STAGING_DUMMY_ACCOUNTS.find((a) => a.id === parsed.id);
        if (preset) {
          setStagingDummyAccount(preset);
          setSandboxRole(preset.role);
        } else if (parsed.email && parsed.uid && parsed.role) {
          setStagingDummyAccount(parsed);
          setSandboxRole(parsed.role);
        }
      }
    } catch {
      // Ignore malformed storage
    } finally {
      setStagingDummyHydrated(true);
    }
  }, []);

  // Save preview edits so a refresh or a shared request link still finds them
  useEffect(() => {
    if (
      process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging' ||
      !stagingDummyHydrated
    ) {
      return;
    }
    savePreviewState(
      {
        requests: sandboxRequests,
        history: sandboxHistory,
        attachments: sandboxAttachments,
        vision: sandboxVision,
        prds: sandboxPrds,
        roadmap: sandboxRoadmap,
        framework: sandboxFramework,
        notifications: sandboxNotifications,
        intakeLogs: sandboxIntakeLogs,
        users: sandboxUsers,
        roleInvites: sandboxRoleInvites,
        intakeSettings: sandboxIntakeSettings,
        aiSettings: sandboxAiSettings,
        connectors: sandboxConnectors,
        automationLogs: sandboxAutomationLogs,
        nextSeq: sandboxNextSeq,
      },
      PREVIEW_DEFAULTS
    );
  }, [
    stagingDummyHydrated,
    sandboxRequests,
    sandboxHistory,
    sandboxAttachments,
    sandboxVision,
    sandboxPrds,
    sandboxRoadmap,
    sandboxFramework,
    sandboxNotifications,
    sandboxIntakeLogs,
    sandboxUsers,
    sandboxRoleInvites,
    sandboxIntakeSettings,
    sandboxAiSettings,
    sandboxConnectors,
    sandboxAutomationLogs,
    sandboxNextSeq,
  ]);

  const signInStagingDummy = useCallback(
    (accountId: string) => {
      if (process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging') return;
      const preset = STAGING_DUMMY_ACCOUNTS.find((a) => a.id === accountId);
      if (!preset) return;
      setStagingDummyAccount(preset);
      setSandboxRole(preset.role);
      try {
        window.localStorage.setItem(
          STAGING_DUMMY_SESSION_KEY,
          JSON.stringify(preset)
        );
      } catch {
        // Ignore storage errors
      }
      showToast(
        `Signed in as ${preset.displayName} (${preset.email}) — Staging Test Account`
      );
    },
    [showToast]
  );

  const signInStagingDummyByEmail = useCallback(
    (rawEmail: string, password: string): { ok: boolean; error?: string } => {
      if (process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging') {
        return {
          ok: false,
          error:
            langRef.current === 'fr'
              ? 'La connexion test est réservée à Staging.'
              : 'Dummy login is only available on Staging.',
        };
      }
      const cleanEmail = rawEmail.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return {
          ok: false,
          error:
            langRef.current === 'fr'
              ? 'Veuillez saisir une adresse e-mail de test valide.'
              : 'Enter a valid test email address.',
        };
      }
      if (password.trim() !== STAGING_DUMMY_PASSWORD) {
        return {
          ok: false,
          error:
            langRef.current === 'fr'
              ? `Utilisez le mot de passe test Staging « ${STAGING_DUMMY_PASSWORD} » ou choisissez un compte test en 1 clic.`
              : `Use staging test password "${STAGING_DUMMY_PASSWORD}" or pick a one-click test account.`,
        };
      }
      const matchedPreset = STAGING_DUMMY_ACCOUNTS.find(
        (a) => a.email.toLowerCase() === cleanEmail
      );
      if (matchedPreset) {
        signInStagingDummy(matchedPreset.id);
        return { ok: true };
      }
      // Check if email matches a pending invite or existing sandbox user
      const matchedInvite = sandboxRoleInvites.find(
        (inv) => inv.email.toLowerCase() === cleanEmail
      );
      const matchedUser = sandboxUsers.find(
        (u) => u.email?.toLowerCase() === cleanEmail
      );
      const customUid =
        matchedUser?.uid ?? `dummy-${cleanEmail.replace(/[^a-z0-9]/g, '-')}`;
      const customAccount: StagingDummyAccount = {
        id: `dummy-custom-${cleanEmail}`,
        uid: customUid,
        displayName:
          matchedUser?.displayName ??
          matchedInvite?.displayName ??
          cleanEmail.split('@')[0],
        email: cleanEmail,
        role: matchedUser?.role ?? matchedInvite?.role ?? 'employee',
        unit: matchedUser?.unit ?? matchedInvite?.unit ?? 'Ops',
        permissions:
          matchedUser?.permissions ?? matchedInvite?.permissions ?? [],
        taglineEn: 'Custom Staging Test Account',
        taglineFr: 'Compte de test Staging personnalisé',
      };
      // Consume matching pending invite on first sign-in (mirroring live vrpSyncUserProfile)
      if (matchedInvite) {
        const nowIso = new Date().toISOString();
        setSandboxRoleInvites((prev) =>
          prev.filter((inv) => inv.email.toLowerCase() !== cleanEmail)
        );
        if (!matchedUser) {
          setSandboxUsers((prev) => [
            {
              uid: customUid,
              displayName: customAccount.displayName,
              email: cleanEmail,
              role: customAccount.role,
              unit: customAccount.role === 'unit_lead' ? customAccount.unit : null,
              permissions: customAccount.permissions,
              updatedAt: nowIso,
            },
            ...prev,
          ]);
        }
      }
      setStagingDummyAccount(customAccount);
      setSandboxRole(customAccount.role);
      try {
        window.localStorage.setItem(
          STAGING_DUMMY_SESSION_KEY,
          JSON.stringify(customAccount)
        );
      } catch {
        // Ignore storage errors
      }
      showToast(`Signed in as ${customAccount.displayName} (${customAccount.email})`);
      return { ok: true };
    },
    [sandboxRoleInvites, sandboxUsers, showToast, signInStagingDummy]
  );

  const signOutStagingDummy = useCallback(() => {
    if (process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging') return;
    setStagingDummyAccount(null);
    try {
      window.localStorage.removeItem(STAGING_DUMMY_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    showToast('Signed out of Staging Test Account.');
  }, [showToast]);

  const handleSetSandboxRole = useCallback((nextRole: UserRole) => {
    setSandboxRole(nextRole);
    if (process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging') {
      const matched = STAGING_DUMMY_ACCOUNTS.find(
        (a) => a.role === nextRole && a.id !== 'dummy-custom-tester'
      );
      if (matched) {
        setStagingDummyAccount(matched);
        try {
          window.localStorage.setItem(
            STAGING_DUMMY_SESSION_KEY,
            JSON.stringify(matched)
          );
        } catch {
          // Ignore
        }
      }
    }
  }, []);

  // Auth listener — resets ALL live state on sign-out and gates live mode on verified org access
  useEffect(() => {
    if (!firebaseAuth) {
      setAuthReady(true);
      return;
    }

    const resetLiveState = (clearBanner: boolean) => {
      setLiveAuthorized(false);
      setLiveRole('employee');
      setLiveUnit(null);
      setLivePermissions([]);
      setLiveRequests([]);
      setLiveRequestsLoaded(false);
      setLiveNotifications([]);
      setLiveUsers([]);
      setLiveRoleInvites([]);
      setLiveUserEmails({});
      setLiveIntakeLogs([]);
      setLiveVision(null);
      setLivePrds([]);
      setLiveRoadmap([]);
      setLiveFramework(null);
      setLiveIntakeSettings(null);
      setLiveAiSettings(null);
      setLiveConnectors([]);
      setLiveAutomationLogs([]);
      if (clearBanner) {
        setErrorBanner(null);
      }
    };

    const unsub = onAuthStateChanged(firebaseAuth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        const keepBanner = preserveRejectionBannerRef.current;
        preserveRejectionBannerRef.current = false;
        resetLiveState(!keepBanner);
        setAuthReady(true);
        return;
      }

      // Do not call vrpSyncUserProfile or open Firestore listeners while email is unverified
      // (avoids displayName signup race and PERMISSION_DENIED error storm)
      if (!user.emailVerified) {
        setFirebaseUser(null);
        resetLiveState(false);
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      try {
        const tokenResult = await user.getIdTokenResult();
        const role = (tokenResult.claims.rtRole as UserRole) || 'employee';
        const unit = (tokenResult.claims.rtUnit as TeamName | null) || null;
        const perms = parseClaimPermissions(tokenResult.claims.rtPerms);
        setLiveRole(role);
        setLiveUnit(unit);
        setLivePermissions(
          role === 'admin' || role === 'super_admin'
            ? [...PORTAL_PERMISSIONS]
            : perms
        );

        const syncRes = await api.syncUserProfile();
        if (syncRes.claimUpdated) {
          const refreshed = await user.getIdTokenResult(true);
          const refreshedRole =
            (refreshed.claims.rtRole as UserRole) || syncRes.role;
          setLiveRole(refreshedRole);
          setLiveUnit((refreshed.claims.rtUnit as TeamName | null) ?? null);
          setLivePermissions(
            refreshedRole === 'admin' || refreshedRole === 'super_admin'
              ? [...PORTAL_PERMISSIONS]
              : syncRes.permissions
          );
        } else {
          setLiveRole(syncRes.role);
          setLiveUnit(syncRes.unit);
          setLivePermissions(syncRes.permissions);
        }
        setLiveAuthorized(true);
        setErrorBanner(null);
      } catch (err) {
        const msg = extractErrorMessage(err);
        resetLiveState(false);
        setFirebaseUser(null);
        setErrorBanner(msg);
        // If rejected due to org-domain/RBAC denial, sign out cleanly so user is not stuck in broken live mode
        const errCode =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        if (
          firebaseAuth &&
          (errCode.includes('permission-denied') ||
            msg.toLowerCase().includes('restricted'))
        ) {
          preserveRejectionBannerRef.current = true;
          void signOut(firebaseAuth);
        }
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const isLive = Boolean(firebaseUser && liveAuthorized);

  const persona: ActivePersona = useMemo(() => {
    if (firebaseUser && liveAuthorized) {
      return {
        uid: firebaseUser.uid,
        displayName:
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Vitara User',
        email: firebaseUser.email,
        role: liveRole,
        unit: liveUnit,
        permissions:
          liveRole === 'admin' || liveRole === 'super_admin'
            ? [...PORTAL_PERMISSIONS]
            : livePermissions,
        isLive: true,
      };
    }
    return getSandboxPersona(sandboxRole, sandboxUsers, stagingDummyAccount);
  }, [
    firebaseUser,
    liveAuthorized,
    liveRole,
    liveUnit,
    livePermissions,
    sandboxRole,
    sandboxUsers,
    stagingDummyAccount,
  ]);

  const canViewVision = hasPortalPermission(
    persona.role,
    persona.permissions,
    'view_vision'
  );
  const canViewProductHub = hasPortalPermission(
    persona.role,
    persona.permissions,
    'view_product_hub'
  );
  const canViewFieldIssues = hasPortalPermission(
    persona.role,
    persona.permissions,
    'view_field_issues'
  );
  const canViewAiTools = hasPortalPermission(
    persona.role,
    persona.permissions,
    'view_ai_tools'
  );
  const canPromoteFieldIssues = hasPortalPermission(
    persona.role,
    persona.permissions,
    'promote_field_issues'
  );
  const canExportData = hasPortalPermission(
    persona.role,
    persona.permissions,
    'export_data'
  );

  // Firestore real-time subscriptions (only when verified & authorized in live mode + permitted per module)
  useEffect(() => {
    if (!firebaseUser || !liveAuthorized) return;
    setLiveRequestsLoaded(false);
    const isSuperNow = liveRole === 'super_admin';
    const allowVision = hasPortalPermission(
      liveRole,
      livePermissions,
      'view_vision'
    );
    const allowProductHub = hasPortalPermission(
      liveRole,
      livePermissions,
      'view_product_hub'
    );
    const allowAiTools = hasPortalPermission(
      liveRole,
      livePermissions,
      'view_ai_tools'
    );
    const onSubErr = (msg: string) => setErrorBanner(msg);

    const unsubs = [
      subscribeToRequests(
        firebaseUser.uid,
        liveRole,
        liveUnit,
        (items, allBucketsLoaded) => {
          setLiveRequests(items);
          if (allBucketsLoaded !== false) {
            setLiveRequestsLoaded(true);
          }
        },
        onSubErr
      ),
      subscribeToVision(
        allowVision,
        allowAiTools,
        setLiveVision,
        setLiveIntakeSettings,
        onSubErr
      ),
      subscribeToPrds(allowProductHub, setLivePrds, onSubErr),
      subscribeToRoadmap(allowProductHub, setLiveRoadmap, onSubErr),
      subscribeToFramework(allowProductHub, setLiveFramework, onSubErr),
      subscribeToNotifications(
        firebaseUser.uid,
        setLiveNotifications,
        onSubErr
      ),
      subscribeToIntakeLogs(allowAiTools, setLiveIntakeLogs, onSubErr),
      subscribeToUserProfiles(isSuperNow, setLiveUsers, onSubErr),
      subscribeToAiSettings(setLiveAiSettings, onSubErr),
      subscribeToConnectors(allowAiTools, setLiveConnectors, onSubErr),
      subscribeToAutomationLogs(allowAiTools, setLiveAutomationLogs, onSubErr),
    ];

    if (isSuperNow) {
      void api
        .listRoleInvites()
        .then((res) => {
          setLiveRoleInvites(res.invites);
          setLiveUserEmails(res.userEmails);
          setLiveSuperAdmins({
            primary: res.primarySuperAdminEmail ?? null,
            emails: res.superAdminEmails ?? [],
          });
        })
        .catch(() => {
          // Non-fatal if callable isn't deployed yet
        });
    } else {
      setLiveRoleInvites([]);
      setLiveUserEmails({});
      setLiveSuperAdmins({ primary: null, emails: [] });
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [firebaseUser, liveAuthorized, liveRole, liveUnit, livePermissions]);

  const requests = useMemo(() => {
    if (isLive) return liveRequests;
    if (persona.role === 'admin' || persona.role === 'super_admin') {
      return sandboxRequests;
    }
    return sandboxRequests.filter(
      (r) =>
        r.visibility === 'team' ||
        r.requesterUid === persona.uid ||
        (persona.role === 'unit_lead' &&
          persona.unit &&
          r.impactedUnitNames.includes(persona.unit))
    );
  }, [isLive, liveRequests, sandboxRequests, persona]);

  const hasLiveVision = !isLive || liveVision !== null;
  const vision = isLive ? liveVision ?? SEED_VISION : sandboxVision;
  const prds = isLive ? livePrds : sandboxPrds;
  const roadmap = isLive ? liveRoadmap : sandboxRoadmap;
  const framework = isLive ? liveFramework ?? SEED_FRAMEWORK : sandboxFramework;
  const notifications = useMemo(() => {
    const raw = isLive ? liveNotifications : sandboxNotifications;
    if (isLive) return raw;
    return raw.filter((n) => n.recipientUid === persona.uid);
  }, [isLive, liveNotifications, sandboxNotifications, persona]);
  const intakeLogs = isLive ? liveIntakeLogs : sandboxIntakeLogs;
  const users = useMemo(() => {
    if (!isLive) return sandboxUsers;
    return liveUsers.map((u) => ({
      ...u,
      email: liveUserEmails[u.uid] ?? u.email ?? null,
    }));
  }, [isLive, liveUsers, liveUserEmails, sandboxUsers]);
  const roleInvites = isLive ? liveRoleInvites : sandboxRoleInvites;
  const primarySuperAdminEmail = isLive
    ? liveSuperAdmins.primary
    : PRIMARY_SUPER_ADMIN_EMAIL;
  const superAdminEmails = isLive
    ? liveSuperAdmins.emails
    : BOOTSTRAP_SUPER_ADMIN_EMAILS;
  const intakeSettings = isLive
    ? {
        googleFormUrl:
          liveIntakeSettings?.googleFormUrl || DEFAULT_VITARA_GOOGLE_FORM_URL,
        hasSecret: liveIntakeSettings?.hasSecret ?? false,
        updatedAt: liveIntakeSettings?.updatedAt ?? null,
      }
    : sandboxIntakeSettings;
  const aiSettings = isLive
    ? liveAiSettings ?? SEED_AI_SETTINGS
    : sandboxAiSettings;
  const connectors = isLive ? liveConnectors : sandboxConnectors;
  const automationLogs = isLive ? liveAutomationLogs : sandboxAutomationLogs;

  const isAdmin = persona.role === 'admin' || persona.role === 'super_admin';
  const isSuperAdmin = persona.role === 'super_admin';

  // Actions
  const createRequest = async (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source?: string;
    requesterNameOverride?: string;
    attachmentImage?: RequestAttachmentImage | null;
  }) => {
    if (isLive) {
      const res = await api.createRequest({
        title: input.title,
        problem: input.problem,
        team: input.team,
        priority: input.priority,
        visibility: input.visibility,
        impactedUnits: input.impactedUnits.slice(0, MAX_IMPACTED_UNITS),
        source: input.source ?? 'VitaraRequestPortal',
        ...(input.attachmentImage
          ? { attachmentImage: input.attachmentImage }
          : {}),
      });
      showToast(
        `${res.displayId} submitted · AI Alignment ${res.aiAssessment.alignmentScore}/100 (${res.aiAssessment.alignmentTier})`
      );
      return res;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const seq = sandboxNextSeq;
    const id = `sandbox-${Date.now()}`;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;
    const requesterName = input.requesterNameOverride || persona.displayName;
    const rawAiAssessment = computeDeterministicAlignment(
      {
        title: input.title,
        problem: input.problem,
        team: input.team,
        priority: input.priority,
        requestedImpactedUnits: input.impactedUnits,
      },
      sandboxVision,
      sandboxRoadmap,
      sandboxFramework,
      now
    );

    const detectedUnits = sandboxAiSettings.autoDetectImpactedUnits
      ? rawAiAssessment.impactedUnits
      : [];
    const complianceRisk = sandboxAiSettings.autoFlagCompliance
      ? rawAiAssessment.complianceRisk
      : false;
    const complianceHint = sandboxAiSettings.autoFlagCompliance
      ? rawAiAssessment.complianceHint
      : null;

    const aiAssessment = sandboxAiSettings.autoScoreOnSubmit
      ? {
          ...rawAiAssessment,
          impactedUnits: detectedUnits,
          complianceRisk,
          complianceHint,
        }
      : {
          ...rawAiAssessment,
          alignmentScore: 50,
          alignmentTier: 'Moderate' as const,
          matchedPriorities: [],
          suggestedPriority: 'Not yet assigned',
          impactedUnits: detectedUnits,
          complianceRisk,
          complianceHint,
          rationale: 'Auto-scoring disabled in AI Assistant settings.',
          engine: 'Manual Intake',
        };

    const impactedUnitNames = Array.from(
      new Set<TeamName>([
        input.team,
        ...input.impactedUnits,
        ...detectedUnits,
      ])
    ).slice(0, MAX_IMPACTED_UNITS);

    const newRecord: RequestRecord = {
      id,
      displayId,
      title: input.title,
      problem: input.problem,
      team: input.team,
      requesterUid:
        input.source === 'Google Form' ? 'google-form-intake' : persona.uid,
      requesterName,
      source: input.source ?? 'VitaraRequestPortal',
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: null, // AI matches stay suggestions until the product team links one
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: DEFAULT_NEXT_REVIEW_LABEL,
      nextReviewDate: nextWeeklyTriageDate(),
      complianceCheck: aiAssessment.complianceRisk,
      complianceNote: aiAssessment.complianceHint,
      visibility: input.visibility,
      latestUpdate: `Submitted via ${input.source ?? 'VitaraRequestPortal'}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      latestUpdateAt: nowIso,
      latestUpdateBy: requesterName,
      createdAt: nowIso,
      updatedAt: nowIso,
      aiAssessment,
      impactedUnits: impactedUnitNames.map((unit) => ({
        unit,
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      })),
      impactedUnitNames,
      watchers: input.source === 'Google Form' ? [] : [persona.uid],
      linkedPrdIds: [],
      linkedRoadmapId: null,
      attachment: input.attachmentImage
        ? {
            fileName: input.attachmentImage.fileName,
            mimeType: input.attachmentImage.mimeType,
            sizeBytes: input.attachmentImage.sizeBytes,
          }
        : null,
    };

    setSandboxNextSeq((s) => s + 1);
    setSandboxRequests((prev) => [newRecord, ...prev]);
    if (input.attachmentImage) {
      const uploadedImage = input.attachmentImage;
      setSandboxAttachments((prev) => ({
        ...prev,
        [id]: uploadedImage,
      }));
    }
    setSandboxHistory((prev) => ({
      ...prev,
      [id]: [
        {
          id: `h-${Date.now()}`,
          type: 'created',
          actorUid: newRecord.requesterUid,
          actorName: requesterName,
          actorRole: persona.role,
          reason: `Submitted via ${newRecord.source}`,
          changes: [{ field: 'status', from: '—', to: 'Submitted' }],
          createdAt: nowIso,
        },
      ],
    }));
    // F1 Confidentiality: never log restricted requests in shared intake logs
    if (input.visibility !== 'restricted') {
      setSandboxIntakeLogs((prev) => [
        {
          id: `in-${Date.now()}`,
          source: newRecord.source === 'Google Form' ? 'Google Form' : 'Portal',
          displayId,
          title: input.title,
          team: input.team,
          requesterName,
          aiScore: aiAssessment.alignmentScore,
          status: 'accepted',
          createdAt: nowIso,
        },
        ...prev,
      ]);
    }

    const matchingUnitLeads = sandboxUsers.filter(
      (u) =>
        u.role === 'unit_lead' &&
        u.unit &&
        impactedUnitNames.includes(u.unit) &&
        u.uid !== persona.uid
    );
    if (matchingUnitLeads.length > 0) {
      const unitNotifs: PortalNotification[] = matchingUnitLeads.map((lead) => ({
        id: `n-${Date.now()}-${lead.uid}`,
        recipientUid: lead.uid,
        type: 'unit_lead_review',
        requestId: id,
        requestDisplayId: displayId,
        requestTitle: input.title,
        message: `${lead.unit} unit check requested: confirm impact and alignment for ${displayId}.`,
        read: false,
        createdAt: nowIso,
      }));
      setSandboxNotifications((prev) => [...unitNotifs, ...prev]);
    }

    showToast(
      `${displayId} submitted (Preview) · AI Alignment ${aiAssessment.alignmentScore}/100`
    );
    return { id, displayId, aiAssessment };
  };

  const updateRequest = async (input: {
    requestId: string;
    status: RequestRecord['status'];
    timingType: RequestRecord['timingType'];
    timingLabel: string | null;
    timingEndDate: string | null;
    nextReview: string | null;
    nextReviewDate?: string | null;
    priority: string;
    roadmapLink: string | null;
    complianceCheck: boolean;
    complianceNote: string | null;
    visibility: RequestRecord['visibility'];
    impactedUnits?: TeamName[];
    linkedPrdIds?: string[];
    linkedRoadmapId?: string | null;
    reason: string;
  }) => {
    if (isLive) {
      await api.updateRequest(input);
      showToast('Request updated and watchers notified.');
      return;
    }

    const existing = sandboxRequests.find((r) => r.id === input.requestId);
    if (!existing) throw new Error('Request not found.');
    if (existing.status === 'Withdrawn') {
      throw new Error('Withdrawn requests are closed and cannot be modified.');
    }

    const nowIso = new Date().toISOString();
    const isTerminalStatus =
      input.status === 'Declined' || input.status === 'Done';
    const hasValidTimingLabel = Boolean(
      input.timingLabel && input.timingLabel.trim().length >= 2
    );
    const effectiveTimingType =
      input.status === 'Declined' ||
      (input.status === 'Done' && !hasValidTimingLabel)
        ? 'not_estimated'
        : input.timingType;
    const effectiveTimingLabel =
      effectiveTimingType === 'not_estimated' ? null : input.timingLabel;
    const effectiveTimingEndDate =
      effectiveTimingType === 'not_estimated' ? null : input.timingEndDate;
    const effectiveNextReview =
      isTerminalStatus || effectiveTimingType !== 'not_estimated'
        ? null
        : input.nextReview;
    const effectiveNextReviewDate = reviewDateForUpdate(
      { label: effectiveNextReview, date: input.nextReviewDate },
      {
        label: existing.nextReview,
        date: existing.nextReviewDate,
        writtenAt: new Date(existing.latestUpdateAt),
      }
    );

    const changes: HistoryEntry['changes'] = [];
    if (existing.status !== input.status) {
      changes.push({
        field: 'status',
        from: existing.status,
        to: input.status,
      });
    }
    const nextTiming =
      effectiveTimingType === 'not_estimated'
        ? 'Not estimated'
        : `${effectiveTimingType === 'committed' ? 'Committed' : 'Estimate'}: ${effectiveTimingLabel ?? ''}`;
    const prevTiming =
      existing.timingType === 'not_estimated'
        ? 'Not estimated'
        : `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`;
    if (prevTiming !== nextTiming) {
      changes.push({ field: 'timing', from: prevTiming, to: nextTiming });
    }
    if ((existing.timingEndDate ?? null) !== (effectiveTimingEndDate ?? null)) {
      changes.push({
        field: 'timingEndDate',
        from: existing.timingEndDate ?? '—',
        to: effectiveTimingEndDate ?? '—',
      });
    }
    if ((existing.nextReview ?? null) !== effectiveNextReview) {
      changes.push({
        field: 'nextReview',
        from: existing.nextReview ?? '—',
        to: effectiveNextReview ?? '—',
      });
    }
    if ((existing.nextReviewDate ?? null) !== effectiveNextReviewDate) {
      changes.push({
        field: 'nextReviewDate',
        from: existing.nextReviewDate ?? '—',
        to: effectiveNextReviewDate ?? '—',
      });
    }
    if (existing.priority !== input.priority) {
      changes.push({
        field: 'priority',
        from: existing.priority,
        to: input.priority,
      });
    }
    if ((existing.roadmapLink ?? null) !== (input.roadmapLink ?? null)) {
      changes.push({
        field: 'roadmapLink',
        from: existing.roadmapLink ?? '—',
        to: input.roadmapLink ?? '—',
      });
    }
    if (Boolean(existing.complianceCheck) !== input.complianceCheck) {
      changes.push({
        field: 'complianceCheck',
        from: existing.complianceCheck ? 'Flagged' : 'Clear',
        to: input.complianceCheck ? 'Flagged' : 'Clear',
      });
    }
    const effectiveComplianceNote = input.complianceCheck
      ? input.complianceNote
      : null;
    if ((existing.complianceNote ?? null) !== effectiveComplianceNote) {
      changes.push({
        field: 'complianceNote',
        from: existing.complianceNote ?? '—',
        to: effectiveComplianceNote ?? '—',
      });
    }
    if (existing.visibility !== input.visibility) {
      changes.push({
        field: 'visibility',
        from: existing.visibility,
        to: input.visibility,
      });
    }

    const nextLinkedPrds =
      input.visibility === 'restricted'
        ? []
        : Array.from(new Set(input.linkedPrdIds ?? existing.linkedPrdIds));
    if (
      [...existing.linkedPrdIds].sort().join(',') !==
      [...nextLinkedPrds].sort().join(',')
    ) {
      changes.push({
        field: 'linkedPrdIds',
        from: existing.linkedPrdIds.join(', ') || '—',
        to: nextLinkedPrds.join(', ') || '—',
      });
    }
    const nextLinkedRoadmap =
      input.visibility === 'restricted'
        ? null
        : input.linkedRoadmapId !== undefined
          ? input.linkedRoadmapId
          : existing.linkedRoadmapId;
    if ((existing.linkedRoadmapId ?? null) !== (nextLinkedRoadmap ?? null)) {
      changes.push({
        field: 'linkedRoadmapId',
        from: existing.linkedRoadmapId ?? '—',
        to: nextLinkedRoadmap ?? '—',
      });
    }

    const nextUnitNames = Array.from(
      new Set(input.impactedUnits ?? existing.impactedUnitNames)
    ).slice(0, MAX_IMPACTED_UNITS);
    const newlyAddedUnits = nextUnitNames.filter(
      (u) => !existing.impactedUnitNames.includes(u)
    );
    const existingMap = new Map(existing.impactedUnits.map((u) => [u.unit, u]));
    const nextUnits = nextUnitNames.map(
      (unit) =>
        existingMap.get(unit) ?? {
          unit,
          status: 'pending' as const,
          leadName: null,
          leadUid: null,
          note: null,
          updatedAt: null,
        }
    );

    if (
      [...existing.impactedUnitNames].sort().join(',') !==
      [...nextUnitNames].sort().join(',')
    ) {
      changes.push({
        field: 'impactedUnits',
        from: existing.impactedUnitNames.join(', ') || '—',
        to: nextUnitNames.join(', ') || '—',
      });
    }

    // F2 Confidentiality: always prune unauthorized watchers on restricted requests (visibility flip, unit removal, or demoted users)
    const nextWatchers =
      input.visibility === 'restricted'
        ? existing.watchers.filter((uid) =>
            isSandboxWatcherAuthorizedForRestricted(
              uid,
              existing.requesterUid,
              nextUnitNames,
              sandboxUsers
            )
          )
        : existing.watchers;

    const nextRecord: RequestRecord = {
      ...existing,
      status: input.status,
      timingType: effectiveTimingType,
      timingLabel: effectiveTimingLabel,
      timingEndDate: effectiveTimingEndDate,
      nextReview: effectiveNextReview,
      nextReviewDate: effectiveNextReviewDate,
      priority: input.priority,
      roadmapLink: input.roadmapLink,
      complianceCheck: input.complianceCheck,
      complianceNote: input.complianceCheck ? input.complianceNote : null,
      visibility: input.visibility,
      impactedUnits: nextUnits,
      impactedUnitNames: nextUnitNames,
      watchers: nextWatchers,
      linkedPrdIds: nextLinkedPrds,
      linkedRoadmapId: nextLinkedRoadmap,
      latestUpdate: input.reason,
      latestUpdateAt: nowIso,
      latestUpdateBy: persona.displayName,
      updatedAt: nowIso,
    };

    const historyEntry: HistoryEntry = {
      id: `h-${Date.now()}`,
      type: input.status === 'Declined' ? 'declined' : 'updated',
      actorUid: persona.uid,
      actorName: persona.displayName,
      actorRole: persona.role,
      reason: input.reason,
      changes,
      createdAt: nowIso,
    };

    const authorizedRecipients =
      input.visibility === 'restricted'
        ? nextWatchers.filter((uid) =>
            isSandboxWatcherAuthorizedForRestricted(
              uid,
              existing.requesterUid,
              nextUnitNames,
              sandboxUsers
            )
          )
        : nextWatchers;

    const newNotifs: PortalNotification[] = authorizedRecipients
      .filter((w) => w !== persona.uid)
      .map((uid) => ({
        id: `n-${Date.now()}-${uid}`,
        recipientUid: uid,
        type:
          input.status === 'Declined'
            ? 'declined'
            : changes.some((c) => c.field === 'timing')
              ? 'timing_changed'
              : 'status_evolution',
        requestId: existing.id,
        requestDisplayId: existing.displayId,
        requestTitle: existing.title,
        message: `${existing.displayId} updated (${input.status}): ${input.reason}`,
        read: false,
        createdAt: nowIso,
      }));

    for (const lead of sandboxUsers) {
      if (
        lead.role === 'unit_lead' &&
        lead.unit &&
        newlyAddedUnits.includes(lead.unit) &&
        lead.uid !== persona.uid
      ) {
        newNotifs.push({
          id: `n-${Date.now()}-unit-${lead.uid}`,
          recipientUid: lead.uid,
          type: 'unit_lead_review',
          requestId: existing.id,
          requestDisplayId: existing.displayId,
          requestTitle: existing.title,
          message: `${lead.unit} unit check requested: confirm impact and alignment for ${existing.displayId}.`,
          read: false,
          createdAt: nowIso,
        });
      }
    }

    setSandboxRequests((prev) =>
      prev.map((r) => (r.id === input.requestId ? nextRecord : r))
    );
    if (input.visibility === 'restricted' || input.linkedPrdIds !== undefined) {
      setSandboxPrds((prev) =>
        prev.map((p) => {
          const shouldLink = nextLinkedPrds.includes(p.id);
          const hasLink = p.linkedRequestIds.includes(input.requestId);
          if (shouldLink && !hasLink) {
            return {
              ...p,
              linkedRequestIds: [...p.linkedRequestIds, input.requestId],
            };
          }
          if (!shouldLink && hasLink) {
            return {
              ...p,
              linkedRequestIds: p.linkedRequestIds.filter(
                (id) => id !== input.requestId
              ),
            };
          }
          return p;
        })
      );
    }
    if (
      input.visibility === 'restricted' ||
      input.linkedRoadmapId !== undefined
    ) {
      setSandboxRoadmap((prev) =>
        prev.map((rm) => {
          const shouldLink =
            nextLinkedRoadmap !== null && rm.id === nextLinkedRoadmap;
          const hasLink = rm.linkedRequestIds.includes(input.requestId);
          if (shouldLink && !hasLink) {
            return {
              ...rm,
              linkedRequestIds: [...rm.linkedRequestIds, input.requestId],
            };
          }
          if (!shouldLink && hasLink) {
            return {
              ...rm,
              linkedRequestIds: rm.linkedRequestIds.filter(
                (id) => id !== input.requestId
              ),
            };
          }
          return rm;
        })
      );
    }
    if (input.visibility === 'restricted') {
      setSandboxIntakeLogs((prev) =>
        prev.filter((log) => log.displayId !== existing.displayId)
      );
      setSandboxAutomationLogs((prev) =>
        prev.filter((log) => log.requestDisplayId !== existing.displayId)
      );
    }
    setSandboxHistory((h) => ({
      ...h,
      [existing.id]: [historyEntry, ...(h[existing.id] ?? [])],
    }));
    if (newNotifs.length > 0) {
      setSandboxNotifications((n) => [...newNotifs, ...n]);
    }
    showToast('Request updated (Preview) & watchers notified.');
  };

  const declineRequest = async (input: {
    requestId: string;
    reason: string;
    complianceCheck?: boolean;
    complianceNote?: string | null;
  }) => {
    if (isLive) {
      await api.declineRequest(input);
      showToast('Request declined with recorded reason.');
      return;
    }

    const existing = sandboxRequests.find((r) => r.id === input.requestId);
    if (!existing) throw new Error('Request not found.');
    if (!isOpenStatus(existing.status)) {
      throw new Error(
        `Requests in ${existing.status} status cannot be declined.`
      );
    }

    const nowIso = new Date().toISOString();
    const complianceCheck = input.complianceCheck ?? existing.complianceCheck;
    const effectiveComplianceNote = complianceCheck
      ? String(
          input.complianceNote ?? existing.complianceNote ?? input.reason
        ).slice(0, 500)
      : null;
    const nextRecord: RequestRecord = {
      ...existing,
      status: 'Declined',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      nextReviewDate: null,
      complianceCheck,
      complianceNote: effectiveComplianceNote,
      latestUpdate: `Declined: ${input.reason}`,
      latestUpdateAt: nowIso,
      latestUpdateBy: persona.displayName,
      updatedAt: nowIso,
    };

    const declineChanges: HistoryEntry['changes'] = [
      { field: 'status', from: existing.status, to: 'Declined' },
    ];
    if (existing.timingType !== 'not_estimated') {
      declineChanges.push({
        field: 'timing',
        from: `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`,
        to: 'Not estimated',
      });
    }
    if (existing.timingEndDate) {
      declineChanges.push({
        field: 'timingEndDate',
        from: existing.timingEndDate,
        to: '—',
      });
    }
    if (existing.nextReview) {
      declineChanges.push({
        field: 'nextReview',
        from: existing.nextReview,
        to: '—',
      });
    }
    if (existing.nextReviewDate) {
      declineChanges.push({
        field: 'nextReviewDate',
        from: existing.nextReviewDate,
        to: '—',
      });
    }
    if (existing.complianceCheck !== complianceCheck) {
      declineChanges.push({
        field: 'complianceCheck',
        from: existing.complianceCheck ? 'Flagged' : 'Clear',
        to: complianceCheck ? 'Flagged' : 'Clear',
      });
    }
    if ((existing.complianceNote ?? null) !== effectiveComplianceNote) {
      declineChanges.push({
        field: 'complianceNote',
        from: existing.complianceNote ?? '—',
        to: effectiveComplianceNote ?? '—',
      });
    }

    const historyEntry: HistoryEntry = {
      id: `h-${Date.now()}`,
      type: 'declined',
      actorUid: persona.uid,
      actorName: persona.displayName,
      actorRole: persona.role,
      reason: input.reason,
      changes: declineChanges,
      createdAt: nowIso,
    };

    const authorizedDeclineWatchers =
      existing.visibility === 'restricted'
        ? existing.watchers.filter((uid) =>
            isSandboxWatcherAuthorizedForRestricted(
              uid,
              existing.requesterUid,
              existing.impactedUnitNames,
              sandboxUsers
            )
          )
        : existing.watchers;

    const watcherNotifs: PortalNotification[] = authorizedDeclineWatchers
      .filter((w) => w !== persona.uid)
      .map((uid) => ({
        id: `n-${Date.now()}-${uid}`,
        recipientUid: uid,
        type: 'declined',
        requestId: existing.id,
        requestDisplayId: existing.displayId,
        requestTitle: existing.title,
        message: `${existing.displayId} was declined: ${input.reason}`,
        read: false,
        createdAt: nowIso,
      }));

    setSandboxRequests((prev) =>
      prev.map((r) => (r.id === input.requestId ? nextRecord : r))
    );
    setSandboxHistory((h) => ({
      ...h,
      [existing.id]: [historyEntry, ...(h[existing.id] ?? [])],
    }));
    if (watcherNotifs.length > 0) {
      setSandboxNotifications((n) => [...watcherNotifs, ...n]);
    }
    showToast('Request declined (Preview).');
  };

  const withdrawRequest = async (input: {
    requestId: string;
    reason: string | null;
  }) => {
    if (isLive) {
      await api.withdrawRequest(input);
      showToast('Request withdrawn; history retained.');
      return;
    }

    const existing = sandboxRequests.find((r) => r.id === input.requestId);
    if (!existing) throw new Error('Request not found.');
    const canWithdraw =
      existing.requesterUid === persona.uid ||
      (isAdmin &&
        (existing.requesterUid === 'google-form-intake' ||
          existing.requesterUid === 'google-chat-intake' ||
          existing.source === 'Google Form' ||
          existing.source === 'Google Chat'));
    if (!canWithdraw) {
      throw new Error('Only the original requester can withdraw this request.');
    }
    if (!isOpenStatus(existing.status)) {
      throw new Error('Only open requests can be withdrawn.');
    }

    const nowIso = new Date().toISOString();
    const reasonText =
      input.reason ?? 'Requester confirmed this work is no longer needed.';
    const nextRecord: RequestRecord = {
      ...existing,
      status: 'Withdrawn',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: null,
      nextReviewDate: null,
      latestUpdate: `Withdrawn by requester: ${reasonText}`,
      latestUpdateAt: nowIso,
      latestUpdateBy: persona.displayName,
      updatedAt: nowIso,
    };

    const withdrawChanges: HistoryEntry['changes'] = [
      { field: 'status', from: existing.status, to: 'Withdrawn' },
    ];
    if (existing.timingType !== 'not_estimated') {
      withdrawChanges.push({
        field: 'timing',
        from: `${existing.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${existing.timingLabel ?? ''}`,
        to: 'Not estimated',
      });
    }
    if (existing.timingEndDate) {
      withdrawChanges.push({
        field: 'timingEndDate',
        from: existing.timingEndDate,
        to: '—',
      });
    }
    if (existing.nextReview) {
      withdrawChanges.push({
        field: 'nextReview',
        from: existing.nextReview,
        to: '—',
      });
    }
    if (existing.nextReviewDate) {
      withdrawChanges.push({
        field: 'nextReviewDate',
        from: existing.nextReviewDate,
        to: '—',
      });
    }

    const historyEntry: HistoryEntry = {
      id: `h-${Date.now()}`,
      type: 'withdrawn',
      actorUid: persona.uid,
      actorName: persona.displayName,
      actorRole: persona.role,
      reason: reasonText,
      changes: withdrawChanges,
      createdAt: nowIso,
    };

    const authorizedWithdrawWatchers =
      existing.visibility === 'restricted'
        ? existing.watchers.filter((uid) =>
            isSandboxWatcherAuthorizedForRestricted(
              uid,
              existing.requesterUid,
              existing.impactedUnitNames,
              sandboxUsers
            )
          )
        : existing.watchers;

    const watcherNotifs: PortalNotification[] = authorizedWithdrawWatchers
      .filter((w) => w !== persona.uid)
      .map((uid) => ({
        id: `n-${Date.now()}-${uid}`,
        recipientUid: uid,
        type: 'withdrawn',
        requestId: existing.id,
        requestDisplayId: existing.displayId,
        requestTitle: existing.title,
        message: `${existing.displayId} was withdrawn: ${reasonText}`,
        read: false,
        createdAt: nowIso,
      }));

    setSandboxRequests((prev) =>
      prev.map((r) => (r.id === input.requestId ? nextRecord : r))
    );
    setSandboxHistory((h) => ({
      ...h,
      [existing.id]: [historyEntry, ...(h[existing.id] ?? [])],
    }));
    if (watcherNotifs.length > 0) {
      setSandboxNotifications((n) => [...watcherNotifs, ...n]);
    }
    showToast('Request withdrawn (Preview).');
  };

  const toggleWatch = async (requestId: string) => {
    if (isLive) {
      const res = await api.toggleWatchRequest(requestId);
      showToast(
        res.watching
          ? 'Watching request — you will be notified of status updates.'
          : 'Stopped watching request.'
      );
      return;
    }
    const existing = sandboxRequests.find((r) => r.id === requestId);
    if (!existing) return;
    if (
      existing.visibility === 'restricted' &&
      !isSandboxWatcherAuthorizedForRestricted(
        persona.uid,
        existing.requesterUid,
        existing.impactedUnitNames,
        sandboxUsers
      )
    ) {
      throw new Error('You do not have access to watch this restricted request.');
    }
    const already = existing.watchers.includes(persona.uid);
    const watchers = already
      ? existing.watchers.filter((w) => w !== persona.uid)
      : [...existing.watchers, persona.uid];

    setSandboxRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, watchers } : r))
    );
    showToast(
      already
        ? 'Stopped watching request (Preview).'
        : 'Watching request — notifications enabled (Preview).'
    );
  };

  const respondUnitImpact = async (input: {
    requestId: string;
    unit: TeamName;
    decision: Exclude<UnitImpactStatus, 'pending'>;
    note: string | null;
  }) => {
    const validated = respondUnitImpactSchema.safeParse(input);
    if (!validated.success) {
      throw new Error(
        formatValidationError(
          validated.error.issues[0]?.message,
          langRef.current
        )
      );
    }
    const cleanInput = validated.data;

    if (isLive) {
      await api.respondUnitImpact(cleanInput);
      showToast(`${cleanInput.unit} unit check recorded.`);
      return;
    }

    const allowed =
      isAdmin ||
      (persona.role === 'unit_lead' && persona.unit === cleanInput.unit);
    if (!allowed) {
      throw new Error(
        `Only the ${cleanInput.unit} Unit Lead or a Product Admin can confirm or flag this unit impact.`
      );
    }

    const existing = sandboxRequests.find((r) => r.id === cleanInput.requestId);
    if (!existing) throw new Error('Request not found.');
    if (!isOpenStatus(existing.status)) {
      throw new Error(
        `Unit impact checks cannot be modified on ${existing.status} requests.`
      );
    }
    const existingUnit = existing.impactedUnits.find(
      (u) => u.unit === cleanInput.unit
    );
    if (!isAdmin && !existingUnit) {
      throw new Error(
        `${cleanInput.unit} is not listed as an impacted unit on this request.`
      );
    }

    const nowIso = new Date().toISOString();
    const prevStatus = existingUnit?.status ?? 'none';
    const updatedItem = {
      unit: cleanInput.unit,
      status: cleanInput.decision,
      leadName: persona.displayName,
      leadUid: persona.uid,
      note: cleanInput.note,
      updatedAt: nowIso,
    };
    const updatedUnits = existingUnit
      ? existing.impactedUnits.map((u) =>
          u.unit === cleanInput.unit ? updatedItem : u
        )
      : [...existing.impactedUnits, updatedItem].slice(0, MAX_IMPACTED_UNITS);
    const reasonText =
      cleanInput.note ?? `${cleanInput.unit} Unit Lead ${cleanInput.decision} impact.`;

    const historyEntry: HistoryEntry = {
      id: `h-${Date.now()}`,
      type: 'unit_impact',
      actorUid: persona.uid,
      actorName: persona.displayName,
      actorRole: persona.role,
      reason: reasonText,
      changes: [
        {
          field: `unit:${input.unit}`,
          from: prevStatus,
          to: input.decision,
        },
      ],
      createdAt: nowIso,
    };

    const updatedUnitNames = updatedUnits.map((u) => u.unit);
    const authorizedUnitWatchers =
      existing.visibility === 'restricted'
        ? existing.watchers.filter((uid) =>
            isSandboxWatcherAuthorizedForRestricted(
              uid,
              existing.requesterUid,
              updatedUnitNames,
              sandboxUsers
            )
          )
        : existing.watchers;

    const watcherNotifs: PortalNotification[] = authorizedUnitWatchers
      .filter((w) => w !== persona.uid)
      .map((uid) => ({
        id: `n-${Date.now()}-${uid}`,
        recipientUid: uid,
        type: 'unit_confirmed',
        requestId: existing.id,
        requestDisplayId: existing.displayId,
        requestTitle: existing.title,
        message: `${input.unit} Unit Lead ${input.decision} ${existing.displayId}: ${reasonText}`,
        read: false,
        createdAt: nowIso,
      }));

    setSandboxRequests((prev) =>
      prev.map((r) =>
        r.id === input.requestId
          ? {
              ...r,
              impactedUnits: updatedUnits,
              impactedUnitNames: updatedUnits.map((u) => u.unit),
              updatedAt: nowIso,
            }
          : r
      )
    );
    setSandboxHistory((h) => ({
      ...h,
      [existing.id]: [historyEntry, ...(h[existing.id] ?? [])],
    }));
    if (watcherNotifs.length > 0) {
      setSandboxNotifications((n) => [...watcherNotifs, ...n]);
    }
    showToast(`${input.unit} unit ${input.decision} (Preview).`);
  };

  const rescoreRequest = async (requestId: string) => {
    if (isLive) {
      const res = await api.rescoreRequest(requestId);
      showToast(
        `AI re-scored: ${res.aiAssessment.alignmentScore}/100 (${res.aiAssessment.alignmentTier})`
      );
      return;
    }

    const existing = sandboxRequests.find((r) => r.id === requestId);
    if (!existing) throw new Error('Request not found.');
    if (existing.status === 'Withdrawn' || existing.status === 'Declined') {
      throw new Error(`Closed (${existing.status}) requests cannot be re-scored.`);
    }
    const nowIso = new Date().toISOString();
    const nextAi = computeDeterministicAlignment(
      {
        title: existing.title,
        problem: existing.problem,
        team: existing.team as TeamName,
        priority: existing.priority,
        requestedImpactedUnits: existing.impactedUnitNames,
      },
      sandboxVision,
      sandboxRoadmap,
      sandboxFramework
    );

    const historyEntry: HistoryEntry = {
      id: `h-${Date.now()}`,
      type: 'ai_rescored',
      actorUid: persona.uid,
      actorName: persona.displayName,
      actorRole: persona.role,
      reason: `Re-scored against ${sandboxVision.quarterLabel} vision.`,
      changes: [
        {
          field: 'aiScore',
          from: String(existing.aiAssessment?.alignmentScore ?? '—'),
          to: `${nextAi.alignmentScore}/100`,
        },
      ],
      createdAt: nowIso,
    };

    setSandboxRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? { ...r, aiAssessment: nextAi, updatedAt: nowIso }
          : r
      )
    );
    setSandboxHistory((h) => ({
      ...h,
      [existing.id]: [historyEntry, ...(h[existing.id] ?? [])],
    }));
    showToast(
      `AI re-scored: ${nextAi.alignmentScore}/100 (${nextAi.alignmentTier})`
    );
  };

  const updateVision = async (
    next: Omit<VisionConfig, 'id' | 'updatedAt' | 'updatedBy'>
  ) => {
    if (isLive) {
      await api.updateVisionConfig(next);
      showToast('Company vision & priorities updated.');
      return;
    }
    setSandboxVision({
      ...next,
      id: 'active',
      updatedAt: new Date().toISOString(),
      updatedBy: persona.displayName,
    });
    showToast('Company vision & priorities updated (Preview).');
  };

  const upsertPrd = async (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
  ) => {
    const uniqueLinkedIds = Array.from(new Set(prd.linkedRequestIds ?? []));
    const activeReqs = isLive ? liveRequests : sandboxRequests;
    const linksRestricted = uniqueLinkedIds.some((reqId) =>
      activeReqs.some(
        (r) =>
          (r.id === reqId || r.displayId === reqId) &&
          r.visibility === 'restricted'
      )
    );
    if (linksRestricted) {
      throw new Error(
        langRef.current === 'fr'
          ? 'Les demandes restreintes ne peuvent pas être liées à une spécification produit partagée.'
          : 'Restricted requests cannot be linked to shared Product Specs.'
      );
    }

    if (isLive) {
      await api.upsertPrd({ ...prd, linkedRequestIds: uniqueLinkedIds });
      showToast(`${prd.code} saved to Product Specs.`);
      return;
    }
    const nowIso = new Date().toISOString();
    const id = prd.id || `prd-${Date.now()}`;
    const docItem: PrdDocument = {
      ...prd,
      linkedRequestIds: uniqueLinkedIds,
      id,
      updatedAt: nowIso,
      updatedBy: persona.displayName,
    };
    setSandboxPrds((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = docItem;
        return copy;
      }
      return [docItem, ...prev];
    });
    setSandboxRequests((prev) =>
      prev.map((r) => {
        const shouldLink =
          r.visibility !== 'restricted' && uniqueLinkedIds.includes(r.id);
        const hasLink = r.linkedPrdIds.includes(id);
        if (shouldLink && !hasLink) {
          return { ...r, linkedPrdIds: [...r.linkedPrdIds, id] };
        }
        if (!shouldLink && hasLink) {
          return {
            ...r,
            linkedPrdIds: r.linkedPrdIds.filter((pid) => pid !== id),
          };
        }
        return r;
      })
    );
    showToast(`${prd.code} saved (Preview).`);
  };

  const ingestRoadmap = async (sourceDoc: string, rawText: string) => {
    if (isLive) {
      const res = await api.ingestRoadmapDoc({ sourceDoc, rawText });
      showToast(`Imported ${res.count} roadmap items from "${sourceDoc}".`);
      return res.count;
    }
    const parsed = parseRoadmapText(rawText, sourceDoc);
    if (parsed.length === 0) {
      throw new Error(
        'Could not parse any roadmap items from the provided text.'
      );
    }
    const created: RoadmapItem[] = parsed.map((item, i) => ({
      ...item,
      id: `rm-${Date.now()}-${i}`,
      linkedRequestIds: [],
    }));
    setSandboxRoadmap((prev) => [...created, ...prev]);
    showToast(`Imported ${created.length} roadmap items (Preview).`);
    return created.length;
  };

  const updateFramework = async (
    fw: Omit<DecisionFramework, 'id' | 'updatedAt' | 'updatedBy'>
  ) => {
    if (isLive) {
      await api.updateDecisionFramework(fw);
      showToast('Decision-making framework saved.');
      return;
    }
    setSandboxFramework({
      ...fw,
      id: 'active',
      updatedAt: new Date().toISOString(),
      updatedBy: persona.displayName,
    });
    showToast('Decision-making framework saved (Preview).');
  };

  const markNotificationsRead = async (opts: {
    notificationId?: string;
    markAll?: boolean;
  }) => {
    if (isLive) {
      await api.markNotificationsRead(opts);
      return;
    }
    // F9: ONLY mark notifications belonging to the active persona (never mutate other users' notifications)
    setSandboxNotifications((prev) =>
      prev.map((n) => {
        if (opts.markAll && n.recipientUid === persona.uid) {
          return { ...n, read: true };
        }
        if (
          opts.notificationId &&
          n.id === opts.notificationId &&
          n.recipientUid === persona.uid
        ) {
          return { ...n, read: true };
        }
        return n;
      })
    );
  };

  const setUserRole = async (
    email: string,
    role: UserRole,
    unit: TeamName | null,
    permissions: PortalPermission[] = [],
    displayName?: string | null
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === primarySuperAdminEmail && role !== 'super_admin') {
      throw new Error(
        `Primary Super Admin (${primarySuperAdminEmail}) cannot be demoted.`
      );
    }
    if (
      persona.email &&
      cleanEmail === persona.email.trim().toLowerCase() &&
      role !== 'super_admin'
    ) {
      throw new Error('You cannot remove your own super_admin role.');
    }
    if (role === 'unit_lead' && !unit) {
      throw new Error(
        langRef.current === 'fr'
          ? 'Sélectionnez l’unité représentée par ce chef d’unité.'
          : 'Select which unit a Unit Lead represents.'
      );
    }

    const effectivePermissions =
      role === 'admin' || role === 'super_admin'
        ? [...PORTAL_PERMISSIONS]
        : permissions;
    if (isLive) {
      const res = await api.setUserRole({
        email: cleanEmail,
        displayName: displayName?.trim() || null,
        role,
        unit,
        permissions: effectivePermissions,
      });
      try {
        const refreshed = await api.listRoleInvites();
        setLiveRoleInvites(refreshed.invites);
        setLiveUserEmails(refreshed.userEmails);
      } catch {
        // Non-fatal
      }
      showToast(
        res.pending
          ? `Pre-assigned ${role.replace('_', ' ')} for ${cleanEmail} — applies automatically on first sign-in.`
          : `Updated role & permissions for ${cleanEmail}.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const existingIdx = sandboxUsers.findIndex(
      (u) =>
        u.email?.toLowerCase() === cleanEmail ||
        u.displayName.toLowerCase() === cleanEmail.split('@')[0].toLowerCase()
    );

    if (existingIdx >= 0) {
      const updatedUser: UserProfile = {
        ...sandboxUsers[existingIdx],
        displayName:
          displayName?.trim() || sandboxUsers[existingIdx].displayName,
        email: cleanEmail,
        role,
        unit: role === 'unit_lead' ? unit : null,
        permissions: effectivePermissions,
        updatedAt: nowIso,
      };
      setSandboxUsers((prev) =>
        prev.map((u, idx) => (idx === existingIdx ? updatedUser : u))
      );
      setSandboxRoleInvites((prev) =>
        prev.filter((inv) => inv.email.toLowerCase() !== cleanEmail)
      );
      showToast(`Updated role & permissions for ${cleanEmail} (Preview).`);
      return;
    }

    // Not yet in user directory -> save as pending pre-sign-in invite in Preview
    const nextInvite: RoleInvite = {
      id: `inv_sb_${Date.now()}`,
      email: cleanEmail,
      displayName: displayName?.trim() || cleanEmail.split('@')[0],
      role,
      unit: role === 'unit_lead' ? unit : null,
      permissions: effectivePermissions,
      invitedBy: persona.displayName,
      updatedAt: nowIso,
    };
    setSandboxRoleInvites((prev) => {
      const idx = prev.findIndex(
        (inv) => inv.email.toLowerCase() === cleanEmail
      );
      if (idx >= 0) {
        return prev.map((inv, i) =>
          i === idx ? { ...nextInvite, id: inv.id } : inv
        );
      }
      return [nextInvite, ...prev];
    });
    showToast(
      `Pre-assigned ${role.replace('_', ' ')} invite for ${cleanEmail} (Preview).`
    );
  };

  const deleteRoleInvite = async (inviteId: string) => {
    if (isLive) {
      await api.deleteRoleInvite(inviteId);
      setLiveRoleInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
      showToast('Pending role invite removed.');
      return;
    }
    setSandboxRoleInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    showToast('Pending role invite removed (Preview).');
  };

  const configureIntake = async (
    googleFormUrl: string,
    rotateSecret: boolean
  ): Promise<string | null> => {
    if (isLive) {
      const res = await api.configureIntakeSettings({
        googleFormUrl,
        rotateSecret,
      });
      showToast(
        rotateSecret
          ? 'Security key updated — copy it now!'
          : 'Google Form intake settings updated.'
      );
      return res.plainSecret;
    }
    const fakeSecret = rotateSecret
      ? `vitara_sb_${Math.random().toString(36).slice(2, 14)}`
      : null;
    setSandboxIntakeSettings((prev) => ({
      googleFormUrl,
      hasSecret: Boolean(rotateSecret || prev.hasSecret),
      updatedAt: new Date().toISOString(),
    }));
    showToast('Intake settings updated (Preview).');
    return fakeSecret;
  };

  const seedData = async (mode: 'seed' | 'reset') => {
    if (isLive) {
      const res = await api.seedPortalData(mode);
      showToast(
        mode === 'reset'
          ? `Restored ${res.count} starter Vitara requests.`
          : res.count > 0
            ? `Added ${res.count} starter Vitara requests.`
            : 'All starter Vitara records are already present.'
      );
      return;
    }
    setSandboxRequests(SEED_REQUESTS);
    setSandboxHistory(SEED_HISTORY);
    setSandboxAttachments(PREVIEW_DEFAULTS.attachments);
    setSandboxVision(SEED_VISION);
    setSandboxPrds(SEED_PRDS);
    setSandboxRoadmap(SEED_ROADMAP);
    setSandboxFramework(SEED_FRAMEWORK);
    setSandboxNotifications(SEED_NOTIFICATIONS);
    setSandboxIntakeLogs(SEED_INTAKE_LOGS);
    setSandboxUsers(SEED_USERS);
    setSandboxRoleInvites(SEED_ROLE_INVITES);
    setSandboxAiSettings(SEED_AI_SETTINGS);
    setSandboxConnectors(SEED_CONNECTORS);
    setSandboxAutomationLogs(SEED_AUTOMATION_LOGS);
    setSandboxIntakeSettings(PREVIEW_DEFAULTS.intakeSettings);
    setSandboxNextSeq(PREVIEW_DEFAULTS.nextSeq);
    showToast('Preview data restored to Vitara defaults.');
  };

  const configureAiSettings = async (
    next: Omit<AiSettings, 'updatedAt' | 'updatedBy'>
  ) => {
    if (isLive) {
      await api.configureAiSettings(next);
      showToast('AI assistant settings updated.');
      return;
    }
    setSandboxAiSettings({
      ...next,
      updatedAt: new Date().toISOString(),
      updatedBy: persona.displayName,
    });
    showToast('AI assistant settings updated (Preview).');
  };

  const upsertConnector = async (input: {
    id?: string;
    name: string;
    provider: ConnectorPublicConfig['provider'];
    enabled: boolean;
    webhookUrl?: string;
    signingSecret?: string | null;
    events: ConnectorPublicConfig['events'];
    teamFilter: TeamName | 'ALL';
  }) => {
    if (isLive) {
      await api.upsertConnector(input);
      showToast(`Tool "${input.name}" saved.`);
      return;
    }
    const nowIso = new Date().toISOString();
    const id = input.id || `conn-${Date.now()}`;
    const existingConn = sandboxConnectors.find((c) => c.id === id);
    const maskedUrl = input.webhookUrl
      ? `${input.webhookUrl.slice(0, 38)}***`
      : existingConn?.maskedUrl ?? 'https://***';
    const nextItem: ConnectorPublicConfig = {
      id,
      name: input.name,
      provider: input.provider,
      enabled: input.enabled,
      maskedUrl,
      events: input.events,
      teamFilter: input.teamFilter,
      hasSigningSecret:
        input.signingSecret !== undefined
          ? Boolean(input.signingSecret)
          : existingConn?.hasSigningSecret ?? false,
      lastStatus: existingConn?.lastStatus ?? 'never',
      lastDispatchedAt: existingConn?.lastDispatchedAt ?? null,
      updatedAt: nowIso,
    };
    setSandboxConnectors((prev) =>
      prev.some((c) => c.id === id)
        ? prev.map((c) => (c.id === id ? nextItem : c))
        : [nextItem, ...prev]
    );
    showToast(`Tool "${input.name}" saved (Preview).`);
  };

  const deleteConnector = async (connectorId: string) => {
    if (isLive) {
      await api.deleteConnector(connectorId);
      showToast('Tool connection removed.');
      return;
    }
    setSandboxConnectors((prev) => prev.filter((c) => c.id !== connectorId));
    showToast('Tool connection removed (Preview).');
  };

  const testConnector = async (connectorId: string) => {
    if (isLive) {
      const res = await api.testConnector(connectorId);
      showToast(
        res.detail,
        res.ok ? 'success' : 'error'
      );
      return res;
    }
    const target = sandboxConnectors.find((c) => c.id === connectorId);
    if (!target) throw new Error('Connector not found.');
    const nowIso = new Date().toISOString();
    setSandboxConnectors((prev) =>
      prev.map((c) =>
        c.id === connectorId
          ? { ...c, lastStatus: 'ok', lastDispatchedAt: nowIso }
          : c
      )
    );
    setSandboxAutomationLogs((prev) => [
      {
        id: `alog-${Date.now()}`,
        connectorId: target.id,
        connectorName: target.name,
        provider: target.provider,
        event: 'request.updated',
        status: 'sent',
        detail: `Test payload simulated for ${target.provider}.`,
        requestDisplayId: 'REQ-TEST',
        createdAt: nowIso,
      },
      ...prev,
    ]);
    showToast(`Simulated test delivery to ${target.name}.`);
    return { ok: true, statusCode: 200, detail: 'Simulated OK (Preview)' };
  };

  const bulkImportRequests = async (
    sourceLabel: string,
    rows: Array<{
      title: string;
      problem: string;
      team: TeamName;
      requesterName: string;
      priority: string;
      visibility: 'team' | 'restricted';
    }>
  ) => {
    if (isLive) {
      const res = await api.bulkImportRequests({ sourceLabel, rows });
      showToast(`Imported & AI-scored ${res.count} request(s) from ${sourceLabel}.`);
      return res;
    }
    let seq = sandboxNextSeq;
    const nowIso = new Date().toISOString();
    const createdRecords: RequestRecord[] = [];
    const createdHist: Record<string, HistoryEntry[]> = {};
    const createdLogs: IntakeLogEntry[] = [];

    for (const row of rows) {
      const displayId = `REQ-${String(seq).padStart(3, '0')}`;
      const id = `sb-imp-${Date.now()}-${seq}`;
      seq += 1;
      const rawAssessment = computeDeterministicAlignment(
        {
          title: row.title,
          problem: row.problem,
          team: row.team,
          priority: row.priority,
        },
        sandboxVision,
        sandboxRoadmap,
        sandboxFramework
      );
      const detectedUnits = sandboxAiSettings.autoDetectImpactedUnits
        ? rawAssessment.impactedUnits
        : [];
      const complianceRisk = sandboxAiSettings.autoFlagCompliance
        ? rawAssessment.complianceRisk
        : false;
      const complianceHint = sandboxAiSettings.autoFlagCompliance
        ? rawAssessment.complianceHint
        : null;
      const aiAssessment = sandboxAiSettings.autoScoreOnSubmit
        ? {
            ...rawAssessment,
            impactedUnits: detectedUnits,
            complianceRisk,
            complianceHint,
          }
        : {
            ...rawAssessment,
            alignmentScore: 50,
            alignmentTier: 'Moderate' as const,
            matchedPriorities: [],
            suggestedPriority: 'Not yet assigned',
            impactedUnits: detectedUnits,
            complianceRisk,
            complianceHint,
            rationale: 'Auto-scoring disabled in AI Assistant settings.',
            engine: 'Manual Intake',
          };
      const impactedUnitNames = Array.from(
        new Set<TeamName>([row.team, ...detectedUnits])
      ).slice(0, MAX_IMPACTED_UNITS);
      createdRecords.push({
        id,
        displayId,
        title: row.title,
        problem: row.problem,
        team: row.team,
        requesterUid: persona.uid,
        requesterName: row.requesterName,
        source: sourceLabel,
        status: 'Submitted',
        priority: row.priority,
        roadmapLink: null, // AI matches stay suggestions until the product team links one
        timingType: 'not_estimated',
        timingLabel: null,
        timingEndDate: null,
        nextReview: DEFAULT_NEXT_REVIEW_LABEL,
        nextReviewDate: nextWeeklyTriageDate(),
        complianceCheck: aiAssessment.complianceRisk,
        complianceNote: aiAssessment.complianceHint,
        visibility: row.visibility,
        latestUpdate: `Imported from ${sourceLabel}. AI alignment: ${aiAssessment.alignmentScore}/100.`,
        latestUpdateAt: nowIso,
        latestUpdateBy: persona.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
        aiAssessment,
        impactedUnits: impactedUnitNames.map((unit) => ({
          unit,
          status: 'pending',
          leadName: null,
          leadUid: null,
          note: null,
          updatedAt: null,
        })),
        impactedUnitNames,
        watchers: [persona.uid],
        linkedPrdIds: [],
        linkedRoadmapId: null,
      });
      createdHist[id] = [
        {
          id: `h-${id}`,
          type: 'created',
          actorUid: persona.uid,
          actorName: persona.displayName,
          actorRole: persona.role,
          reason: `Bulk imported from ${sourceLabel}`,
          changes: [{ field: 'status', from: '—', to: 'Submitted' }],
          createdAt: nowIso,
        },
      ];
      // F1 Confidentiality: never log restricted requests in shared intake_logs
      if (row.visibility !== 'restricted') {
        createdLogs.push({
          id: `in-${id}`,
          source: 'Portal',
          displayId,
          title: row.title,
          team: row.team,
          requesterName: row.requesterName,
          aiScore: aiAssessment.alignmentScore,
          status: 'accepted',
          createdAt: nowIso,
        });
      }
    }

    const publicCreatedRecords = createdRecords.filter(
      (r) => r.visibility !== 'restricted'
    );

    setSandboxNextSeq(seq);
    setSandboxRequests((prev) => [...createdRecords, ...prev]);
    setSandboxHistory((prev) => ({ ...prev, ...createdHist }));
    if (createdLogs.length > 0) {
      setSandboxIntakeLogs((prev) => [...createdLogs, ...prev]);
    }
    if (publicCreatedRecords.length > 0) {
      setSandboxAutomationLogs((prev) => [
        {
          id: `alog-${Date.now()}`,
          connectorId: 'excel_import',
          connectorName: sourceLabel,
          provider: 'excel_import',
          event: 'bulk.import',
          status: 'sent',
          detail: `Imported & AI-scored ${publicCreatedRecords.length} team rows in Preview.`,
          requestDisplayId: publicCreatedRecords[0]?.displayId ?? null,
          createdAt: nowIso,
        },
        ...prev,
      ]);
    }
    showToast(`Imported ${createdRecords.length} request(s) (Preview).`);
    return {
      count: createdRecords.length,
      displayIds: createdRecords.map((r) => r.displayId),
    };
  };

  const importGoogleDoc = async (input: {
    docUrl: string;
    target: 'vision' | 'prd' | 'roadmap';
    ownerTeam: TeamName;
    prdCode?: string;
    titleOverride?: string;
  }) => {
    if (isLive) {
      const res = await api.importGoogleDoc(input);
      showToast(`Imported "${res.title}" from Google Docs.`);
      return res;
    }
    const nowIso = new Date().toISOString();
    const title = input.titleOverride?.trim() || 'Imported Google Doc Spec';
    if (input.target === 'vision') {
      setSandboxVision((prev) => ({
        ...prev,
        documentTitle: title,
        documentContent: `# ${title}\n\nImported from Google Docs in Preview mode.\nSource: ${input.docUrl}`,
        externalDocUrl: input.docUrl,
        updatedAt: nowIso,
        updatedBy: persona.displayName,
      }));
    } else if (input.target === 'prd') {
      setSandboxPrds((prev) => [
        {
          id: `prd-${Date.now()}`,
          code: input.prdCode || 'SPEC-GDOC',
          title,
          ownerTeam: input.ownerTeam,
          status: 'Draft',
          summary: `Imported from Google Doc (${input.docUrl})`,
          content: `# ${title}\n\nImported cleanly from Google Docs in Preview mode.\nSource: ${input.docUrl}`,
          externalUrl: input.docUrl,
          linkedRequestIds: [],
          updatedAt: nowIso,
          updatedBy: persona.displayName,
        },
        ...prev,
      ]);
    } else {
      setSandboxRoadmap((prev) => [
        {
          id: `rm-${Date.now()}`,
          code: 'GD-01',
          title,
          quarter: 'Q1 2027',
          pillar: 'Core Operations',
          ownerTeam: input.ownerTeam,
          status: 'Planned',
          description: `Imported from ${input.docUrl}`,
          sourceDoc: `Google Doc: ${title}`,
          linkedRequestIds: [],
          updatedAt: nowIso,
        },
        ...prev,
      ]);
    }
    setSandboxAutomationLogs((prev) => [
      {
        id: `alog-${Date.now()}`,
        connectorId: 'google_docs_import',
        connectorName: title,
        provider: 'google_docs_import',
        event: `gdoc.import.${input.target}`,
        status: 'sent',
        detail: `Simulated Google Doc import into ${input.target} (Preview).`,
        requestDisplayId: null,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    showToast(`Imported Google Doc into ${input.target} (Preview).`);
    return { ok: true, target: input.target, title, chars: 120 };
  };

  const runAutomationSweep = async () => {
    if (isLive) {
      const res = await api.runAutomationSweep();
      showToast(res.summary);
      return res;
    }
    // C1 Confidentiality parity: exclude restricted requests from broadcast digests
    const open = sandboxRequests.filter(
      (r) => isOpenStatus(r.status) && r.visibility !== 'restricted'
    );
    const stale = open.filter((r) => computeNeedsUpdate(r).needed);
    const pendingUnits = Array.from(
      new Set(
        open.flatMap((r) =>
          r.impactedUnits.filter((u) => u.status === 'pending').map((u) => u.unit)
        )
      )
    );
    const summary = `${stale.length} open request(s) need timing updates. Pending Unit checks: ${pendingUnits.join(', ') || 'None'}.`;
    const nowIso = new Date().toISOString();
    setSandboxAutomationLogs((prev) => [
      {
        id: `alog-${Date.now()}`,
        connectorId: 'scheduled_sweep',
        connectorName: 'Weekly Timing & Unit Check',
        provider: 'scheduled_sweep',
        event: 'digest.stale_requests',
        status: 'sent',
        detail: summary,
        requestDisplayId: stale[0]?.displayId ?? null,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    showToast(`Weekly check complete: ${stale.length} item(s) need an update.`);
    return {
      openCount: open.length,
      staleCount: stale.length,
      pendingUnits,
      summary,
    };
  };

  const analyzeReportedIssues = useCallback(
    async (input: {
      env: IssuesEnvironment;
      days: number;
      limit?: number;
      includeStorageAudit?: boolean;
    }): Promise<IssuesAnalysisReport> => {
      if (!canViewFieldIssues) {
        throw new Error(
          'Access denied: Field Issues is restricted to Admins or team members granted access.'
        );
      }
      if (isLive) {
        return api.analyzeReportedIssues(input);
      }
      return buildSandboxIssuesReport(input.env, input.days);
    },
    [canViewFieldIssues, isLive]
  );

  const signOutUser = async () => {
    if (firebaseAuth) {
      await signOut(firebaseAuth);
      showToast(
        IS_STAGING
          ? 'Signed out — switched to Staging Preview.'
          : 'Signed out successfully.'
      );
    }
  };

  return {
    authReady,
    isLive,
    portalEnv: PORTAL_ENV,
    isStaging: IS_STAGING,
    persona,
    isAdmin,
    isSuperAdmin,
    canViewVision,
    canViewProductHub,
    canViewFieldIssues,
    canViewAiTools,
    canPromoteFieldIssues,
    canExportData,
    sandboxRole,
    setSandboxRole: handleSetSandboxRole,
    stagingDummyAccount,
    stagingDummyHydrated,
    signInStagingDummy,
    signInStagingDummyByEmail,
    signOutStagingDummy,
    sandboxHistory,
    sandboxAttachments,
    requests,
    liveRequestsLoaded,
    hasLiveVision,
    vision,
    prds,
    roadmap,
    framework,
    notifications,
    intakeLogs,
    users,
    roleInvites,
    primarySuperAdminEmail,
    superAdminEmails,
    intakeSettings,
    aiSettings,
    connectors,
    automationLogs,
    errorBanner,
    toast,
    showToast,
    reportError,
    clearError,
    createRequest,
    updateRequest,
    declineRequest,
    withdrawRequest,
    toggleWatch,
    respondUnitImpact,
    rescoreRequest,
    updateVision,
    upsertPrd,
    ingestRoadmap,
    updateFramework,
    markNotificationsRead,
    setUserRole,
    deleteRoleInvite,
    configureIntake,
    seedData,
    configureAiSettings,
    upsertConnector,
    deleteConnector,
    testConnector,
    bulkImportRequests,
    importGoogleDoc,
    runAutomationSweep,
    analyzeReportedIssues,
    signOutUser,
  };
}
