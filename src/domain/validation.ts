import { z } from 'zod';
import {
  AI_BACKENDS,
  AI_MODELS,
  AUTOMATION_EVENTS,
  CONNECTOR_PROVIDERS,
  PORTAL_PERMISSIONS,
  REQUESTER_PRIORITIES,
  ROADMAP_ITEM_STATUSES,
  ROADMAP_QUARTERS,
  TEAMS,
  TIMING_TYPES,
  USER_ROLES,
  VISIBILITIES,
  type ConnectorProvider,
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

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_ATTACHMENT_BYTES = 500 * 1024; // 500 KB decoded binary

function decodeBase64Prefix(b64: string, maxBytes: number): Uint8Array | null {
  try {
    // 16 base64 chars -> 12 decoded bytes, enough for JPEG/PNG/WebP magic headers
    const prefixChars = Math.min(b64.length, Math.ceil((maxBytes * 4) / 3) + 4);
    const aligned = prefixChars - (prefixChars % 4);
    const slice = b64.slice(0, aligned || b64.length);
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(slice, 'base64'));
    }
    const bin = atob(slice);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function validateImageDataUrl(
  dataUrl: string,
  mimeType: (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number]
): { ok: true; sizeBytes: number } | { ok: false; message: string } {
  const prefix = `data:${mimeType};base64,`;
  if (!dataUrl.startsWith(prefix)) {
    return {
      ok: false,
      message: 'Image upload must be a valid PNG, JPG, or WebP file.',
    };
  }
  const b64 = dataUrl.slice(prefix.length);
  if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) {
    return {
      ok: false,
      message: 'Image upload data is malformed.',
    };
  }
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const sizeBytes = Math.floor((b64.length * 3) / 4) - padding;
  if (sizeBytes <= 0) {
    return { ok: false, message: 'Image file cannot be empty.' };
  }
  if (sizeBytes > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      message: 'Uploaded image must be 500 KB or smaller.',
    };
  }
  const header = decodeBase64Prefix(b64, 12);
  if (!header || header.length < 12) {
    return {
      ok: false,
      message: 'Image upload must be a valid PNG, JPG, or WebP file.',
    };
  }
  const isJpeg =
    mimeType === 'image/jpeg' &&
    header[0] === 0xff &&
    header[1] === 0xd8 &&
    header[2] === 0xff;
  const isPng =
    mimeType === 'image/png' &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a;
  const isWebp =
    mimeType === 'image/webp' &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50;

  if (!isJpeg && !isPng && !isWebp) {
    return {
      ok: false,
      message: 'Image content does not match its declared PNG, JPG, or WebP format.',
    };
  }
  return { ok: true, sizeBytes };
}

export const requestAttachmentImageSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1, 'Image file name is required.')
      .max(120, 'Image file name must be 120 characters or fewer.')
      .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'image'),
    mimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES),
    sizeBytes: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
    dataUrl: z.string().min(32).max(700_000),
  })
  .strict()
  .superRefine((val, ctx) => {
    const check = validateImageDataUrl(val.dataUrl, val.mimeType);
    if (!check.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dataUrl'],
        message: check.message,
      });
    }
  })
  .transform((val) => {
    const check = validateImageDataUrl(val.dataUrl, val.mimeType);
    return {
      ...val,
      sizeBytes: check.ok ? check.sizeBytes : val.sizeBytes,
    };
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
    attachmentImage: requestAttachmentImageSchema.nullable().optional().default(null),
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

export const PRE_PLANNED_STATUSES = [
  'Submitted',
  'Under review',
  'Backlog',
] as const;

export const updateRequestSchema = z
  .object({
    requestId: docIdSchema,
    status: z.enum(PRODUCT_EDITABLE_STATUSES),
    timingType: z.enum(TIMING_TYPES),
    timingLabel: optionalTrimmedString(120),
    timingEndDate: optionalCalendarDate,
    nextReview: optionalTrimmedString(120),
    nextReviewDate: optionalCalendarDate,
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
      (PRE_PLANNED_STATUSES as readonly string[]).includes(data.status) &&
      data.timingType === 'committed'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['timingType'],
        message:
          'Committed delivery dates are only allowed for Planned, In progress, or Done requests — Backlog and unscheduled items cannot imply a delivery commitment.',
      });
    }
    if (
      data.status !== 'Declined' &&
      data.status !== 'Done' &&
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
    if (
      (data.status === 'Submitted' ||
        data.status === 'Under review' ||
        data.status === 'Backlog' ||
        data.status === 'Planned' ||
        data.status === 'In progress') &&
      data.timingType === 'not_estimated' &&
      (!data.nextReview || data.nextReview.length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nextReview'],
        message:
          'Provide either a timing estimate or a next review date for open requests.',
      });
    }
    if (
      data.status !== 'Declined' &&
      data.status !== 'Done' &&
      data.timingType === 'not_estimated' &&
      data.nextReviewDate &&
      data.nextReviewDate < new Date().toISOString().slice(0, 10)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nextReviewDate'],
        message:
          'The next review date has already passed. Choose an upcoming date.',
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
    displayName: optionalTrimmedString(80),
    role: z.enum(USER_ROLES),
    unit: z.enum(TEAMS).nullable().optional().default(null),
    permissions: z.array(z.enum(PORTAL_PERMISSIONS)).max(6).optional().default([]),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.role === 'unit_lead' && !d.unit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unit'],
        message: 'Select a business unit when assigning the Unit Lead role.',
      });
    }
  });

export type SetUserRoleInput = z.infer<typeof setUserRoleSchema>;

export const deleteRoleInviteSchema = z
  .object({
    inviteId: docIdSchema,
  })
  .strict();

function foldTeamAlias(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const TEAM_ALIAS_MAP: Record<string, (typeof TEAMS)[number]> = {
  logistics: 'Logistics',
  logistique: 'Logistics',
  finance: 'Finance',
  finances: 'Finance',
  ops: 'Ops',
  operations: 'Ops',
  operation: 'Ops',
  bd: 'BD',
  'business development': 'BD',
  'developpement commercial': 'BD',
  'dev. commercial': 'BD',
  'dev commercial': 'BD',
  commercial: 'BD',
  conservation: 'Conservation',
  environnement: 'Conservation',
  'product committee': 'Product Committee',
  'comite produit': 'Product Committee',
  engineering: 'Engineering',
  ingenierie: 'Engineering',
  other: 'Other',
  autre: 'Other',
};

export function resolveTeamAlias(
  raw: string
): (typeof TEAMS)[number] | undefined {
  const key = foldTeamAlias(raw);
  if (!key) return undefined;
  if (TEAM_ALIAS_MAP[key]) return TEAM_ALIAS_MAP[key];
  return TEAMS.find((t) => t.toLowerCase() === key);
}

export function normalizeChatStatusQueryId(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  const reqMatch = clean.match(/^REQ[-\s]?(\d+)$/);
  if (reqMatch) {
    const digits = reqMatch[1];
    return `REQ-${digits.length < 3 ? digits.padStart(3, '0') : digits}`;
  }
  const shortMatch = clean.match(/^([A-Z])[-\s](\d+)$/);
  if (shortMatch) {
    return `${shortMatch[1]}${shortMatch[2]}`;
  }
  return clean;
}

export function normalizeWebhookTeam(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  return resolveTeamAlias(trimmed) ?? trimmed;
}

export function normalizeOptionalWebhookTeam(raw: unknown): unknown {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return resolveTeamAlias(trimmed);
}

function normalizeImpactedUnitsArray(raw: unknown): unknown {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const normalized = normalizeOptionalWebhookTeam(item);
    if (typeof normalized === 'string' && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
      if (out.length >= 6) break;
    }
  }
  return out;
}

export function normalizeWebhookPriority(raw: unknown): unknown {
  if (raw === undefined || raw === null) return 'Not yet assigned';
  if (typeof raw !== 'string') return 'Not yet assigned';
  const trimmed = raw.trim();
  if (!trimmed) return 'Not yet assigned';
  if ((REQUESTER_PRIORITIES as readonly string[]).includes(trimmed)) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (/\b(p1|urgent|critical|high|haute|critique)\b/i.test(lower)) {
    return 'Requester scored P1';
  }
  if (/\b(p2|medium|normal|moderate|moyenne)\b/i.test(lower)) {
    return 'Requester scored P2';
  }
  if (/\b(p3|low|minor|basse|faible)\b/i.test(lower)) {
    return 'Requester scored P3';
  }
  return 'Not yet assigned';
}

function normalizeOptionalShortText(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  return trimmed.length >= 3 ? trimmed : undefined;
}

export const googleFormWebhookSchema = z
  .object({
    formResponseId: z.preprocess(
      (v) =>
        typeof v === 'string' && v.trim() === ''
          ? undefined
          : typeof v === 'string'
            ? v.trim()
            : v,
      z.string().trim().min(2).max(120).optional()
    ),
    title: z.preprocess(
      normalizeOptionalShortText,
      z.string().trim().min(3).max(160).optional()
    ),
    problem: z.preprocess(
      normalizeOptionalShortText,
      z.string().trim().min(3).max(4000).optional()
    ),
    expectedOutcome: z.string().trim().max(2000).optional(),
    referenceModel: z.string().trim().max(1500).optional(),
    consequences: z.string().trim().max(1500).optional(),
    team: z.preprocess(normalizeOptionalWebhookTeam, z.enum(TEAMS).optional()),
    requesterName: z.string().trim().min(1).max(80).optional(),
    requesterEmail: z.preprocess(
      (v) =>
        typeof v === 'string' && v.trim() === ''
          ? undefined
          : typeof v === 'string'
            ? v.trim()
            : v,
      z.string().email().max(200).optional()
    ),
    priority: z.preprocess(
      normalizeWebhookPriority,
      z.enum(REQUESTER_PRIORITIES).default('Not yet assigned')
    ),
    impactedUnits: z.preprocess(
      normalizeImpactedUnitsArray,
      z.array(z.enum(TEAMS)).max(6).default([])
    ),
  })
  .strict()
  .superRefine((d, ctx) => {
    const hasTitle = Boolean(d.title && d.title.length >= 3);
    const hasProblem = Boolean(d.problem && d.problem.length >= 3);
    const hasOutcome = Boolean(
      d.expectedOutcome && d.expectedOutcome.length >= 3
    );
    if (!hasTitle && !hasProblem && !hasOutcome) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['title'],
        message:
          'Provide at least one of title, problem, or expectedOutcome (3+ characters).',
      });
    }
  });

/**
 * Neutralizes CSV formula injection (Excel/Sheets cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function sanitizeSpreadsheetValue(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'metadata' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    (!host.includes('.') && !host.includes(':')) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  // IPv4 literal check
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c] = [Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a >= 224) return true;
  }
  // IPv6 ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8), discard, unspecified, or IPv4-mapped
  if (
    /^(::|0:|100::|fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:|ff[0-9a-f]{2}:|::ffff:)/i.test(
      host
    )
  ) {
    return true;
  }
  return false;
}

export function validateConnectorWebhookUrl(
  url: string,
  provider: ConnectorProvider
): { ok: true } | { ok: false; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, message: 'Enter a valid HTTPS webhook URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Webhook URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'Webhook URL cannot contain embedded credentials.' };
  }
  if (
    provider !== 'generic_webhook' &&
    parsed.port &&
    parsed.port !== '443'
  ) {
    return {
      ok: false,
      message: 'Provider webhook URL must use standard HTTPS port 443.',
    };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      ok: false,
      message: 'Private, loopback, or local network webhook hosts are blocked.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (provider === 'google_chat' && host !== 'chat.googleapis.com') {
    return {
      ok: false,
      message: 'Google Chat webhooks must target https://chat.googleapis.com/...',
    };
  }
  if (
    (provider === 'google_sheets' || provider === 'google_email') &&
    host !== 'script.google.com' &&
    host !== 'script.googleusercontent.com'
  ) {
    return {
      ok: false,
      message:
        provider === 'google_email'
          ? 'Google Apps Script Email Relay URL must target https://script.google.com/... or https://script.googleusercontent.com/...'
          : 'Google Sheets Web App URL must target https://script.google.com/... or https://script.googleusercontent.com/...',
    };
  }
  if (provider === 'slack' && host !== 'hooks.slack.com') {
    return {
      ok: false,
      message: 'Slack incoming webhooks must target https://hooks.slack.com/...',
    };
  }
  if (
    provider === 'microsoft_teams' &&
    !host.endsWith('.webhook.office.com') &&
    !host.endsWith('.logic.azure.com') &&
    !host.endsWith('.api.powerplatform.com')
  ) {
    return {
      ok: false,
      message:
        'Microsoft Teams webhooks must target *.webhook.office.com, *.logic.azure.com, or *.api.powerplatform.com.',
    };
  }

  return { ok: true };
}

export const configureAiSettingsSchema = z
  .object({
    model: z.enum(AI_MODELS),
    backend: z.enum(AI_BACKENDS),
    autoScoreOnSubmit: z.boolean(),
    autoDetectImpactedUnits: z.boolean(),
    autoFlagCompliance: z.boolean(),
    autoWeeklyDigest: z.boolean(),
  })
  .strict();

export const upsertConnectorSchema = z
  .object({
    id: docIdSchema.optional(),
    name: z.string().trim().min(2).max(80),
    provider: z.enum(CONNECTOR_PROVIDERS),
    enabled: z.boolean().default(true),
    webhookUrl: z.string().trim().min(12).max(600).optional(),
    signingSecret: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    events: z.array(z.enum(AUTOMATION_EVENTS)).min(1).max(7),
    teamFilter: z.union([z.literal('ALL'), z.enum(TEAMS)]).default('ALL'),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.id && !d.webhookUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['webhookUrl'],
        message: 'Provide an HTTPS webhook URL for the new connector.',
      });
    }
    if (d.webhookUrl) {
      const check = validateConnectorWebhookUrl(d.webhookUrl, d.provider);
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['webhookUrl'],
          message: check.message,
        });
      }
    }
  });

export const deleteConnectorSchema = z
  .object({
    connectorId: docIdSchema,
  })
  .strict();

export const testConnectorSchema = z
  .object({
    connectorId: docIdSchema,
  })
  .strict();

export const bulkImportRequestRowSchema = z
  .object({
    title: z.string().trim().min(5).max(160),
    problem: z.string().trim().min(10).max(3000),
    team: z.preprocess(normalizeWebhookTeam, z.enum(TEAMS)),
    requesterName: z.string().trim().min(2).max(80).default('Excel Import'),
    priority: z.preprocess(
      normalizeWebhookPriority,
      z.enum(REQUESTER_PRIORITIES).default('Not yet assigned')
    ),
    visibility: z.enum(VISIBILITIES).default('team'),
  })
  .strict();

export const bulkImportRequestsSchema = z
  .object({
    sourceLabel: z.string().trim().min(2).max(120).default('Excel Workbook (.xlsx)'),
    rows: z.array(bulkImportRequestRowSchema).min(1).max(50),
  })
  .strict();

export const googleDocUrlRegex =
  /^https:\/\/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]{10,120})(?:\/.*)?$/;

export const importGoogleDocSchema = z
  .object({
    docUrl: z
      .string()
      .trim()
      .max(400)
      .refine((v) => googleDocUrlRegex.test(v), {
        message:
          'Provide a valid Google Docs URL (https://docs.google.com/document/d/...).',
      }),
    target: z.enum(['vision', 'prd', 'roadmap']),
    ownerTeam: z.enum(TEAMS).default('Product Committee'),
    prdCode: z.string().trim().min(2).max(30).optional(),
    titleOverride: z.string().trim().max(160).optional(),
  })
  .strict();

export const analyzeReportedIssuesSchema = z
  .object({
    env: z.enum(['default', 'production', 'dev']).default('default'),
    days: z.number().int().min(1).max(365).default(30),
    limit: z.number().int().min(10).max(250).default(120),
    includeStorageAudit: z.boolean().default(true),
  })
  .strict();

export function formatValidationError(
  message: string | undefined,
  lang: 'en' | 'fr' = 'en'
): string {
  const msg = message?.trim() || (lang === 'fr' ? 'Veuillez vérifier les champs saisis.' : 'Please check your inputs.');
  if (lang !== 'fr') return msg;

  const exactMap: Record<string, string> = {
    'Title must be at least 5 characters.': 'Le titre doit contenir au moins 5 caractères.',
    'Title must be 160 characters or fewer.': 'Le titre doit contenir 160 caractères maximum.',
    'Problem description must be at least 10 characters.': 'La description du problème doit contenir au moins 10 caractères.',
    'Problem description must be 3000 characters or fewer.': 'La description du problème doit contenir 3000 caractères maximum.',
    'Please provide a short explanation (at least 5 characters).': 'Veuillez fournir une courte explication (au moins 5 caractères).',
    'Explanation must be 1000 characters or fewer.': 'L’explication doit contenir 1000 caractères maximum.',
    'Provide a timing window or date label for provisional or committed timing.': 'Indiquez un libellé de période ou de date pour une estimation provisoire ou une date confirmée.',
    'Committed delivery dates are only allowed for Planned, In progress, or Done requests — Backlog and unscheduled items cannot imply a delivery commitment.':
      'Les dates confirmées ne sont autorisées que pour les demandes Planifiées, En cours ou Terminées — une demande En réserve ou non planifiée ne peut pas impliquer d’engagement de livraison.',
    'Provide either a timing estimate or a next review date for open requests.': 'Indiquez soit une estimation de délai, soit une prochaine date de revue pour les demandes ouvertes.',
    'Provide either a timing estimate or a next review date for Under review, Backlog, Planned, or In progress requests.': 'Indiquez soit une estimation de délai, soit une prochaine date de revue pour les demandes En examen, En réserve, Planifiées ou En cours.',
    'The next review date has already passed. Choose an upcoming date.': 'La date de prochaine revue est déjà dépassée. Choisissez une date à venir.',
    'Declining a request requires a clear explanation (at least 10 characters).': 'Le refus d’une demande nécessite une explication claire (au moins 10 caractères).',
    'Declining requires a reason (at least 10 characters).': 'Le refus nécessite un motif (au moins 10 caractères).',
    'Reason must be 1000 characters or fewer.': 'Le motif doit contenir 1000 caractères maximum.',
    'Include a brief compliance review note when Compliance check is enabled.': 'Ajoutez une courte note de conformité lorsque la vérification conformité est activée.',
    'Provide a brief reason when flagging a unit concern.': 'Indiquez un court motif pour signaler un point d’attention d’unité.',
    'Must be a valid YYYY-MM-DD date.': 'Veuillez saisir une date valide au format AAAA-MM-JJ.',
    'URL must be a valid https:// address.': 'L’adresse doit être une URL https:// valide.',
    'Provide a valid Google Docs URL (https://docs.google.com/document/d/...).': 'Veuillez saisir un lien Google Docs valide (https://docs.google.com/document/d/...).',
    'Google Form URL must start with https://': 'Le lien Google Form doit commencer par https://.',
    'Enter a valid email address.': 'Veuillez saisir une adresse e-mail valide.',
    'Select a business unit when assigning the Unit Lead role.': 'Sélectionnez une unité métier lors de l’attribution du rôle Chef d’unité.',
    'Enter a valid HTTPS webhook URL.': 'Veuillez saisir une URL de connexion HTTPS valide.',
    'Webhook URL must use HTTPS.': 'L’URL de connexion doit utiliser HTTPS.',
    'Webhook URL cannot contain embedded credentials.': 'L’URL de connexion ne doit pas contenir d’identifiants.',
    'Provider webhook URL must use standard HTTPS port 443.': 'L’URL du fournisseur doit utiliser le port HTTPS standard 443.',
    'Private, loopback, or local network webhook hosts are blocked.': 'Les adresses réseau privées ou locales sont bloquées par sécurité.',
    'Google Apps Script Email Relay URL must target https://script.google.com/... or https://script.googleusercontent.com/...': 'L’URL du relais e-mail Google Apps Script doit cibler https://script.google.com/... ou https://script.googleusercontent.com/...',
    'Image upload must be a valid PNG, JPG, or WebP file.': 'L’image jointe doit être un fichier PNG, JPG ou WebP valide.',
    'Image upload data is malformed.': 'Les données de l’image sont invalides.',
    'Image file cannot be empty.': 'Le fichier image ne peut pas être vide.',
    'Uploaded image must be 500 KB or smaller.': 'L’image jointe doit faire 500 Ko ou moins.',
    'Image content does not match its declared PNG, JPG, or WebP format.': 'Le contenu du fichier ne correspond pas à une image PNG, JPG ou WebP valide.',
  };

  if (exactMap[msg]) return exactMap[msg];
  const weightSumMatch = msg.match(
    /Criteria weights must sum to 100% \(currently (\d+)%\)\./i
  );
  if (weightSumMatch) {
    return `La somme des poids des critères doit être égale à 100 % (actuellement ${weightSumMatch[1]} %).`;
  }
  if (/at least (\d+) character/i.test(msg)) {
    const n = msg.match(/at least (\d+)/i)?.[1] ?? '';
    return `Ce champ doit contenir au moins ${n} caractères.`;
  }
  if (/(\d+) characters or fewer/i.test(msg)) {
    const n = msg.match(/(\d+) characters/i)?.[1] ?? '';
    return `Ce champ doit contenir au maximum ${n} caractères.`;
  }
  if (/valid email/i.test(msg)) {
    return 'Veuillez saisir une adresse e-mail valide.';
  }
  if (/https:\/\//i.test(msg)) {
    return 'L’adresse doit être une URL https:// valide.';
  }
  return msg;
}

/**
 * Formats Firebase Auth error codes into clear, plain EN/FR messages.
 * Returns null for harmless user-cancelled popup actions so no error banner appears.
 */
export function formatAuthError(
  err: unknown,
  lang: 'en' | 'fr' = 'en'
): string | null {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMessage =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const hay = `${code} ${rawMessage}`.toLowerCase();

  if (
    hay.includes('auth/popup-closed-by-user') ||
    hay.includes('auth/cancelled-popup-request')
  ) {
    return null;
  }
  if (hay.includes('auth/popup-blocked')) {
    return lang === 'fr'
      ? 'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les fenêtres contextuelles puis réessayez.'
      : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (
    hay.includes('auth/invalid-credential') ||
    hay.includes('auth/wrong-password') ||
    hay.includes('auth/user-not-found')
  ) {
    return lang === 'fr'
      ? 'E-mail ou mot de passe incorrect. Vérifiez vos identifiants ou cliquez sur « Mot de passe oublié ? ».'
      : 'Incorrect email or password. Check your credentials or use "Forgot password?".';
  }
  if (hay.includes('auth/email-already-in-use')) {
    return lang === 'fr'
      ? 'Un compte existe déjà avec cet e-mail. Essayez de vous connecter ou de réinitialiser votre mot de passe.'
      : 'An account already exists with this email. Try signing in or resetting your password.';
  }
  if (hay.includes('auth/weak-password')) {
    return lang === 'fr'
      ? 'Le mot de passe doit contenir au moins 6 caractères.'
      : 'Password must be at least 6 characters long.';
  }
  if (hay.includes('auth/too-many-requests')) {
    return lang === 'fr'
      ? 'Trop de tentatives récentes. Patientez quelques instants puis réessayez.'
      : 'Too many recent attempts. Please wait a moment and try again.';
  }
  if (hay.includes('auth/network-request-failed')) {
    return lang === 'fr'
      ? 'Connexion réseau indisponible. Vérifiez votre accès Internet puis réessayez.'
      : 'Network error while signing in. Check your internet connection and try again.';
  }
  if (hay.includes('auth/invalid-email')) {
    return lang === 'fr'
      ? 'Veuillez saisir une adresse e-mail valide.'
      : 'Please enter a valid email address.';
  }
  return rawMessage
    ? rawMessage.replace(/^FirebaseError:\s*/i, '')
    : lang === 'fr'
      ? 'Une erreur inattendue est survenue lors de la connexion.'
      : 'An unexpected error occurred during sign-in.';
}
