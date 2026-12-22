import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  deriveReviewDate,
  nextWeeklyTriageDate,
  reviewDateForUpdate,
} from '../reviewDate';
import { SEED_REQUESTS } from '../seedData';
import { computeNeedsUpdate } from '../staleness';
import { updateRequestSchema } from '../validation';

const TUE_22_DEC = new Date('2026-12-22T09:00:00Z');

describe('review dates', () => {
  it('stays identical in the client and Cloud Functions', () => {
    expect(readFileSync('src/domain/reviewDate.ts', 'utf8')).toBe(
      readFileSync('functions/src/reviewDate.ts', 'utf8')
    );
  });

  it('picks the Thursday after the request arrives', () => {
    expect(nextWeeklyTriageDate(TUE_22_DEC)).toBe('2026-12-24');
    expect(nextWeeklyTriageDate(new Date('2026-12-24T09:00:00Z'))).toBe(
      '2026-12-31'
    );
  });

  it.each([
    ['2027-01-14', '2027-01-14'],
    ['Next weekly triage', '2026-12-24'],
    ['Tri hebdomadaire (jeu)', '2026-12-24'],
    ['Weekly triage (Thu 24 Dec)', '2026-12-24'],
    ['January planning cycle', '2027-01-31'],
    ['Cycle de planification février 2027', '2027-02-28'],
    ['March review', '2027-03-31'],
    ['Jan 15, 2027', '2027-01-15'],
    ['Q1 2027', '2027-03-31'],
    ['May be reviewed later', '2027-01-21'],
    ['After the questions are answered', '2027-01-21'],
    ['', null],
  ])('dates "%s" as %s', (label, expected) => {
    expect(deriveReviewDate(label, TUE_22_DEC)).toBe(expected);
  });

  it('rejects impossible calendar dates instead of emitting invalid ISO strings or rolling into the next month', () => {
    expect(deriveReviewDate('Review on 2027-02-31', TUE_22_DEC)).toBeNull();
    expect(deriveReviewDate('31 Feb 2027', TUE_22_DEC)).toBeNull();
    expect(deriveReviewDate('Feb 30, 2027', TUE_22_DEC)).toBeNull();
    expect(deriveReviewDate('29 Feb 2028', TUE_22_DEC)).toBe('2028-02-29');
    expect(deriveReviewDate('29 Feb', TUE_22_DEC)).toBe('2028-02-29');
  });

  it('cannot date a label without a year when it does not know when it was written', () => {
    expect(deriveReviewDate('October planning cycle', null)).toBeNull();
    expect(deriveReviewDate('October 2026 planning cycle', null)).toBe(
      '2026-10-31'
    );
  });

  it('keeps an overdue review overdue when an unrelated field is saved', () => {
    const existing = {
      label: 'October planning cycle',
      date: null,
      writtenAt: new Date('2026-09-28T09:00:00Z'),
    };
    expect(
      reviewDateForUpdate(
        { label: 'October planning cycle', date: null },
        existing,
        TUE_22_DEC
      )
    ).toBe('2026-10-31');
    expect(
      reviewDateForUpdate(
        { label: 'January planning cycle', date: null },
        existing,
        TUE_22_DEC
      )
    ).toBe('2027-01-31');
  });
});

describe('missed reviews', () => {
  const base = {
    status: 'Backlog' as const,
    timingType: 'not_estimated' as const,
    timingEndDate: null,
  };

  it('flags a named cycle that has passed', () => {
    expect(
      computeNeedsUpdate(
        {
          ...base,
          nextReview: 'October planning cycle',
          latestUpdateAt: '2026-09-28T09:00:00Z',
        },
        TUE_22_DEC
      ).needed
    ).toBe(true);
  });

  it('flags a new request that misses its weekly triage, not before', () => {
    const submitted = {
      ...base,
      status: 'Submitted' as const,
      nextReview: 'Next weekly triage',
      nextReviewDate: '2026-12-24',
    };
    expect(
      computeNeedsUpdate(submitted, new Date('2026-12-24T18:00:00Z')).needed
    ).toBe(false);
    expect(
      computeNeedsUpdate(submitted, new Date('2026-12-25T09:00:00Z')).needed
    ).toBe(true);
  });

  it('flags a Submitted request with no review at all', () => {
    expect(
      computeNeedsUpdate(
        { ...base, status: 'Submitted', nextReview: null },
        TUE_22_DEC
      ).needed
    ).toBe(true);
  });

  it('refuses to save a review date that has already passed', () => {
    const req = SEED_REQUESTS[0];
    const parsed = updateRequestSchema.safeParse({
      requestId: req.id,
      status: 'Backlog',
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'October planning cycle',
      nextReviewDate: '2020-10-31',
      priority: 'Priority 1',
      roadmapLink: null,
      complianceCheck: false,
      complianceNote: null,
      visibility: 'team',
      reason: 'Still waiting on scope.',
    });
    expect(parsed.success).toBe(false);
  });
});
