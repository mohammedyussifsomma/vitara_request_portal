/**
 * Review-date helpers shared by the client and Cloud Functions.
 *
 * Keep src/domain/reviewDate.ts and functions/src/reviewDate.ts byte-identical
 * (enforced by reviewDate.test.ts): the functions package cannot import from src/.
 *
 * "Next review" is a human label ("January planning cycle"). Every open request
 * also needs a real calendar date behind it, otherwise a missed review is invisible.
 */

export const DEFAULT_NEXT_REVIEW_LABEL = 'Next weekly triage';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;
const TRIAGE_WEEKDAY = 4; // Thursday
const UNDATED_REVIEW_GRACE_DAYS = 30;

const MONTHS: string[][] = [
  ['january', 'jan', 'janvier', 'janv'],
  ['february', 'feb', 'fevrier', 'fevr'],
  ['march', 'mar', 'mars'],
  ['april', 'apr', 'avril', 'avr'],
  ['may', 'mai'],
  ['june', 'jun', 'juin'],
  ['july', 'jul', 'juillet', 'juil'],
  ['august', 'aug', 'aout'],
  ['september', 'sept', 'sep', 'septembre'],
  ['october', 'oct', 'octobre'],
  ['november', 'nov', 'novembre'],
  ['december', 'dec', 'decembre'],
];

const MONTH_INDEX = new Map<string, number>(
  MONTHS.flatMap((names, i) => names.map((n) => [n, i] as [string, number]))
);
const MONTH_PATTERN = [...MONTH_INDEX.keys()]
  .sort((a, b) => b.length - a.length)
  .join('|');

const DAY_MONTH = new RegExp(
  `\\b(\\d{1,2})(?:er|st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\b\\.?(?:\\s+(\\d{4}))?`
);
const MONTH_DAY = new RegExp(
  `\\b(${MONTH_PATTERN})\\b\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`
);
// "may" and "mar" are ordinary words or weekday abbreviations, so they only
// count as a month here when a year or a planning word follows.
const MONTH_ONLY = new RegExp(
  `\\b(?!(?:may|mar)\\b(?!\\s+(?:\\d{4}|planning|cycle|review)))(${MONTH_PATTERN})\\b\\.?(?:\\s+(\\d{4}))?`
);
const QUARTER = /\b[qt]([1-4])\b(?:\s+(\d{4}))?/;
const WEEKLY = /\b(week|weekly|triage|hebdomadaire|semaine|tri)\b/;

function toIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Date of the next weekly triage (Thursday), always strictly after `now`. */
export function nextWeeklyTriageDate(now: Date = new Date()): string {
  const today = startOfUtcDay(now);
  const ahead = (TRIAGE_WEEKDAY - new Date(today).getUTCDay() + 7) % 7 || 7;
  return toIsoDate(today + ahead * DAY_MS);
}

function isValidCalendarDate(iso: string): boolean {
  if (!ISO_DATE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function validUtcDayMs(
  year: number,
  month: number,
  day: number
): number | null {
  if (day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month, day);
  const dt = new Date(ms);
  return dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month &&
    dt.getUTCDate() === day
    ? ms
    : null;
}

/** Uses the stated year, or else the first valid occurrence on or after the anchor. */
function resolveYear(
  buildMs: (year: number) => number | null,
  statedYear: string | undefined,
  anchorDay: number | null
): string | null {
  if (statedYear) {
    const ms = buildMs(Number(statedYear));
    return ms === null ? null : toIsoDate(ms);
  }
  if (anchorDay === null) return null;
  const startYear = new Date(anchorDay).getUTCFullYear();
  for (let offset = 0; offset <= 4; offset++) {
    const ms = buildMs(startYear + offset);
    if (ms !== null && ms >= anchorDay) return toIsoDate(ms);
  }
  return null;
}

/**
 * Turns a free-text review label into the last day that review can honestly
 * happen. `anchor` is when the label was written; without it, labels that carry
 * no year cannot be dated and return null.
 */
export function deriveReviewDate(
  label: string | null | undefined,
  anchor: Date | null
): string | null {
  const text = (label ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!text) return null;

  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso) return isValidCalendarDate(iso[0]) ? iso[0] : null;

  const anchorDay =
    anchor && !Number.isNaN(anchor.getTime()) ? startOfUtcDay(anchor) : null;

  const dayMonth = text.match(DAY_MONTH);
  if (dayMonth) {
    const day = Number(dayMonth[1]);
    const month = MONTH_INDEX.get(dayMonth[2])!;
    return resolveYear(
      (y) => validUtcDayMs(y, month, day),
      dayMonth[3],
      anchorDay
    );
  }

  const monthDay = text.match(MONTH_DAY);
  if (monthDay) {
    const month = MONTH_INDEX.get(monthDay[1])!;
    const day = Number(monthDay[2]);
    return resolveYear(
      (y) => validUtcDayMs(y, month, day),
      monthDay[3],
      anchorDay
    );
  }

  const monthOnly = text.match(MONTH_ONLY);
  if (monthOnly) {
    const month = MONTH_INDEX.get(monthOnly[1])!;
    return resolveYear((y) => Date.UTC(y, month + 1, 0), monthOnly[2], anchorDay);
  }

  const quarter = text.match(QUARTER);
  if (quarter) {
    const endMonth = Number(quarter[1]) * 3;
    return resolveYear((y) => Date.UTC(y, endMonth, 0), quarter[2], anchorDay);
  }

  if (anchorDay === null) return null;
  if (WEEKLY.test(text)) return nextWeeklyTriageDate(new Date(anchorDay));
  return toIsoDate(anchorDay + UNDATED_REVIEW_GRACE_DAYS * DAY_MS);
}

/** The stored review date, or one derived from the label for older records. */
export function resolveReviewDate(
  nextReview: string | null | undefined,
  nextReviewDate: string | null | undefined,
  labelWrittenAt: Date | null
): string | null {
  if (nextReviewDate && isValidCalendarDate(nextReviewDate)) {
    return nextReviewDate;
  }
  return deriveReviewDate(nextReview, labelWrittenAt);
}

/**
 * Review date to store when a request is updated. Saving an unrelated change
 * keeps the date the existing label already had, so an overdue review stays
 * overdue instead of silently rolling forward to the next cycle.
 */
export function reviewDateForUpdate(
  next: { label: string | null | undefined; date: string | null | undefined },
  existing: {
    label: string | null | undefined;
    date: string | null | undefined;
    writtenAt: Date | null;
  },
  now: Date = new Date()
): string | null {
  if (!next.label) return null;
  if (next.date) return next.date;
  if (next.label === existing.label) {
    return resolveReviewDate(existing.label, existing.date, existing.writtenAt);
  }
  return deriveReviewDate(next.label, now);
}
