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
  summary: string;
  actorName?: string;
  requesterName?: string;
  impactedUnits?: string[];
  complianceCheck?: boolean;
  nextReview?: string | null;
  portalUrl?: string;
  visibility?: 'team' | 'restricted';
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
  // so pass the configured shared secret in the JSON body for google_sheets connectors.
  if (connector.provider === 'google_sheets' && connector.signingSecret) {
    bodyObj.sharedSecret = connector.signingSecret;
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
    const isGoogleSheets = connector.provider === 'google_sheets';
    const res = await fetch(connector.webhookUrl, {
      method: 'POST',
      headers,
      body: bodyJson,
      redirect: isGoogleSheets ? 'manual' : 'error',
      signal: AbortSignal.timeout(8000),
    });
    statusCode = res.status;

    if (isGoogleSheets && res.status >= 300 && res.status < 400) {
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
          try {
            const echoRes = await fetch(redirectCheck.url, {
              method: 'GET',
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            });
            statusCode = echoRes.status;
            ok = echoRes.ok;
            detail = ok
              ? `Delivered ${event} to Google Sheets (HTTP ${echoRes.status}).`
              : `Google Sheets redirect echo returned HTTP ${echoRes.status}.`;
          } catch {
            // Apps Script already executed doPost before issuing the 302 to script.googleusercontent.com
            ok = true;
            detail = `Delivered ${event} to Google Sheets (validated 302 redirect).`;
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
  try {
    await db.collection('automation_logs').doc().set({
      connectorId: connector.id,
      connectorName: connector.name,
      provider: connector.provider,
      event,
      status: ok ? 'sent' : 'failed',
      detail: detail.slice(0, 400),
      requestDisplayId: payload.displayId,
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
  if (payload.visibility === 'restricted') {
    return;
  }
  try {
    const snap = await db.collection('meta').doc('integrations_secrets').get();
    if (!snap.exists) return;
    const connectors = (snap.data()?.items ?? []) as StoredConnectorSecret[];
    const matching = connectors.filter(
      (c) =>
        c.enabled &&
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
