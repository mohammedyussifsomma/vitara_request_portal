export const DEFAULT_VITARA_GOOGLE_FORM_URL =
  'https://docs.google.com/forms/d/1Fd0D1iCeKgxHeExyLfMELvdVPAc_Exa51Vt59xtEWFQ/viewform';

export const TREESYT_FORM_QUESTIONS = [
  'Email',
  'Name of feature requester',
  'What problem are you facing that this feature/change would solve?',
  'What specific outcome do you expect from this feature/change?',
  'Are there any similar features you’ve seen or used elsewhere that could serve as a model?',
  'What would be the consequences if this feature/change isn’t implemented?',
] as const;

export interface TreesytFormInput {
  requesterName: string;
  requesterEmail?: string;
  problemSummary: string;
  expectedOutcome?: string;
  referenceModel?: string;
  consequences?: string;
}

export function composeTreesytFormRequest(input: TreesytFormInput): {
  title: string;
  problem: string;
  requesterName: string;
} {
  const requesterEmail = input.requesterEmail?.trim() ?? '';
  const requesterName = (
    input.requesterName.trim() ||
    (requesterEmail ? requesterEmail.split('@')[0] : '') ||
    'Google Form Requester'
  ).slice(0, 80);

  const problemSummary = input.problemSummary.trim();
  const expectedOutcome = input.expectedOutcome?.trim() ?? '';
  const referenceModel = input.referenceModel?.trim() ?? '';
  const consequences = input.consequences?.trim() ?? '';

  const headlineSource =
    problemSummary || expectedOutcome || 'TREESYT Feature Request';
  const firstLine = headlineSource.split(/\r?\n/)[0].trim();
  const collapsed = headlineSource.replace(/\s+/g, ' ').trim();
  const title = (firstLine.length >= 3 ? firstLine : collapsed).slice(0, 160);

  const sections: string[] = [];
  if (problemSummary) {
    sections.push(`Problem: ${problemSummary}`);
  }
  if (expectedOutcome) {
    sections.push(`Expected outcome: ${expectedOutcome}`);
  }
  if (referenceModel) {
    sections.push(`Similar features / model: ${referenceModel}`);
  }
  if (consequences) {
    sections.push(`Consequences if not implemented: ${consequences}`);
  }

  return {
    title,
    problem: (sections.join('\n\n') || title).slice(0, 3000),
    requesterName,
  };
}

export function buildTreesytFormAppsScript(
  webhookUrl: string,
  securityKey?: string | null
): string {
  const safeUrl = webhookUrl.trim().replace(/'/g, "\\'");
  const resolvedKey =
    securityKey && securityKey.trim().length > 0
      ? securityKey.trim()
      : 'PASTE_YOUR_SECURITY_KEY_HERE';
  const safeKey = resolvedKey.replace(/'/g, "\\'");

  return `// TREESYT FEATURE REQUEST -> VitaraRequestPortal Connector
// Paste into Google Form -> More (⋮) -> Script editor, then add an "On form submit" trigger for onFormSubmit.
const PORTAL_URL = '${safeUrl}';
const SECURITY_KEY = '${safeKey}';

function buildPayloadFromResponse_(response) {
  const requesterEmail = String(response.getRespondentEmail() || '').trim();
  let requesterName = '';
  let problemSummary = '';
  let expectedOutcome = '';
  let referenceModel = '';
  let consequences = '';
  let team = '';
  let priority = '';
  const extraNotes = [];

  const items = response.getItemResponses();
  for (let i = 0; i < items.length; i++) {
    const qTitle = String(items[i].getItem().getTitle() || '').trim();
    const qLower = qTitle.toLowerCase();
    const raw = items[i].getResponse();
    const answer = Array.isArray(raw)
      ? raw.join(', ').trim()
      : String(raw || '').trim();
    if (!answer) continue;

    if (qLower.indexOf('name of feature requester') !== -1 || qLower.indexOf('requester') !== -1) {
      requesterName = answer;
    } else if (qLower.indexOf('what problem') !== -1 || qLower.indexOf('problem') !== -1) {
      problemSummary = answer;
    } else if (qLower.indexOf('specific outcome') !== -1 || qLower.indexOf('outcome') !== -1) {
      expectedOutcome = answer;
    } else if (
      qLower.indexOf('similar features') !== -1 ||
      qLower.indexOf('serve as a model') !== -1 ||
      qLower.indexOf('model') !== -1
    ) {
      referenceModel = answer;
    } else if (qLower.indexOf('consequences') !== -1) {
      consequences = answer;
    } else if (
      qLower.indexOf('team') !== -1 ||
      qLower.indexOf('unit') !== -1 ||
      qLower.indexOf('department') !== -1
    ) {
      team = answer;
    } else if (qLower.indexOf('priority') !== -1 || qLower.indexOf('urgency') !== -1) {
      priority = answer;
    } else {
      extraNotes.push(qTitle + ': ' + answer);
    }
  }

  const baseProblem = problemSummary || expectedOutcome || 'TREESYT Feature Request';
  const fullProblem = extraNotes.length > 0
    ? baseProblem + '\\n\\n' + extraNotes.join('\\n')
    : baseProblem;
  const firstLine = baseProblem.split(/\\r?\\n/)[0].trim();
  const collapsed = baseProblem.replace(/\\s+/g, ' ').trim();
  const resolvedTitle = (firstLine.length >= 3 ? firstLine : collapsed).slice(0, 160);

  return {
    formResponseId: response.getId(),
    title: resolvedTitle,
    problem: fullProblem.slice(0, 4000),
    ...(expectedOutcome ? { expectedOutcome: expectedOutcome.slice(0, 2000) } : {}),
    ...(referenceModel ? { referenceModel: referenceModel.slice(0, 1500) } : {}),
    ...(consequences ? { consequences: consequences.slice(0, 1500) } : {}),
    ...(requesterName ? { requesterName: requesterName.slice(0, 80) } : {}),
    ...(requesterEmail ? { requesterEmail: requesterEmail.slice(0, 200) } : {}),
    ...(team ? { team: team } : {}),
    ...(priority ? { priority: priority } : {})
  };
}

function sendResponseToPortal_(response) {
  const payload = buildPayloadFromResponse_(response);
  const res = UrlFetchApp.fetch(PORTAL_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Vitara-Intake-Secret': SECURITY_KEY },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  Logger.log('Portal response (' + res.getResponseCode() + '): ' + res.getContentText());
  return res;
}

function onFormSubmit(e) {
  if (!e || !e.response) {
    throw new Error('Run onFormSubmit via an "On form submit" trigger, or run backfillExistingFormResponses() manually.');
  }
  sendResponseToPortal_(e.response);
}

// Optional: Run once in Apps Script to import past submissions already stored in this form.
function backfillExistingFormResponses() {
  const responses = FormApp.getActiveForm().getResponses();
  Logger.log('Importing ' + responses.length + ' existing form response(s)...');
  for (let i = 0; i < responses.length; i++) {
    sendResponseToPortal_(responses[i]);
    Utilities.sleep(250);
  }
}`;
}
