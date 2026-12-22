import type { PortalLang } from './i18n';
import { resolveReviewDate } from './reviewDate';
import type { NeedsUpdateInfo, RequestRecord, RequestStatus } from './types';

const TERMINAL_SET = new Set<RequestStatus>(['Done', 'Declined', 'Withdrawn']);
const NEEDS_TIMING_OR_REVIEW_SET = new Set<RequestStatus>([
  'Submitted',
  'Under review',
  'Backlog',
  'Planned',
  'In progress',
]);

/**
 * Formats a Date into UTC YYYY-MM-DD so staleness comparisons are deterministic
 * across timezones and match ISO date inputs.
 */
export function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Determines whether an open request requires a Product-team timing or status update:
 * - Terminal requests (Done, Declined, Withdrawn) never require updates.
 * - Provisional or committed timing whose end date has strictly passed triggers an update flag.
 * - "Not estimated" items whose next review date has passed trigger an update flag. Free-text review
 *   labels on older records ("January planning cycle") are dated from when they were last updated.
 * - Open items marked "Not estimated" with no next review at all trigger an update flag.
 */
export function computeNeedsUpdate(
  req: Pick<
    RequestRecord,
    'status' | 'timingType' | 'timingEndDate' | 'nextReview'
  > &
    Partial<Pick<RequestRecord, 'nextReviewDate' | 'latestUpdateAt'>>,
  now: Date = new Date(),
  lang: PortalLang = 'en'
): NeedsUpdateInfo {
  if (TERMINAL_SET.has(req.status)) {
    return { needed: false, reason: null };
  }

  const todayUtc = toUtcDateString(now);

  if (
    req.timingType !== 'not_estimated' &&
    req.timingEndDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(req.timingEndDate) &&
    req.timingEndDate < todayUtc
  ) {
    if (lang === 'fr') {
      return {
        needed: true,
        reason:
          req.timingType === 'committed'
            ? 'La date de livraison confirmée est dépassée. L’équipe produit doit en confirmer une nouvelle.'
            : 'L’estimation est dépassée. L’équipe produit doit confirmer un nouveau délai.',
      };
    }
    return {
      needed: true,
      reason:
        req.timingType === 'committed'
          ? 'The committed delivery date has passed. The product team should confirm a new one.'
          : 'The estimate has passed. The product team should confirm a new one.',
    };
  }

  if (req.timingType === 'not_estimated') {
    const trimmedReview = req.nextReview?.trim() ?? '';
    const reviewDate = trimmedReview
      ? resolveReviewDate(
          trimmedReview,
          req.nextReviewDate,
          req.latestUpdateAt ? new Date(req.latestUpdateAt) : null
        )
      : null;
    if (reviewDate && reviewDate < todayUtc) {
      return {
        needed: true,
        reason:
          lang === 'fr'
            ? 'La date de prochaine revue est dépassée. L’équipe produit doit publier une mise à jour.'
            : 'The next review date has passed. The product team should publish an update.',
      };
    }

    if (!trimmedReview && NEEDS_TIMING_OR_REVIEW_SET.has(req.status)) {
      return {
        needed: true,
        reason:
          lang === 'fr'
            ? 'Aucune estimation ni prochaine date de revue définie.'
            : 'No estimate or next review date yet.',
      };
    }
  }

  return { needed: false, reason: null };
}

export function isOpenStatus(status: RequestStatus): boolean {
  return !TERMINAL_SET.has(status);
}
