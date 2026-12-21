'use client';

import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  PORTAL_PERMISSION_META,
  PORTAL_PERMISSIONS,
  ROLE_LABELS,
  TEAMS,
  USER_ROLES,
  type PortalPermission,
  type TeamName,
  type UserProfile,
  type UserRole,
} from '@/domain/types';
import { extractErrorMessage } from '@/lib/api';

interface AdminUsersTabProps {
  users: UserProfile[];
  isSuperAdmin: boolean;
  isLive: boolean;
  onAssignRole: (
    email: string,
    role: UserRole,
    unit: TeamName | null,
    permissions: PortalPermission[]
  ) => Promise<void>;
  onSeedData: (mode: 'seed' | 'reset') => Promise<void>;
}

export function AdminUsersTab({
  users,
  isSuperAdmin,
  isLive,
  onAssignRole,
  onSeedData,
}: AdminUsersTabProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('unit_lead');
  const [unit, setUnit] = useState<TeamName>('Finance');
  const [permissions, setPermissions] = useState<PortalPermission[]>([
    'view_vision',
    'export_data',
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedRoleNote, setLoadedRoleNote] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const isSelectedRoleAdmin = role === 'admin' || role === 'super_admin';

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
    setSaving(true);
    try {
      await onAssignRole(
        email.trim().toLowerCase(),
        role,
        role === 'unit_lead' ? unit : null,
        isSelectedRoleAdmin ? [...PORTAL_PERMISSIONS] : permissions
      );
      setEmail('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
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

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Role Assignment */}
        <div className="min-w-0 space-y-4 rounded-3xl surface-card p-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <UserPlus className="h-3.5 w-3.5" />
              Team Roles &amp; Access
            </div>
            <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              Assign Portal Roles &amp; Unit Leads
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Super Admins assign Employee, Unit Lead, Product Admin, and Super
              Admin permissions without affecting access to other TreeSyt
              apps. Access reductions take effect immediately.
            </p>
          </div>

          {isSuperAdmin ? (
            <form onSubmit={handleAssign} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  User Email (must have signed in once)
                </label>
                <input
                  ref={emailInputRef}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colleague@vitara.ag"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                {loadedRoleNote && (
                  <p className="mt-1 text-[11px] font-medium text-[var(--accent)]">
                    {loadedRoleNote}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Portal Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                {role === 'unit_lead' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Assigned Unit
                    </label>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value as TeamName)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      {TEAMS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Portal Section Permissions
                  </span>
                  {isSelectedRoleAdmin && (
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-accent">
                      Admins see all modules
                    </span>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PORTAL_PERMISSIONS.map((perm) => {
                    const meta = PORTAL_PERMISSION_META[perm];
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
                className="rounded-full bg-[var(--pill-active-bg)] px-5 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving access...' : 'Save Role & Permissions'}
              </button>
            </form>
          ) : (
            <div className="rounded-2xl p-3.5 text-xs badge-warning">
              Only Super Admins (
              <span className="font-mono-tabular font-semibold">
                mohammedyussif@vitara.ag
              </span>
              ) can assign or revoke user roles.
            </div>
          )}

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Role Capabilities
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
              <li>
                <strong className="text-[var(--text-primary)]">Employee:</strong>{' '}
                Submit requests, watch items, withdraw own open requests.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Unit Lead:
                </strong>{' '}
                Receive impact alerts and confirm/flag requests affecting their
                unit.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Product Admin:
                </strong>{' '}
                Update status/timing/reasons, manage Vision, PRDs, Roadmap &amp;
                Framework.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Super Admin:
                </strong>{' '}
                Full Admin access + user role assignments, tool connections
                &amp; starter data.
              </li>
            </ul>
          </div>
        </div>

        {/* Security & Data Controls */}
        <div className="min-w-0 space-y-5">
          <div className="space-y-3 rounded-3xl surface-card p-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <ShieldCheck className="h-4 w-4" />
              Hardened Isolation &amp; Security Posture
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    Protected Updates:
                  </strong>{' '}
                  Every change is checked by the server and permanently recorded
                  in request history.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    Separate Workspace:
                  </strong>{' '}
                  VitaraRequestPortal records are stored separately from all
                  other TreeSyt apps so nothing else is affected.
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
                    {isLive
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
                      Restore Default Examples
                    </button>
                  )}
                </div>

                {confirmReset && (
                  <div className="rounded-2xl p-3.5 text-xs badge-danger space-y-2.5">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Confirm reset: this restores the starter sample
                        requests, Vision, Product Specs, Roadmap items, and
                        Decision Framework back to defaults.
                      </span>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={() => void handleSeed('reset')}
                        className="rounded-full bg-[#b4232c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#991b26] disabled:opacity-50 cursor-pointer"
                      >
                        {seeding ? 'Restoring...' : 'Yes, Restore Defaults'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-3xl surface-card p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Portal User Directory ({users.length})
            </h3>
            <div className="mt-3 space-y-2">
              {users.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Sign in as Super Admin to view synced portal profiles.
                </p>
              ) : (
                users.map((u) => {
                  const isRowAdmin =
                    u.role === 'admin' || u.role === 'super_admin';
                  const rowPerms = u.permissions ?? [];
                  return (
                    <div
                      key={u.uid}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {u.displayName}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Updated{' '}
                            {new Date(u.updatedAt).toLocaleDateString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {u.unit && (
                            <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              {u.unit}
                            </span>
                          )}
                          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold badge-accent">
                            {ROLE_LABELS[u.role]}
                          </span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setRole(u.role);
                                if (u.unit) setUnit(u.unit);
                                setPermissions(
                                  isRowAdmin ? [...PORTAL_PERMISSIONS] : rowPerms
                                );
                                setLoadedRoleNote(
                                  `Loaded template from ${u.displayName} — enter the team member's email above to apply.`
                                );
                                emailInputRef.current?.focus();
                              }}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
                            >
                              Load role
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {isRowAdmin ? (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                            All portal modules &amp; admin controls
                          </span>
                        ) : rowPerms.length === 0 ? (
                          <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                            Core Requests &amp; Notifications only
                          </span>
                        ) : (
                          rowPerms.map((p) => (
                            <span
                              key={p}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                            >
                              {PORTAL_PERMISSION_META[p]?.label ?? p}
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
