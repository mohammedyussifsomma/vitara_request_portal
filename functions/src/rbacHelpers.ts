import type { UserRole } from './schemas';

export const PRIMARY_SUPER_ADMIN_EMAIL = 'mohammedyussif@vitara.ag';

export function hasExplicitPortalClaim(
  claims: Record<string, unknown> | undefined
): boolean {
  if (claims?.rtInvited === true) return true;
  const raw = claims?.rtRole;
  return (
    typeof raw === 'string' &&
    (raw === 'unit_lead' || raw === 'admin' || raw === 'super_admin')
  );
}

/**
 * N2: Primary Super Admin is always enforced as super_admin.
 * Secondary bootstrap Super Admins are ONLY promoted on first-time sync
 * (when they do not yet have an explicit rtRole claim), so demoting them
 * later is respected and not silently overwritten on next sign-in.
 */
export function shouldBootstrapPromoteSuperAdmin(
  email: string | null,
  bootstrapEmails: ReadonlySet<string>,
  authClaims: Record<string, unknown> | undefined,
  effectiveRole: UserRole
): boolean {
  if (!email || effectiveRole === 'super_admin') return false;
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL) return true;
  const isBootstrap = bootstrapEmails.has(cleanEmail);
  const hasAssignedRoleClaim =
    Boolean(authClaims) &&
    'rtRole' in (authClaims ?? {}) &&
    typeof authClaims?.rtRole === 'string';
  return isBootstrap && !hasAssignedRoleClaim;
}

/**
 * F2: Authorizes whether a watcher UID may receive notifications or remain
 * subscribed on a restricted request.
 */
export function isWatcherAuthorizedForRestricted(
  uid: string,
  requesterUid: string,
  impactedUnitNames: readonly string[],
  profile: { role?: unknown; unit?: unknown } | null | undefined
): boolean {
  if (!uid) return false;
  if (uid === requesterUid) return true;
  const role = typeof profile?.role === 'string' ? profile.role : 'employee';
  if (role === 'admin' || role === 'super_admin') return true;
  if (
    role === 'unit_lead' &&
    typeof profile?.unit === 'string' &&
    impactedUnitNames.includes(profile.unit)
  ) {
    return true;
  }
  return false;
}

const ALLOWED_ORG_EMAIL_REGEX = /^[^@\s]+@(vitara\.ag|sommalife\.com)$/i;

/**
 * Only bind Google Form webhook requesterUid / watchers to an active,
 * email-verified Firebase Auth user who is an authorized portal user.
 */
export function canBindWebhookRequester(
  userRecord:
    | {
        disabled?: boolean;
        emailVerified?: boolean;
        email?: string | null;
        customClaims?: Record<string, unknown>;
      }
    | null
    | undefined
): boolean {
  if (!userRecord) return false;
  if (userRecord.disabled === true) return false;
  if (userRecord.emailVerified !== true) return false;
  const email =
    typeof userRecord.email === 'string'
      ? userRecord.email.trim().toLowerCase()
      : null;
  const isOrg = email !== null && ALLOWED_ORG_EMAIL_REGEX.test(email);
  return isOrg || hasExplicitPortalClaim(userRecord.customClaims);
}
