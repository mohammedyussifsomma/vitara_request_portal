'use client';

import { useState } from 'react';
import { Database, Lock, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import {
  ROLE_LABELS,
  TEAMS,
  USER_ROLES,
  type TeamName,
  type UserProfile,
  type UserRole,
} from '@/domain/types';
import { extractErrorMessage } from '@/lib/api';

interface AdminUsersTabProps {
  users: UserProfile[];
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isLive: boolean;
  onAssignRole: (
    email: string,
    role: UserRole,
    unit: TeamName | null
  ) => Promise<void>;
  onSeedData: (mode: 'seed' | 'reset') => Promise<void>;
}

export function AdminUsersTab({
  users,
  isAdmin,
  isSuperAdmin,
  isLive,
  onAssignRole,
  onSeedData,
}: AdminUsersTabProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('unit_lead');
  const [unit, setUnit] = useState<TeamName>('Finance');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onAssignRole(
        email.trim().toLowerCase(),
        role,
        role === 'unit_lead' ? unit : null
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
        <div className="rounded-2xl surface-card p-5 space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <UserPlus className="h-3.5 w-3.5" />
              RBAC Custom Claims (`rtRole` / `rtUnit`)
            </div>
            <h3 className="mt-1 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              Assign Portal Roles &amp; Unit Leads
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Super Admins assign Employee, Unit Lead, Product Admin, and Super Admin permissions without modifying claims from other TreeSyt apps.
            </p>
          </div>

          {isSuperAdmin ? (
            <form onSubmit={handleAssign} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  User Email (must have signed in once)
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colleague@vitara.ag"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Portal Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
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

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Updating claim...' : 'Assign Role'}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              Only Super Admins (`mohammedyussif@vitara.ag`) can assign or revoke user roles.
            </div>
          )}

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Role Capabilities
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
              <li><strong className="text-[var(--text-primary)]">Employee:</strong> Submit requests, watch items, withdraw own open requests.</li>
              <li><strong className="text-[var(--text-primary)]">Unit Lead:</strong> Receive impact alerts and confirm/flag requests affecting their unit.</li>
              <li><strong className="text-[var(--text-primary)]">Product Admin:</strong> Update status/timing/reasons, manage Vision, PRDs, Roadmap &amp; Framework.</li>
              <li><strong className="text-[var(--text-primary)]">Super Admin:</strong> Full Admin access + user role assignments &amp; Google Form webhook secrets.</li>
            </ul>
          </div>
        </div>

        {/* Security & Data Controls */}
        <div className="space-y-5">
          <div className="rounded-2xl surface-card p-5 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Hardened Isolation &amp; Security Posture
            </div>
            <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  <strong className="text-[var(--text-primary)]">Zero Direct Client Writes:</strong> Every collection in <code className="font-mono-tabular">request-tracker</code> denies client writes; all mutations run through Zod-validated Cloud Functions v2 (<code className="font-mono-tabular">vrp*</code>).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  <strong className="text-[var(--text-primary)]">100% Isolated Resources:</strong> Uses dedicated database <code className="font-mono-tabular">request-tracker</code>, hosting site <code className="font-mono-tabular">vitararequestportal</code>, and codebase <code className="font-mono-tabular">request-tracker</code>. Existing <code className="font-mono-tabular">(default)</code> rules, indexes, functions, and storage are untouched.
                </span>
              </li>
            </ul>

            {isAdmin && (
              <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => handleSeed('seed')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Database className="h-3.5 w-3.5" />
                  {isLive ? 'Seed Vitara Sample Data' : 'Load Sample Data'}
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => handleSeed('reset')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reset Seeded Records
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl surface-card p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Portal User Directory ({users.length})
            </h3>
            <div className="mt-3 space-y-2">
              {users.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Sign in as Super Admin to view synced portal profiles.
                </p>
              ) : (
                users.map((u) => (
                  <div
                    key={u.uid}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">
                        {u.displayName}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {u.uid}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {u.unit && (
                        <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {u.unit}
                        </span>
                      )}
                      <span className="rounded-full bg-[var(--accent)]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        {ROLE_LABELS[u.role]}
                      </span>
                    </div>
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
