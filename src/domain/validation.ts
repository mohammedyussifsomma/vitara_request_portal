import { z } from 'zod';
import {
  REQUESTER_PRIORITIES,
  ROADMAP_ITEM_STATUSES,
  ROADMAP_QUARTERS,
  TEAMS,
  TIMING_TYPES,
  USER_ROLES,
  VISIBILITIES,
} from './types';

export const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;

const docIdSchema = z
  .string()
  .trim()
  .regex(
    DOC_ID_REGEX,
    'Document ID must be 1–80 alphanumeric, underscore, or hyphen characters.'
  );

function isValidCalendarDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidHttpsUrl(val: string): boolean {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalDocId = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || DOC_ID_REGEX.test(v), {
    message: 'Document ID must contain only letters, numbers, underscores, or hyphens.',
  });

const optionalHttpsUrl = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || isValidHttpsUrl(v), {
      message: 'URL must be a valid https:// address.',
    });

const optionalCalendarDate = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || isValidCalendarDate(v), {
    message: 'Must be a valid YYYY-MM-DD date.',
  });

export const createRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(5, 'Title must be at least 5 characters.')
      .max(160, 'Title must be 160 characters or fewer.'),
    problem: z
      .string()
      .trim()
      .min(10, 'Problem description must be at least 10 characters.')
      .max(3000, 'Problem description must be 3000 characters or fewer.'),
    team: z.enum(TEAMS),
    priority: z.enum(REQUESTER_PRIORITIES).default('Not yet assigned'),
    visibility: z.enum(VISIBILITIES).default('team'),
    source: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .default('VitaraRequestPortal'),
    impactedUnits: z.array(z.enum(TEAMS)).max(6).optional().default([]),
  })
  .strict();

export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const PRODUCT_EDITABLE_STATUSES = [
  'Submitted',
  'Under review',
  'Backlog',
  'Planned',
  'In progress',
  'Done',
  'Declined',
] as const;

export const updateRequestSchema = z
  .object({
    requestId: docIdSchema,
    status: z.enum(PRODUCT_EDITABLE_STATUSES),
    timingType: z.enum(TIMING_TYPES),
    timingLabel: optionalTrimmedString(120),
    timingEndDate: optionalCalendarDate,
    nextReview: optionalTrimmedString(120),
    priority: z.string().trim().min(1).max(80),
    roadmapLink: optionalTrimmedString(160),
    complianceCheck: z.boolean(),
    complianceNote: optionalTrimmedString(500),
    visibility: z.enum(VISIBILITIES),
    impactedUnits: z.array(z.enum(TEAMS)).max(6).optional(),
    linkedPrdIds: z.array(docIdSchema).max(10).optional(),
    linkedRoadmapId: optionalDocId,
    reason: z
      .string()
      .trim()
      .min(5, 'Please provide a short explanation (at least 5 characters).')
      .max(1000, 'Explanation must be 1000 characters or fewer.'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.status !== 'Declined' &&
      data.timingType !== 'not_estimated' &&
      (!data.timingLabel || data.timingLabel.length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['timingLabel'],
        message:
          'Provide a timing window or date label for provisional or committed timing.',
      });
    }
    if (data.status === 'Declined' && data.reason.length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message:
          'Declining a request requires a clear explanation (at least 10 characters).',
      });
    }
    if (
      data.complianceCheck &&
      (!data.complianceNote || data.complianceNote.length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['complianceNote'],
        message:
          'Include a brief compliance review note when Compliance check is enabled.',
      });
    }
  });

export type UpdateRequestInput = z.infer<typeof updateRequestSchema>;

export const declineRequestSchema = z
  .object({
    requestId: docIdSchema,
    reason: z
      .string()
      .trim()
      .min(10, 'Declining requires a reason (at least 10 characters).')
      .max(1000, 'Reason must be 1000 characters or fewer.'),
    complianceCheck: z.boolean().optional(),
    complianceNote: optionalTrimmedString(500),
  })
  .strict();

export type DeclineRequestInput = z.infer<typeof declineRequestSchema>;

export const withdrawRequestSchema = z
  .object({
    requestId: docIdSchema,
    reason: optionalTrimmedString(500),
  })
  .strict();

export type WithdrawRequestInput = z.infer<typeof withdrawRequestSchema>;

export const respondUnitImpactSchema = z
  .object({
    requestId: docIdSchema,
    unit: z.enum(TEAMS),
    decision: z.enum(['confirmed', 'flagged']),
    note: optionalTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.decision === 'flagged' && (!data.note || data.note.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'Provide a brief reason when flagging a unit concern.',
      });
    }
  });

export const visionPrioritySchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(5).max(500),
    ownerTeam: z.enum(TEAMS),
    weight: z.number().min(5).max(100),
    keywords: z.array(z.string().trim().min(2).max(40)).min(1).max(15),
  })
  .strict();

export const updateVisionConfigSchema = z
  .object({
    visionStatement: z.string().trim().min(10).max(1000),
    missionSummary: z.string().trim().min(10).max(1000),
    quarterLabel: z.string().trim().min(2).max(40),
    topPriorities: z.array(visionPrioritySchema).min(1).max(8),
    documentTitle: z.string().trim().min(2).max(120),
    documentContent: z.string().trim().min(10).max(20000),
    externalDocUrl: optionalHttpsUrl(300),
  })
  .strict();

export const upsertPrdSchema = z
  .object({
    id: docIdSchema.optional(),
    code: z.string().trim().min(2).max(30),
    title: z.string().trim().min(4).max(160),
    ownerTeam: z.enum(TEAMS),
    status: z.enum(['Draft', 'In Review', 'Approved', 'Archived']),
    summary: z.string().trim().min(10).max(600),
    content: z.string().trim().min(10).max(25000),
    externalUrl: optionalHttpsUrl(300),
    linkedRequestIds: z.array(docIdSchema).max(20).default([]),
  })
  .strict();

export const ingestRoadmapSchema = z
  .object({
    sourceDoc: z.string().trim().min(2).max(120),
    rawText: z.string().trim().min(5).max(30000).optional(),
    items: z
      .array(
        z
          .object({
            code: z.string().trim().min(2).max(30),
            title: z.string().trim().min(3).max(160),
            quarter: z.enum(ROADMAP_QUARTERS),
            pillar: z.string().trim().min(2).max(80),
            ownerTeam: z.enum(TEAMS),
            status: z.enum(ROADMAP_ITEM_STATUSES),
            description: z.string().trim().min(3).max(600),
          })
          .strict()
      )
      .max(50)
      .optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.rawText && (!d.items || d.items.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rawText'],
        message: 'Provide roadmap text to parse or structured roadmap items.',
      });
    }
  });

export const updateDecisionFrameworkSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(600),
    sprintCapacityPoints: z.number().int().min(5).max(200),
    criteria: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(60),
            name: z.string().trim().min(2).max(80),
            weight: z.number().int().min(5).max(90),
            description: z.string().trim().min(5).max(300),
            scaleGuide: z.string().trim().min(3).max(200),
          })
          .strict()
      )
      .min(2)
      .max(8),
  })
  .strict()
  .superRefine((d, ctx) => {
    const sum = d.criteria.reduce((acc, c) => acc + c.weight, 0);
    if (sum !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['criteria'],
        message: `Criteria weights must sum to 100% (currently ${sum}%).`,
      });
    }
  });

export const configureIntakeSettingsSchema = z
  .object({
    googleFormUrl: z
      .string()
      .trim()
      .max(400)
      .default('')
      .refine((v) => v === '' || isValidHttpsUrl(v), {
        message: 'Google Form URL must start with https://',
      }),
    rotateSecret: z.boolean().optional().default(false),
  })
  .strict();

export const setUserRoleSchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address.').max(200),
    role: z.enum(USER_ROLES),
    unit: z.enum(TEAMS).nullable().optional().default(null),
  })
  .strict();

export type SetUserRoleInput = z.infer<typeof setUserRoleSchema>;

export const googleFormWebhookSchema = z
  .object({
    formResponseId: z.string().trim().min(2).max(120).optional(),
    title: z.string().trim().min(5).max(160),
    problem: z.string().trim().min(10).max(3000),
    team: z.enum(TEAMS),
    requesterName: z.string().trim().min(2).max(80),
    priority: z.enum(REQUESTER_PRIORITIES).default('Not yet assigned'),
    impactedUnits: z.array(z.enum(TEAMS)).max(6).optional().default([]),
  })
  .strict();

/**
 * Neutralizes CSV formula injection (Excel/Sheets cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
