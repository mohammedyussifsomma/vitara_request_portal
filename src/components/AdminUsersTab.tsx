'use client';

import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Crown,
  Database,
  Lock,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { translateRole, translateTeam } from '@/domain/i18n';
import {
  BOOTSTRAP_SUPER_ADMIN_EMAILS,
  PORTAL_PERMISSION_META,
  PORTAL_PERMISSIONS,
  PRIMARY_SUPER_ADMIN_EMAIL,
  TEAMS,
  USER_ROLES,
  type PortalPermission,
  type RoleInvite,
  type TeamName,
  type UserProfile,
  type UserRole,
} from '@/domain/types';
import {
  formatValidationError,
  setUserRoleSchema,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';

interface AdminUsersTabProps {
  users: UserProfile[];
  roleInvites: RoleInvite[];
  isSuperAdmin: boolean;
  isStaging: boolean;
  isLive: boolean;
  onAssignRole: (
    email: string,
    role: UserRole,
    unit: TeamName | null,
    permissions: PortalPermission[],
    displayName?: string | null
  ) => Promise<void>;
  onDeleteInvite: (inviteId: string) => Promise<void>;
  onSeedData: (mode: 'seed' | 'reset') => Promise<void>;
}

const PERMISSION_LABELS_FR: Record<
  PortalPermission,
  { label: string; description: string }
> = {
  view_vision: {
    label: 'Vision et priorités',
    description: 'Consulter la Vision d’entreprise et les priorités trimestrielles.',
  },
  view_product_hub: {
    label: 'Espace Produit',
    description: 'Consulter les Spécifications produit, la Feuille de route et les cycles.',
  },
  view_field_issues: {
    label: 'Incidents Terrain',
    description: 'Consulter les signalements mobiles TreeSyt, erreurs réseau et captures.',
  },
  view_ai_tools: {
    label: 'IA & Outils',
    description: 'Gérer l’assistant IA, les outils connectés, imports Excel/Docs et journaux.',
  },
  promote_field_issues: {
    label: 'Promouvoir incidents terrain',
    description: 'Transformer un incident TreeSyt mobile en demande suivie.',
  },
  export_data: {
    label: 'Exporter CSV / Excel',
    description: 'Télécharger des tableaux CSV et classeurs Excel à 4 feuilles.',
  },
};

export function AdminUsersTab({
  users,
  roleInvites,
  isSuperAdmin,
  isStaging,
  isLive,
  onAssignRole,
  onDeleteInvite,
  onSeedData,
}: AdminUsersTabProps) {
  const { lang, formatDate } = useLanguage();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('admin');
  const [unit, setUnit] = useState<TeamName>('Finance');
  const [permissions, setPermissions] = useState<PortalPermission[]>([
    ...PORTAL_PERMISSIONS,
  ]);
  const [stagingLiveConfirmed, setStagingLiveConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingInviteId, setDeletingInviteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedRoleNote, setLoadedRoleNote] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const isSelectedRoleAdmin = role === 'admin' || role === 'super_admin';
  const needsStagingAuthConfirm = isStaging && isLive;
  const isPrimaryTarget =
    email.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL;

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setLoadedRoleNote(null);
    if (nextRole === 'employee') {
      setPermissions([]);
    } else if (nextRole === 'unit_lead') {
      setPermissions(['view_vision', 'export_data']);
    } else {
      setPermissions([...PORTAL_PERMISSIONS]);
    }
  };

  const togglePermission = (perm: PortalPermission) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needsStagingAuthConfirm && !stagingLiveConfirmed) {
      setError(
        lang === 'fr'
          ? 'Veuillez confirmer la notice de partage des comptes avant de modifier un accès en direct.'
          : 'Please confirm the shared account notice before updating a live role from Staging.'
      );
      return;
    }
    const parsed = setUserRoleSchema.safeParse({
      email: email.trim().toLowerCase(),
      displayName: displayName.trim() || null,
      role,
      unit: role === 'unit_lead' ? unit : null,
      permissions: isSelectedRoleAdmin ? [...PORTAL_PERMISSIONS] : permissions,
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }
    setSaving(true);
    try {
      await onAssignRole(
        parsed.data.email,
        parsed.data.role,
        parsed.data.unit,
        parsed.data.permissions,
        parsed.data.displayName ?? null
      );
      setEmail('');
      setDisplayName('');
      setLoadedRoleNote(null);
      setStagingLiveConfirmed(false);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = async (inviteId: string) => {
    setDeletingInviteId(inviteId);
    setError(null);
    try {
      await onDeleteInvite(inviteId);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setDeletingInviteId(null);
    }
  };

  const handleSeed = async (mode: 'seed' | 'reset') => {
    setSeeding(true);
    setError(null);
    try {
      await onSeedData(mode);
      setConfirmReset(false);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const loadIntoForm = (target: {
    email?: string | null;
    displayName?: string;
    role: UserRole;
    unit: TeamName | null;
    permissions?: PortalPermission[];
  }) => {
    const isRowAdmin =
      target.role === 'admin' || target.role === 'super_admin';
    setEmail(target.email ?? '');
    setDisplayName(target.displayName ?? '');
    setRole(target.role);
    if (target.unit) setUnit(target.unit);
    setPermissions(
      isRowAdmin ? [...PORTAL_PERMISSIONS] : target.permissions ?? []
    );
    setLoadedRoleNote(
      target.email
        ? lang === 'fr'
          ? `Modification de ${target.displayName || target.email}`
          : `Editing ${target.displayName || target.email}`
        : lang === 'fr'
          ? `Modèle chargé depuis ${target.displayName} — saisissez l’e-mail ci-dessus pour appliquer.`
          : `Loaded template from ${target.displayName} — enter the team member's email above to apply.`
    );
    emailInputRef.current?.focus();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Role Assignment & Pre-Sign-In Invites */}
        <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <UserPlus className="h-3.5 w-3.5" />
              {lang === 'fr'
                ? 'Rôles, Admins et Invitations'
                : 'Team Roles, Admins & Invites'}
            </div>
            <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              {lang === 'fr'
                ? 'Ajouter des Admins, Chefs d’unité et rôles'
                : 'Add Admins, Unit Leads & Custom Roles'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {lang === 'fr'
                ? 'Les Super Admins peuvent attribuer ou pré-attribuer un rôle par e-mail, même avant la première connexion du membre. Le rôle s’applique automatiquement dès la première connexion.'
                : 'Super Admins can assign or pre-assign Employee, Unit Lead, Product Admin, and Super Admin access by email — even before someone signs in for the first time.'}
            </p>
          </div>

          {/* Bootstrap Super Admins Summary */}
          <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
              <Crown className="h-3.5 w-3.5" />
              {lang === 'fr'
                ? 'Super Admins Vitara configurés'
                : 'Configured Vitara Super Admins'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BOOTSTRAP_SUPER_ADMIN_EMAILS.map((saEmail) => {
                const isPrimary = saEmail === PRIMARY_SUPER_ADMIN_EMAIL;
                return (
                  <span
                    key={saEmail}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[var(--text-primary)]"
                  >
                    {saEmail}
                    {isPrimary && (
                      <span className="rounded-full bg-[var(--pill-active-bg)] px-1.5 py-0.2 text-[9px] text-[var(--pill-active-text)]">
                        {lang === 'fr' ? 'Principal' : 'Primary'}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          {isSuperAdmin ? (
            <form onSubmit={handleAssign} className="space-y-3">
              {needsStagingAuthConfirm && (
                <div className="rounded-2xl p-3.5 text-xs badge-warning space-y-2">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {lang === 'fr'
                        ? 'Attention Staging : les comptes de connexion Vitara sont partagés entre Staging et Production. Modifier le rôle d’un compte réel ici met également à jour son rôle en Production.'
                        : 'Staging Notice: Live Vitara sign-in accounts are shared between Staging and Production. Updating a live account role here also applies in Production.'}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stagingLiveConfirmed}
                      onChange={(e) =>
                        setStagingLiveConfirmed(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                    />
                    <span>
                      {lang === 'fr'
                        ? 'Je comprends et je souhaite appliquer cette modification de rôle'
                        : 'I understand and want to apply this role update'}
                    </span>
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    {lang === 'fr'
                      ? 'E-mail du membre (existant ou invité) *'
                      : 'Member Email (existing or pre-sign-in) *'}
                  </label>
                  <input
                    ref={emailInputRef}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmail(val);
                      if (
                        val.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL
                      ) {
                        setRole('super_admin');
                        setPermissions([...PORTAL_PERMISSIONS]);
                      }
                    }}
                    placeholder="colleague@vitara.ag"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    {lang === 'fr'
                      ? 'Nom complet (optionnel)'
                      : 'Display Name (optional)'}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={lang === 'fr' ? 'ex. Aminata Diallo' : 'e.g., Aminata Diallo'}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>

              {loadedRoleNote && (
                <p className="text-[11px] font-medium text-[var(--accent)]">
                  {loadedRoleNote}
                </p>
              )}

              {isPrimaryTarget && (
                <div className="rounded-xl px-3 py-2 text-[11px] badge-accent">
                  {lang === 'fr'
                    ? `${PRIMARY_SUPER_ADMIN_EMAIL} est le Super Admin principal protégé et ne peut pas être rétrogradé.`
                    : `${PRIMARY_SUPER_ADMIN_EMAIL} is the protected Primary Super Admin and cannot be demoted.`}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    {lang === 'fr' ? 'Rôle sur le portail' : 'Portal Role'}
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {USER_ROLES.map((r) => (
                      <option
                        key={r}
                        value={r}
                        disabled={isPrimaryTarget && r !== 'super_admin'}
                      >
                        {translateRole(r, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                {role === 'unit_lead' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      {lang === 'fr' ? 'Unité assignée' : 'Assigned Unit'}
                    </label>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value as TeamName)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      {TEAMS.map((t) => (
                        <option key={t} value={t}>
                          {translateTeam(t, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Permissions par section du portail'
                      : 'Portal Section Permissions'}
                  </span>
                  {isSelectedRoleAdmin && (
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-accent">
                      {lang === 'fr'
                        ? 'Les Admins voient tous les modules'
                        : 'Admins see all modules'}
                    </span>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PORTAL_PERMISSIONS.map((perm) => {
                    const meta =
                      lang === 'fr'
                        ? PERMISSION_LABELS_FR[perm]
                        : PORTAL_PERMISSION_META[perm];
                    const checked =
                      isSelectedRoleAdmin || permissions.includes(perm);
                    return (
                      <label
                        key={perm}
                        className={`flex items-start gap-2 rounded-xl border p-2 text-[11px] ${
                          isSelectedRoleAdmin
                            ? 'border-[var(--border-subtle)] opacity-75'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isSelectedRoleAdmin}
                          checked={checked}
                          onChange={() => togglePermission(perm)}
                          className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--accent)]"
                        />
                        <span className="min-w-0">
                          <span className="block font-semibold text-[var(--text-primary)]">
                            {meta.label}
                          </span>
                          <span className="block text-[10px] text-[var(--text-muted)]">
                            {meta.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 btn-tactile cursor-pointer"
              >
                {saving
                  ? lang === 'fr'
                    ? 'Enregistrement...'
                    : 'Saving access...'
                  : lang === 'fr'
                    ? 'Enregistrer le rôle / Pré-inviter'
                    : 'Save Role or Pre-Assign Invite'}
              </button>
            </form>
          ) : (
            <div className="rounded-2xl p-3.5 text-xs badge-warning">
              {lang === 'fr' ? (
                <>
                  Seuls les Super Admins (
                  <span className="font-mono-tabular font-semibold">
                    {PRIMARY_SUPER_ADMIN_EMAIL}
                  </span>
                  ) peuvent attribuer ou modifier les rôles.
                </>
              ) : (
                <>
                  Only Super Admins (
                  <span className="font-mono-tabular font-semibold">
                    {PRIMARY_SUPER_ADMIN_EMAIL}
                  </span>
                  ) can assign or revoke user roles.
                </>
              )}
            </div>
          )}

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {lang === 'fr' ? 'Capacités par rôle' : 'Role Capabilities'}
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
              <li>
                <strong className="text-[var(--text-primary)]">
                  {translateRole('employee', lang)}:
                </strong>{' '}
                {lang === 'fr'
                  ? 'Soumettre des demandes, suivre les évolutions, retirer ses propres demandes ouvertes.'
                  : 'Submit requests, watch items, withdraw own open requests.'}
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  {translateRole('unit_lead', lang)}:
                </strong>{' '}
                {lang === 'fr'
                  ? 'Recevoir les alertes d’impact et valider ou signaler les demandes touchant son unité.'
                  : 'Receive impact alerts and confirm/flag requests affecting their unit.'}
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  {translateRole('admin', lang)}:
                </strong>{' '}
                {lang === 'fr'
                  ? 'Mettre à jour statuts/délais/raisons, gérer la Vision, les Spécifications produit, la Feuille de route et la Matrice.'
                  : 'Update status/timing/reasons, manage Vision, Product Specs, Roadmap & Framework.'}
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  {translateRole('super_admin', lang)}:
                </strong>{' '}
                {lang === 'fr'
                  ? 'Accès complet + gestion des admins, invitations pré-connexion, outils connectés et données de départ.'
                  : 'Full Admin access + add/manage admins, pre-sign-in role invites, connected tools & starter data.'}
              </li>
            </ul>
          </div>
        </div>

        {/* Right Column: Pending Invites + Security & Data Controls + Directory */}
        <div className="min-w-0 space-y-5">
          {/* Pending Pre-Assigned Invites */}
          {isSuperAdmin && (
            <div className="rounded-3xl surface-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <Clock className="h-3.5 w-3.5" />
                  {lang === 'fr'
                    ? `Rôles pré-attribués en attente (${roleInvites.length})`
                    : `Pending Pre-Assigned Roles (${roleInvites.length})`}
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'Ces accès s’appliquent automatiquement dès que la personne se connecte pour la première fois.'
                  : 'These roles activate automatically the moment the invited person signs in for the first time.'}
              </p>

              {roleInvites.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Aucune invitation en attente. Saisissez un e-mail dans le formulaire à gauche pour pré-ajouter un Admin ou Chef d’unité.'
                    : 'No pending invites. Enter any email in the form on the left to pre-add an Admin, Super Admin, or Unit Lead before first sign-in.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {roleInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {inv.displayName || inv.email}
                          </div>
                          <div className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                            {inv.email} · {formatDate(inv.updatedAt)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {inv.unit && (
                            <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              {translateTeam(inv.unit, lang)}
                            </span>
                          )}
                          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold badge-warning">
                            {translateRole(inv.role, lang)}
                          </span>
                          <button
                            type="button"
                            onClick={() => loadIntoForm(inv)}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            {lang === 'fr' ? 'Modifier' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingInviteId === inv.id}
                            onClick={() => void handleDeleteInvite(inv.id)}
                            aria-label={
                              lang === 'fr'
                                ? `Retirer l’invitation en attente pour ${inv.email}`
                                : `Remove pending invite for ${inv.email}`
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-danger-text)] hover:border-[var(--status-danger-border)] disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                            {lang === 'fr' ? 'Retirer' : 'Remove'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Security & Data Controls */}
          <div className="space-y-3 rounded-3xl surface-card p-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <ShieldCheck className="h-4 w-4" />
              {lang === 'fr'
                ? 'Sécurité et isolement de l’espace'
                : 'Workspace Isolation & Security'}
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Mises à jour protégées :'
                      : 'Protected Updates:'}
                  </strong>{' '}
                  {lang === 'fr'
                    ? 'Chaque modification est vérifiée côté serveur et conservée de façon permanente dans l’historique.'
                    : 'Every change is checked by the server and permanently recorded in request history.'}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    {lang === 'fr'
                      ? 'Espace séparé :'
                      : 'Separate Workspace:'}
                  </strong>{' '}
                  {lang === 'fr'
                    ? 'Les données du portail sont isolées de toutes les autres applications TreeSyt.'
                    : 'VitaraRequestPortal records are stored separately from all other TreeSyt apps so nothing else is affected.'}
                </span>
              </li>
            </ul>

            {isSuperAdmin && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeed('seed')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5" />
                    {lang === 'fr'
                      ? isLive
                        ? 'Ajouter des exemples de départ'
                        : 'Charger les données d’exemple'
                      : isLive
                        ? 'Add Starter Examples'
                        : 'Load Sample Data'}
                  </button>
                  {!confirmReset && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {lang === 'fr'
                        ? 'Restaurer les exemples par défaut'
                        : 'Restore Default Examples'}
                    </button>
                  )}
                </div>

                {confirmReset && (
                  <div className="rounded-2xl p-3.5 text-xs badge-danger space-y-2.5">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {lang === 'fr'
                          ? 'Confirmer la réinitialisation : cela restaure les demandes d’exemple, la Vision, les Spécifications produit, la Feuille de route et la Matrice de décision.'
                          : 'Confirm reset: this restores the starter sample requests, Vision, Product Specs, Roadmap items, and Decision Framework back to defaults.'}
                      </span>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                      >
                        {lang === 'fr' ? 'Annuler' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={() => void handleSeed('reset')}
                        className="rounded-full bg-[#b4232c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#991b26] disabled:opacity-50 cursor-pointer"
                      >
                        {seeding
                          ? lang === 'fr'
                            ? 'Restauration...'
                            : 'Restoring...'
                          : lang === 'fr'
                            ? 'Oui, restaurer'
                            : 'Yes, Restore Defaults'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Active User Directory */}
          <div className="rounded-3xl surface-card p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {lang === 'fr'
                ? `Annuaire des utilisateurs (${users.length})`
                : `Portal User Directory (${users.length})`}
            </h3>
            <div className="mt-3 space-y-2">
              {users.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {lang === 'fr'
                    ? 'Connectez-vous en Super Admin pour voir les profils synchronisés.'
                    : 'Sign in as Super Admin to view synced portal profiles.'}
                </p>
              ) : (
                users.map((u) => {
                  const isRowAdmin =
                    u.role === 'admin' || u.role === 'super_admin';
                  const rowPerms = u.permissions ?? [];
                  const isPrimaryUser =
                    u.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL;
                  return (
                    <div
                      key={u.uid}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                            <span>{u.displayName}</span>
                            {isPrimaryUser && (
                              <span className="rounded-full bg-[var(--pill-active-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pill-active-text)]">
                                {lang === 'fr' ? 'Super Admin principal' : 'Primary Super Admin'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {u.email && (
                              <span className="font-mono-tabular">
                                {u.email} ·{' '}
                              </span>
                            )}
                            {lang === 'fr' ? 'Mis à jour le' : 'Updated'}{' '}
                            {formatDate(u.updatedAt)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {u.unit && (
                            <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              {translateTeam(u.unit, lang)}
                            </span>
                          )}
                          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold badge-accent">
                            {translateRole(u.role, lang)}
                          </span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => loadIntoForm(u)}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
                            >
                              <Pencil className="h-2.5 w-2.5" />
                              {lang === 'fr' ? 'Modifier' : 'Edit'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {isRowAdmin ? (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                            {lang === 'fr'
                              ? 'Tous les modules et contrôles admin'
                              : 'All portal modules & admin controls'}
                          </span>
                        ) : rowPerms.length === 0 ? (
                          <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                            {lang === 'fr'
                              ? 'Demandes et Notifications uniquement'
                              : 'Core Requests & Notifications only'}
                          </span>
                        ) : (
                          rowPerms.map((p) => (
                            <span
                              key={p}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                            >
                              {(lang === 'fr'
                                ? PERMISSION_LABELS_FR[p]?.label
                                : PORTAL_PERMISSION_META[p]?.label) ?? p}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
