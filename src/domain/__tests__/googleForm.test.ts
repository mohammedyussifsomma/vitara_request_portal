import { describe, expect, it } from 'vitest';
import {
  buildTreesytFormAppsScript,
  composeTreesytFormRequest,
  DEFAULT_VITARA_GOOGLE_FORM_URL,
  TREESYT_FORM_QUESTIONS,
} from '../googleForm';
import { inferTeamFromText } from '../../../functions/src/aiEngine';
import { googleFormWebhookSchema } from '../../../functions/src/schemas';

describe('TREESYT Feature Request Google Form integration', () => {
  it('points default Google Form URL to the real Vitara TREESYT form', () => {
    expect(DEFAULT_VITARA_GOOGLE_FORM_URL).toBe(
      'https://docs.google.com/forms/d/1Fd0D1iCeKgxHeExyLfMELvdVPAc_Exa51Vt59xtEWFQ/viewform'
    );
    expect(TREESYT_FORM_QUESTIONS.length).toBe(6);
  });

  it('builds Apps Script with live security key, title mapping, and backfill helper', () => {
    const withPlaceholder = buildTreesytFormAppsScript(
      'https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook?env=staging'
    );
    expect(withPlaceholder).toContain(
      "const PORTAL_URL = 'https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook?env=staging';"
    );
    expect(withPlaceholder).toContain(
      "const SECURITY_KEY = 'PASTE_YOUR_SECURITY_KEY_HERE';"
    );
    expect(withPlaceholder).toContain('function onFormSubmit(e)');
    expect(withPlaceholder).toContain('function backfillExistingFormResponses()');
    expect(withPlaceholder).toContain('name of feature requester');
    expect(withPlaceholder).toContain('what problem');
    expect(withPlaceholder).toContain('specific outcome');
    expect(withPlaceholder).toContain('similar features');
    expect(withPlaceholder).toContain('consequences');

    const withLiveKey = buildTreesytFormAppsScript(
      'https://us-central1-treesyt-3bac7.cloudfunctions.net/vrpGoogleFormWebhook',
      'abc123livekey'
    );
    expect(withLiveKey).toContain("const SECURITY_KEY = 'abc123livekey';");
    expect(withLiveKey).not.toContain('PASTE_YOUR_SECURITY_KEY_HERE');
  });

  it('composes clean structured title and problem text from form fields', () => {
    const longProblem = `${'A'.repeat(180)}\nSecond line detail`;
    const composed = composeTreesytFormRequest({
      requesterName: '   ',
      requesterEmail: 'ama.mensah@vitara.ag',
      problemSummary: longProblem,
      expectedOutcome: 'Faster warehouse reconciliation',
      referenceModel: 'TreeSyt PRE dashboard',
      consequences: 'Delayed end-of-month close',
    });

    expect(composed.requesterName).toBe('ama.mensah');
    expect(composed.title.length).toBe(160);
    expect(composed.problem).toContain('Problem:');
    expect(composed.problem).toContain(
      'Expected outcome: Faster warehouse reconciliation'
    );
    expect(composed.problem).toContain(
      'Similar features / model: TreeSyt PRE dashboard'
    );
    expect(composed.problem).toContain(
      'Consequences if not implemented: Delayed end-of-month close'
    );
    // H2: Email PII must NOT be embedded into team-visible problem text
    expect(composed.problem).not.toContain('ama.mensah@vitara.ag');
    expect(composed.problem).not.toContain('Requester email:');

    const minimal = composeTreesytFormRequest({
      requesterName: 'Kofi',
      problemSummary: '',
      expectedOutcome: 'Auto-sync offline receipts',
    });
    expect(minimal.title).toBe('Auto-sync offline receipts');
    expect(minimal.problem).toBe('Expected outcome: Auto-sync offline receipts');
  });
});

describe('Backend Google Form webhook schema & team inference', () => {
  it('accepts TREESYT form payloads without team or priority', () => {
    const parsed = googleFormWebhookSchema.safeParse({
      formResponseId: '2_ABaOnud_test123',
      title: 'Warehouse bag reconciliation alerts',
      problem: 'Inventory officers lose time comparing dispatch logs manually.',
      expectedOutcome: 'Automatic variance alert per warehouse transfer.',
      referenceModel: 'TreeSyt PRE reconciliation',
      consequences: 'Stock leakage goes unnoticed until month end.',
      requesterName: 'Michael Kyei',
      requesterEmail: 'michael.kyei@vitara.ag',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.team).toBeUndefined();
      expect(parsed.data.priority).toBe('Not yet assigned');
      expect(parsed.data.impactedUnits).toEqual([]);
    }
  });

  it('ignores blank team/email strings and rejects empty submissions', () => {
    const blankFields = googleFormWebhookSchema.safeParse({
      title: 'Offline form sync fix',
      team: '   ',
      requesterEmail: '',
      priority: '',
    });
    expect(blankFields.success).toBe(true);
    if (blankFields.success) {
      expect(blankFields.data.team).toBeUndefined();
      expect(blankFields.data.requesterEmail).toBeUndefined();
      expect(blankFields.data.priority).toBe('Not yet assigned');
    }

    const emptySubmission = googleFormWebhookSchema.safeParse({
      requesterName: 'Someone',
    });
    expect(emptySubmission.success).toBe(false);
  });

  it('infers team accurately from request keywords with Ops default', () => {
    expect(
      inferTeamFromText('Warehouse inbound PRE bag stock transfer variance')
    ).toBe('Logistics');
    expect(
      inferTeamFromText('Automated invoice payout reconciliation for aggregators')
    ).toBe('Finance');
    expect(inferTeamFromText('Improve readability of help banner')).toBe('Ops');
  });
});
