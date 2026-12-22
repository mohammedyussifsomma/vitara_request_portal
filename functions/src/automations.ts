import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  isPrivateOrLocalHostname,
  validateConnectorWebhookUrl,
  type AutomationEvent,
  type ConnectorProvider,
  type TeamName,
} from './schemas';

export interface StoredConnectorSecret {
  id: string;
  name: string;
  provider: ConnectorProvider;
  enabled: boolean;
  webhookUrl: string;
  signingSecret: string | null;
  events: AutomationEvent[];
  teamFilter: TeamName | 'ALL';
}

export interface AutomationPayload {
  displayId: string | null;
  title: string;
  team: string;
  status: string;
  timing: string;
  aiScore?: number | null;
  aiTier?: string | null;
  priority?: string | null;
  problem?: string | null;
  hasAttachment?: boolean;
  summary: string;
  actorName?: string;
  requesterName?: string;
  impactedUnits?: string[];
  complianceCheck?: boolean;
  nextReview?: string | null;
  portalUrl?: string;
  visibility?: 'team' | 'restricted';
  emailRecipients?: string[];
  requesterEmail?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailRelayMessage {
  kind: 'stakeholders' | 'requester_receipt';
  to: string[];
  subject: string;
  textBody: string;
  htmlBody: string;
}

export function buildGoogleEmailPayload(
  event: AutomationEvent,
  payload: AutomationPayload,
  portalUrl: string
): Record<string, unknown> {
  const isRestricted = payload.visibility === 'restricted';
  const displayId = payload.displayId ?? 'REQ';
  const deepLink = payload.displayId
    ? `${portalUrl.replace(/\/+$/, '')}/?req=${encodeURIComponent(payload.displayId)}`
    : portalUrl;
  const requesterName = payload.requesterName ?? payload.actorName ?? 'Vitara User';
  const impactedLabel =
    payload.impactedUnits && payload.impactedUnits.length > 0
      ? payload.impactedUnits.join(', ')
      : payload.team;
  const aiLine =
    payload.aiScore !== undefined && payload.aiScore !== null
      ? `${payload.aiScore}/100${payload.aiTier ? ` (${payload.aiTier})` : ''}`
      : '—';

  const stakeholders = Array.from(
    new Set(
      (payload.emailRecipients ?? [])
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@'))
    )
  );
  const requesterEmail = payload.requesterEmail?.trim().toLowerCase() || null;

  const messages: EmailRelayMessage[] = [];

  if (stakeholders.length > 0) {
    const subjectPrefix = isRestricted ? '[Restricted] ' : '';
    const subject =
      event === 'request.created'
        ? `${subjectPrefix}[Vitara Requests] New Request ${displayId}: ${payload.title}`
        : `${subjectPrefix}[Vitara Requests] ${displayId}: ${payload.title}`;

    const safeProblem = isRestricted
      ? 'This is a restricted request. Sign in to Vitara Request Portal to review the full problem details.'
      : (payload.problem?.trim() || payload.summary).slice(0, 1200);

    const textLines = [
      event === 'request.created'
        ? 'A new request has been submitted in Vitara Request Portal.'
        : `Update from Vitara Request Portal (${event}).`,
      '',
      `Request ID: ${displayId}`,
      `Title: ${payload.title}`,
      `Requesting Team: ${payload.team}`,
      `Submitted By: ${requesterName}`,
      `Priority: ${payload.priority ?? 'Not yet assigned'}`,
      `Status: ${payload.status}`,
      `Timing: ${payload.timing}`,
      ...(payload.nextReview ? [`Next Review: ${payload.nextReview}`] : []),
      `Impacted Units (Unit Lead check): ${impactedLabel}`,
      `AI Alignment Score: ${aiLine}`,
      ...(payload.hasAttachment
        ? ['Attachment: Screenshot/photo attached (view in portal)']
        : []),
      '',
      'Details:',
      safeProblem,
      '',
      `Open in portal: ${deepLink}`,
    ];

    const htmlBody = `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f241a; max-width: 600px; margin: 0 auto; border: 1px solid #d4e3d7; border-radius: 16px; overflow: hidden;">
  <div style="background: #0c2419; color: #f3faf5; padding: 20px 24px;">
    <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #52e58f; font-weight: 700;">Vitara Request Portal</div>
    <h2 style="margin: 6px 0 0; font-size: 18px; font-weight: 600;">${escapeHtml(displayId)} · ${escapeHtml(payload.title)}</h2>
  </div>
  <div style="padding: 20px 24px; background: #ffffff; font-size: 13px; line-height: 1.55;">
    ${
      isRestricted
        ? '<p style="margin: 0 0 14px; padding: 10px 12px; border-radius: 10px; background: #fef3dc; color: #7c4308; font-weight: 600;">Restricted Request — shared only with authorized Product Admins and impacted Unit Leads.</p>'
        : ''
    }
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13px;">
      <tr><td style="padding: 4px 0; color: #4b6859; width: 150px;">Submitted by</td><td style="padding: 4px 0; font-weight: 600;">${escapeHtml(requesterName)} (${escapeHtml(payload.team)})</td></tr>
      <tr><td style="padding: 4px 0; color: #4b6859;">Status &amp; Priority</td><td style="padding: 4px 0;">${escapeHtml(payload.status)} · ${escapeHtml(payload.priority ?? 'Not yet assigned')}</td></tr>
      <tr><td style="padding: 4px 0; color: #4b6859;">Impacted units</td><td style="padding: 4px 0;">${escapeHtml(impactedLabel)}</td></tr>
      <tr><td style="padding: 4px 0; color: #4b6859;">AI Alignment</td><td style="padding: 4px 0;">${escapeHtml(aiLine)}</td></tr>
      <tr><td style="padding: 4px 0; color: #4b6859;">Timing / Next review</td><td style="padding: 4px 0;">${escapeHtml(payload.timing)}${payload.nextReview ? ` · ${escapeHtml(payload.nextReview)}` : ''}</td></tr>
      ${
        payload.hasAttachment
          ? '<tr><td style="padding: 4px 0; color: #4b6859;">Attachment</td><td style="padding: 4px 0;">Screenshot/photo attached (open portal to view)</td></tr>'
          : ''
      }
    </table>
    <div style="background: #f5f8f5; border: 1px solid #d4e3d7; border-radius: 12px; padding: 12px 14px; margin-bottom: 18px; white-space: pre-line;">${escapeHtml(safeProblem)}</div>
    <a href="${escapeHtml(deepLink)}" style="display: inline-block; background: #157347; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 999px; font-weight: 600; font-size: 13px;">Open ${escapeHtml(displayId)} in Portal</a>
  </div>
</div>`.trim();

    messages.push({
      kind: 'stakeholders',
      to: stakeholders,
      subject: subject.slice(0, 180),
      textBody: textLines.join('\n'),
      htmlBody,
    });
  }

  if (event === 'request.created' && requesterEmail) {
    const receiptSubject = `Request Received (${displayId}): ${payload.title}`;
    const receiptText = [
      `Hi ${requesterName},`,
      '',
      'We have received your request in Vitara Request Portal.',
      '',
      `Request ID: ${displayId}`,
      `Title: ${payload.title}`,
      `Team: ${payload.team}`,
      `Status: ${payload.status}`,
      `Next Review: ${payload.nextReview ?? 'Next weekly triage'}`,
      `Notified: Product team and impacted Unit Leads (${impactedLabel})`,
      '',
      'You can track progress or withdraw this request anytime here:',
      deepLink,
    ].join('\n');

    const receiptHtml = `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f241a; max-width: 600px; margin: 0 auto; border: 1px solid #d4e3d7; border-radius: 16px; overflow: hidden;">
  <div style="background: #0c2419; color: #f3faf5; padding: 20px 24px;">
    <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #52e58f; font-weight: 700;">Vitara Request Portal · Confirmation</div>
    <h2 style="margin: 6px 0 0; font-size: 18px; font-weight: 600;">Request Received: ${escapeHtml(displayId)}</h2>
  </div>
  <div style="padding: 20px 24px; background: #ffffff; font-size: 13px; line-height: 1.55;">
    <p style="margin-top: 0;">Hi ${escapeHtml(requesterName)},</p>
    <p>Your request <strong>${escapeHtml(payload.title)}</strong> has been logged as <strong>${escapeHtml(displayId)}</strong>.</p>
    <p style="color: #345243;">The Product team and impacted Unit Leads (<strong>${escapeHtml(impactedLabel)}</strong>) have been notified. Next review: <strong>${escapeHtml(payload.nextReview ?? 'Next weekly triage')}</strong>.</p>
    <a href="${escapeHtml(deepLink)}" style="display: inline-block; margin-top: 8px; background: #157347; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 999px; font-weight: 600; font-size: 13px;">Track ${escapeHtml(displayId)}</a>
  </div>
</div>`.trim();

    messages.push({
      kind: 'requester_receipt',
      to: [requesterEmail],
      subject: receiptSubject.slice(0, 180),
      textBody: receiptText,
      htmlBody: receiptHtml,
    });
  }

  return {
    action: 'send_request_emails',
    event,
    displayId,
    visibility: payload.visibility ?? 'team',
    messages,
    portalUrl: deepLink,
    sentAt: new Date().toISOString(),
  };
}

const DEFAULT_PORTAL_URL = 'https://vitararequestportal.web.app';

export type HostLookupFn = (
  hostname: string
) => Promise<Array<{ address: string }>>;

const defaultHostLookup: HostLookupFn = (hostname) =>
  dns.lookup(hostname, { all: true, verbatim: true });

export async function validateConnectorResolvedIps(
  url: string,
  lookupHost: HostLookupFn = defaultHostLookup
): Promise<{ ok: true } | { ok: false; message: string }> {
  let hostname: string;
  try {
    hostname = new URL(url.trim()).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return { ok: false, message: 'Enter a valid HTTPS webhook URL.' };
  }
  if (isPrivateOrLocalHostname(hostname)) {
    return {
      ok: false,
      message: 'Private, loopback, or local webhook hosts are blocked.',
    };
  }
  let records: Array<{ address: string }>;
  try {
    records = await lookupHost(hostname);
  } catch {
    return { ok: false, message: 'Could not resolve webhook hostname.' };
  }
  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, message: 'Could not resolve webhook hostname.' };
  }
  for (const record of records) {
    if (!record?.address || isPrivateOrLocalHostname(record.address)) {
      return {
        ok: false,
        message:
          'Webhook host resolved to a private, loopback, or reserved IP address.',
      };
    }
  }
  return { ok: true };
}

export function validateGoogleSheetsRedirectLocation(
  location: string,
  baseUrl?: string
): { ok: true; url: string } | { ok: false; message: string } {
  try {
    const parsed = baseUrl
      ? new URL(location.trim(), baseUrl)
      : new URL(location.trim());
    if (parsed.protocol !== 'https:') {
      return { ok: false, message: 'Google Sheets redirect must use HTTPS.' };
    }
    if (parsed.port && parsed.port !== '443') {
      return {
        ok: false,
        message: 'Google Sheets redirect must use standard HTTPS port 443.',
      };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, message: 'Google Sheets redirect cannot include credentials.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'script.googleusercontent.com') {
      return {
        ok: false,
        message: `Blocked unapproved Google Sheets redirect host (${host}).`,
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, message: 'Invalid Google Sheets redirect Location header.' };
  }
}

export function maskWebhookUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.length > 22
      ? `${parsed.pathname.slice(0, 18)}***`
      : parsed.pathname;
    return `${parsed.origin}${path}${parsed.search ? '?***' : ''}`;
  } catch {
    return 'https://***';
  }
}

export function buildProviderRequestBody(
  provider: ConnectorProvider,
  event: AutomationEvent,
  payload: AutomationPayload
): Record<string, unknown> {
  const basePortalUrl = (payload.portalUrl || DEFAULT_PORTAL_URL).replace(
    /\/+$/,
    ''
  );
  const portalUrl = payload.displayId
    ? `${basePortalUrl}/?req=${encodeURIComponent(payload.displayId)}`
    : basePortalUrl;
  const headline = payload.displayId
    ? `${payload.displayId} · ${payload.title}`
    : payload.title;

  if (provider === 'google_chat') {
    return {
      text: `[VitaraRequestPortal] ${event}: ${headline} (${payload.status})`,
      cardsV2: [
        {
          cardId: `vrp-${Date.now()}`,
          card: {
            header: {
              title: headline.slice(0, 120),
              subtitle: `${payload.team} · Status: ${payload.status} · Timing: ${payload.timing}`,
            },
            sections: [
              {
                widgets: [
                  {
                    decoratedText: {
                      topLabel: 'Event',
                      text: event,
                    },
                  },
                  ...(payload.aiScore !== undefined && payload.aiScore !== null
                    ? [
                        {
                          decoratedText: {
                            topLabel: 'AI Alignment Score',
                            text: `${payload.aiScore}/100`,
                          },
                        },
                      ]
                    : []),
                  {
                    textParagraph: {
                      text: payload.summary.slice(0, 800),
                    },
                  },
                  {
                    buttonList: {
                      buttons: [
                        {
                          text: 'Open VitaraRequestPortal',
                          onClick: {
                            openLink: { url: portalUrl },
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    };
  }

  if (provider === 'slack') {
    return {
      text: `*${headline}* (${payload.status}) — ${payload.summary}`,
      blocks: [
        {
          type: 'header',
          text: { type: 'plain_text', text: headline.slice(0, 140) },
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Team:*\n${payload.team}` },
            { type: 'mrkdwn', text: `*Status:*\n${payload.status}` },
            { type: 'mrkdwn', text: `*Timing:*\n${payload.timing}` },
            {
              type: 'mrkdwn',
              text: `*AI Score:*\n${payload.aiScore ?? '—'}/100`,
            },
          ],
        },
        {
          type: 'section',
          text: { type: 'mrkdwn', text: payload.summary.slice(0, 1000) },
        },
      ],
    };
  }

  if (provider === 'microsoft_teams') {
    return {
      '@type': 'MessageCard',
      '@context': 'https://schema.org/extensions',
      themeColor: '0F5132',
      summary: headline,
      title: headline,
      text: `**${event}** | Team: ${payload.team} | Status: ${payload.status} | Timing: ${payload.timing}\n\n${payload.summary}`,
      potentialAction: [
        {
          '@type': 'OpenUri',
          name: 'Open VitaraRequestPortal',
          targets: [{ os: 'default', uri: portalUrl }],
        },
      ],
    };
  }

  if (provider === 'google_email') {
    return buildGoogleEmailPayload(event, payload, portalUrl);
  }

  if (provider === 'google_sheets') {
    return {
      action: 'upsert_request',
      event,
      displayId: payload.displayId ?? 'DIGEST',
      title: payload.title,
      team: payload.team,
      requesterName: payload.requesterName ?? payload.actorName ?? 'Vitara User',
      status: payload.status,
      timing: payload.timing,
      nextReview: payload.nextReview ?? '',
      aiScore: payload.aiScore ?? '',
      complianceCheck: Boolean(payload.complianceCheck),
      impactedUnits: (payload.impactedUnits ?? []).join(', '),
      latestUpdate: payload.summary,
      portalUrl,
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    event,
    source: 'VitaraRequestPortal',
    portalUrl,
    timestamp: new Date().toISOString(),
    data: payload,
  };
}

export async function dispatchToSingleConnector(
  db: Firestore,
  connector: StoredConnectorSecret,
  event: AutomationEvent,
  payload: AutomationPayload,
  options?: { lookupHost?: HostLookupFn }
): Promise<{ ok: boolean; statusCode: number; detail: string }> {
  const urlCheck = validateConnectorWebhookUrl(
    connector.webhookUrl,
    connector.provider
  );
  if (!urlCheck.ok) {
    return { ok: false, statusCode: 0, detail: urlCheck.message };
  }
  const dnsCheck = await validateConnectorResolvedIps(
    connector.webhookUrl,
    options?.lookupHost
  );
  if (!dnsCheck.ok) {
    return { ok: false, statusCode: 0, detail: dnsCheck.message };
  }

  const bodyObj = buildProviderRequestBody(connector.provider, event, payload);
  // Google Apps Script Web Apps cannot read custom HTTP headers in doPost(e),
  // so pass the configured shared secret in the JSON body for Apps Script connectors.
  const isAppsScriptConnector =
    connector.provider === 'google_sheets' ||
    connector.provider === 'google_email';
  if (isAppsScriptConnector && connector.signingSecret) {
    bodyObj.sharedSecret = connector.signingSecret;
  }
  if (
    connector.provider === 'google_email' &&
    Array.isArray(bodyObj.messages) &&
    bodyObj.messages.length === 0
  ) {
    return {
      ok: true,
      statusCode: 204,
      detail: 'No eligible email recipients resolved for this event.',
    };
  }
  const bodyJson = JSON.stringify(bodyObj);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Vitara-Event': event,
  };
  if (connector.signingSecret) {
    const sig = crypto
      .createHmac('sha256', connector.signingSecret)
      .update(bodyJson)
      .digest('hex');
    headers['X-Vitara-Signature'] = `sha256=${sig}`;
  }

  let ok = false;
  let statusCode = 0;
  let detail = '';

  try {
    const res = await fetch(connector.webhookUrl, {
      method: 'POST',
      headers,
      body: bodyJson,
      redirect: isAppsScriptConnector ? 'manual' : 'error',
      signal: AbortSignal.timeout(8000),
    });
    statusCode = res.status;

    if (isAppsScriptConnector && res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') ?? '';
      const redirectCheck = validateGoogleSheetsRedirectLocation(
        location,
        connector.webhookUrl
      );
      if (!redirectCheck.ok) {
        ok = false;
        detail = redirectCheck.message;
      } else {
        const redirectDnsCheck = await validateConnectorResolvedIps(
          redirectCheck.url,
          options?.lookupHost
        );
        if (!redirectDnsCheck.ok) {
          ok = false;
          detail = redirectDnsCheck.message;
        } else {
          const targetLabel =
            connector.provider === 'google_email'
              ? 'Email Relay'
              : 'Google Sheets';
          try {
            const echoRes = await fetch(redirectCheck.url, {
              method: 'GET',
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            });
            statusCode = echoRes.status;
            ok = echoRes.ok;
            detail = ok
              ? `Delivered ${event} to ${targetLabel} (HTTP ${echoRes.status}).`
              : `${targetLabel} redirect echo returned HTTP ${echoRes.status}.`;
          } catch {
            // Apps Script already executed doPost before issuing the 302 to script.googleusercontent.com
            ok = true;
            detail = `Delivered ${event} to ${targetLabel} (validated 302 redirect).`;
          }
        }
      }
    } else {
      ok = res.ok;
      detail = ok
        ? `Delivered ${event} (HTTP ${res.status}).`
        : `Remote returned HTTP ${res.status}.`;
    }
  } catch (err) {
    detail = err instanceof Error ? err.message : 'Network timeout or error';
  }

  const nowIso = new Date().toISOString();
  const isRestricted = payload.visibility === 'restricted';
  try {
    await db.collection('automation_logs').doc().set({
      connectorId: connector.id,
      connectorName: connector.name,
      provider: connector.provider,
      event,
      status: ok ? 'sent' : 'failed',
      // Never leak confidential request IDs or details into shared automation_logs
      detail: isRestricted
        ? ok
          ? `Delivered restricted ${event} notification.`
          : `Failed restricted ${event} notification.`
        : detail.slice(0, 400),
      requestDisplayId: isRestricted ? null : payload.displayId,
      createdAt: FieldValue.serverTimestamp(),
    });

    const pubRef = db.collection('integrations_public').doc('connectors');
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(pubRef);
      if (!snap.exists) return;
      const items = (snap.data()?.items ?? []) as Array<Record<string, unknown>>;
      const updated = items.map((item) =>
        item.id === connector.id
          ? {
              ...item,
              lastStatus: ok ? 'ok' : 'error',
              lastDispatchedAt: nowIso,
            }
          : item
      );
      tx.set(pubRef, { items: updated, updatedAt: nowIso }, { merge: true });
    });
  } catch {
    // Logging failure should never crash mutations
  }

  return { ok, statusCode, detail };
}

export async function dispatchAutomationEvent(
  db: Firestore,
  event: AutomationEvent,
  payload: AutomationPayload
): Promise<void> {
  const isRestricted = payload.visibility === 'restricted';
  const hasEmailTargets =
    Boolean(payload.emailRecipients && payload.emailRecipients.length > 0) ||
    Boolean(payload.requesterEmail);
  // Restricted requests never dispatch to shared tools and skip Firestore completely
  // unless explicit authorized individual email targets are provided.
  if (isRestricted && !hasEmailTargets) {
    return;
  }
  try {
    const snap = await db.collection('meta').doc('integrations_secrets').get();
    if (!snap.exists) return;
    const connectors = (snap.data()?.items ?? []) as StoredConnectorSecret[];
    const matching = connectors.filter(
      (c) =>
        c.enabled &&
        // Restricted requests may ONLY dispatch via direct authorized-recipient Email Relay, never shared channels/sheets
        (!isRestricted || c.provider === 'google_email') &&
        c.events.includes(event) &&
        (c.teamFilter === 'ALL' ||
          c.teamFilter === payload.team ||
          (payload.impactedUnits ?? []).includes(c.teamFilter))
    );
    if (matching.length === 0) return;

    await Promise.allSettled(
      matching.map((c) => dispatchToSingleConnector(db, c, event, payload))
    );
  } catch {
    // Automations must never block core request mutations
  }
}
