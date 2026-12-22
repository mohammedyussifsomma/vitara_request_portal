/**
 * Ready-to-paste Google Apps Script Web App for VitaraRequestPortal
 * automated email notifications (Product Admins, Super Admins, impacted Unit Leads,
 * and Requester confirmation receipts).
 */
export function buildVitaraEmailRelayAppsScript(): string {
  return `// 1. Go to https://script.google.com (signed in with a @vitara.ag account) -> New Project
// 2. Paste this script, set SHARED_SECRET to match the Signing Secret you enter in VitaraRequestPortal
// 3. Click Deploy -> New deployment -> Web app
//    - Execute as: Me (@vitara.ag)
//    - Who has access: Anyone
// 4. Copy the /exec Web App URL into AI & Tools -> Automations -> Email Notifications (Google Apps Script)

const SHARED_SECRET = 'REPLACE_WITH_YOUR_SHARED_SECRET';
const SENDER_NAME = 'Vitara Request Portal';
const ALLOWED_DOMAINS = ['@vitara.ag', '@sommalife.com'];

function isAllowedRecipient(email) {
  if (!email || typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  return ALLOWED_DOMAINS.some((domain) => clean.endsWith(domain));
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (
      SHARED_SECRET &&
      SHARED_SECRET !== 'REPLACE_WITH_YOUR_SHARED_SECRET' &&
      payload.sharedSecret !== SHARED_SECRET
    ) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Unauthorized' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    let sentCount = 0;

    messages.forEach((msg) => {
      const recipients = (Array.isArray(msg.to) ? msg.to : [])
        .map((r) => String(r || '').trim().toLowerCase())
        .filter((r, idx, arr) => isAllowedRecipient(r) && arr.indexOf(r) === idx);

      if (recipients.length === 0 || !msg.subject) return;

      const options = {
        name: SENDER_NAME,
        htmlBody: String(msg.htmlBody || ''),
        noReply: true,
      };

      if (msg.kind === 'stakeholders' && recipients.length > 1) {
        // Send to first stakeholder with remaining stakeholders in BCC to keep inbox headers tidy
        MailApp.sendEmail({
          to: recipients[0],
          bcc: recipients.slice(1).join(','),
          subject: String(msg.subject),
          body: String(msg.textBody || ''),
          ...options,
        });
      } else {
        MailApp.sendEmail({
          to: recipients.join(','),
          subject: String(msg.subject),
          body: String(msg.textBody || ''),
          ...options,
        });
      }
      sentCount += 1;
    });

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, sentCount })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}`;
}
