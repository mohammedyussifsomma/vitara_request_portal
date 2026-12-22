// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminUsersTab } from '@/components/AdminUsersTab';
import { DeclineModal } from '@/components/DeclineModal';
import { FieldIssuesTab } from '@/components/FieldIssuesTab';
import { IntakeTab } from '@/components/IntakeTab';
import { LanguageProvider } from '@/components/LanguageProvider';
import { PortalChatbot } from '@/components/PortalChatbot';
import { ProductHubTab } from '@/components/ProductHubTab';
import { RequestsTab } from '@/components/RequestsTab';
import { SubmitRequestModal } from '@/components/SubmitRequestModal';
import { UpdateRequestModal } from '@/components/UpdateRequestModal';
import { VisionTab } from '@/components/VisionTab';
import * as firebaseAi from '@/lib/firebaseAi';
import {
  SEED_AI_SETTINGS,
  SEED_AUTOMATION_LOGS,
  SEED_CONNECTORS,
  SEED_FRAMEWORK,
  SEED_HISTORY,
  SEED_INTAKE_LOGS,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_VISION,
} from '../seedData';
import { buildSandboxIssuesReport } from '../seedIssuesData';
import type { RequestRecord, UserProfile } from '../types';

// Radix checkboxes measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
});

function wrap(node: React.ReactElement) {
  return render(React.createElement(LanguageProvider, null, node));
}

describe('UI Component Audit Regressions', () => {
  it('UpdateRequestModal auto-downgrades legacy Backlog + committed records and shows an honest timing warning', async () => {
    const legacyRecord: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'legacy-backlog-committed',
      displayId: 'REQ-950',
      status: 'Backlog',
      timingType: 'committed',
      timingLabel: '15 Jan 2027',
      timingEndDate: '2027-01-15',
      nextReview: null,
    };

    const onSave = vi.fn(async (_input: Record<string, unknown>) => {});
    const onClose = vi.fn();

    wrap(
      React.createElement(UpdateRequestModal, {
        request: legacyRecord,
        prds: SEED_PRDS,
        roadmap: SEED_ROADMAP,
        onClose,
        onSave,
      })
    );

    // Warning banner explaining auto-downgrade is rendered
    expect(
      screen.getByText(/This legacy record had a committed date while unscheduled/i)
    ).toBeTruthy();

    // Committed date button is disabled AND NOT selected; Provisional estimate is selected
    const committedBtn = screen.getByRole('button', {
      name: /Committed date/i,
    }) as HTMLButtonElement;
    expect(committedBtn.disabled).toBe(true);
    expect(committedBtn.getAttribute('aria-pressed')).toBe('false');

    const provisionalBtn = screen.getByRole('button', {
      name: /Provisional estimate/i,
    }) as HTMLButtonElement;
    expect(provisionalBtn.getAttribute('aria-pressed')).toBe('true');

    // Providing a valid reason allows saving cleanly without fighting a broken disabled state
    const reasonInput = screen.getByPlaceholderText(
      /Explain what changed and why/i
    );
    fireEvent.change(reasonInput, {
      target: { value: 'Adjusted legacy backlog timing to provisional estimate.' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Save & Notify Watchers/i })
    );

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      requestId: 'legacy-backlog-committed',
      status: 'Backlog',
      timingType: 'provisional',
      timingLabel: '15 Jan 2027',
    });
  });

  it('DeclineModal allows 600-character compliance decline reasons by truncating complianceNote to 500 chars', async () => {
    const req = SEED_REQUESTS.find((r) => r.status === 'Under review')!;
    const onConfirm = vi.fn(
      async (_input: {
        requestId: string;
        reason: string;
        complianceCheck?: boolean;
        complianceNote?: string | null;
      }) => {}
    );
    const onClose = vi.fn();

    wrap(
      React.createElement(DeclineModal, {
        request: req,
        onClose,
        onConfirm,
      })
    );

    const longReason = 'Compliance review detail: ' + 'x'.repeat(600);
    const textarea = screen.getByPlaceholderText(/Cannot proceed under Vitara/i);
    fireEvent.change(textarea, { target: { value: longReason } });

    const complianceCheckbox = screen.getByRole('checkbox') as HTMLInputElement;
    if (!complianceCheckbox.checked) {
      fireEvent.click(complianceCheckbox);
    }

    fireEvent.click(screen.getByRole('button', { name: /Decline request/i }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    const payload = onConfirm.mock.calls[0]?.[0];
    expect(payload).toBeDefined();
    expect(payload!.reason.length).toBe(longReason.length);
    expect(payload!.complianceCheck).toBe(true);
    expect(payload!.complianceNote?.length).toBe(500);
  });

  it('AdminUsersTab clears previous email when loading a user without a resolved email into the edit form', () => {
    const users: UserProfile[] = [
      {
        uid: 'u-with-email',
        displayName: 'Alice Mensah',
        email: 'alice@vitara.ag',
        role: 'admin',
        unit: null,
        permissions: [],
        updatedAt: '2026-12-20T00:00:00Z',
      },
      {
        uid: 'u-no-email',
        displayName: 'Unresolved User',
        email: null,
        role: 'employee',
        unit: null,
        permissions: [],
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ];

    wrap(
      React.createElement(AdminUsersTab, {
        users,
        roleInvites: [],
        isSuperAdmin: true,
        isStaging: true,
        isLive: false,
        onAssignRole: vi.fn(async () => {}),
        onDeleteInvite: vi.fn(async () => {}),
        onSeedData: vi.fn(async () => {}),
      })
    );

    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i });
    expect(editButtons.length).toBe(2);

    const emailInput = screen.getByPlaceholderText(
      'colleague@vitara.ag'
    ) as HTMLInputElement;

    fireEvent.click(editButtons[0]);
    expect(emailInput.value).toBe('alice@vitara.ag');

    fireEvent.click(editButtons[1]);
    expect(emailInput.value).toBe('');
  });

  it('RequestsTab hides Draft Product Spec with AI on restricted requests and matches French team/status search terms', () => {
    const restricted = SEED_REQUESTS.find((r) => r.visibility === 'restricted')!;
    const commonProps = {
      requests: SEED_REQUESTS,
      prds: SEED_PRDS,
      roadmap: SEED_ROADMAP,
      vision: SEED_VISION,
      aiSettings: SEED_AI_SETTINGS,
      persona: {
        uid: 'admin-1',
        displayName: 'Product Lead',
        email: 'product@vitara.ag',
        role: 'admin' as const,
        unit: null,
        permissions: [],
        isLive: false,
      },
      isAdmin: true,
      isLive: false,
      openCount: 10,
      needsUpdateCount: 2,
      avgAlignment: 74,
      sandboxHistory: SEED_HISTORY,
      selectedRequestId: restricted.id,
      onSelectRequest: vi.fn(),
      search: 'Logistique',
      teamFilter: 'ALL',
      timingFilter: 'ALL' as const,
      statusFilter: 'ALL' as const,
      minAiScore: 0,
      onStatusFilterChange: vi.fn(),
      onTeamFilterChange: vi.fn(),
      onResetTopFilters: vi.fn(),
      onOpenSubmitModal: vi.fn(),
      onEdit: vi.fn(),
      onDecline: vi.fn(),
      onWithdraw: vi.fn(),
      onToggleWatch: vi.fn(async () => {}),
      onRespondUnit: vi.fn(async () => {}),
      onRescore: vi.fn(async () => {}),
      onDraftPrd: vi.fn(async () => {}),
      onError: vi.fn(),
    };

    wrap(React.createElement(RequestsTab, commonProps));

    // Restricted request details open in shadcn Dialog and must NOT offer "Draft Product Spec with AI"
    expect(screen.getByRole('dialog', { name: restricted.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Draft Product Spec with AI/i })).toBeNull();

    // French team search "Logistique" finds Logistics requests (cards rendered by default)
    const articles = document.querySelectorAll('article[data-request-id]');
    expect(articles.length).toBeGreaterThan(0);

    // Cards are the default view; switching to Table renders the shadcn Table
    cleanup();
    commonProps.onSelectRequest.mockClear();
    const target = SEED_REQUESTS.find((r) => r.visibility === 'team')!;
    wrap(
      React.createElement(RequestsTab, {
        ...commonProps,
        search: '',
        selectedRequestId: null,
      })
    );
    expect(document.querySelectorAll('article[data-request-id]').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: target.title }));
    expect(commonProps.onSelectRequest).toHaveBeenCalledTimes(1);
    expect(commonProps.onSelectRequest).toHaveBeenCalledWith(target.id);
    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(`watch(ing)? ${target.displayId}$`, 'i'),
      })
    );
    expect(commonProps.onToggleWatch).toHaveBeenCalledWith(target.id);
    expect(commonProps.onSelectRequest).toHaveBeenCalledTimes(1);

    // Switch to Table view and verify shadcn Table renders cleanly
    fireEvent.click(screen.getByRole('button', { name: /^Table$/i }));
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('ProductHubTab hides restricted requests from Linked Requests picker and clamps uploaded PRD filename to 160 chars', async () => {
    const restricted = SEED_REQUESTS.find((r) => r.visibility === 'restricted')!;
    const teamReq = SEED_REQUESTS.find((r) => r.visibility === 'team')!;

    wrap(
      React.createElement(ProductHubTab, {
        prds: SEED_PRDS,
        roadmap: SEED_ROADMAP,
        framework: SEED_FRAMEWORK,
        requests: [restricted, teamReq],
        aiSettings: SEED_AI_SETTINGS,
        isAdmin: true,
        isLive: false,
        onUpsertPrd: vi.fn(async () => {}),
        onIngestRoadmap: vi.fn(async () => 0),
        onUpdateFramework: vi.fn(async () => {}),
        onJumpToRequest: vi.fn(),
      })
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Add \/ Upload Product Spec/i })
    );

    // Team request is selectable; restricted request MUST NOT appear anywhere in picker or viewer
    expect(
      screen.getAllByRole('button', { name: teamReq.displayId }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByRole('button', { name: restricted.displayId })
    ).toBeNull();

    // Upload a file with a 210-char name and verify prdTitle is clamped to <= 160 chars
    const fileInput = document.querySelector(
      'input[type="file"][accept=".md,.txt"]'
    ) as HTMLInputElement;
    const longName = 'A'.repeat(210) + '.md';
    const mockFile = {
      name: longName,
      text: async () => 'Sample PRD content with enough details to pass.',
    } as unknown as File;
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      const titleInput = screen.getByPlaceholderText(
        /Product Spec Title/i
      ) as HTMLInputElement;
      expect(titleInput.value.length).toBe(160);
    });
  });

  it('SubmitRequestModal keeps Auto-fill local (useLiveFirebaseAi=false) when visibility is Restricted', async () => {
    const draftSpy = vi
      .spyOn(firebaseAi, 'draftRequestWithFirebaseAi')
      .mockResolvedValue({
        title: 'Local confidential draft',
        problem: 'Drafted deterministically without external AI.',
        team: 'Finance',
        priority: 'Requester scored P1',
        impactedUnits: ['Finance'],
        engine: 'Vitara AI',
      });

    try {
      wrap(
        React.createElement(SubmitRequestModal, {
          open: true,
          onClose: vi.fn(),
          vision: SEED_VISION,
          roadmap: SEED_ROADMAP,
          framework: SEED_FRAMEWORK,
          aiSettings: SEED_AI_SETTINGS,
          isLive: true,
          onSubmit: vi.fn(async () => {}),
        })
      );

      // Switch visibility select to 'restricted'
      const selects = document.querySelectorAll('select');
      const visibilitySelect = selects[2] as HTMLSelectElement;
      fireEvent.change(visibilitySelect, { target: { value: 'restricted' } });

      const roughInput = screen.getByPlaceholderText(/Paste a message or idea/i);
      fireEvent.change(roughInput, {
        target: {
          value: 'Confidential write-off threshold change for Finance leadership',
        },
      });

      fireEvent.click(screen.getByRole('button', { name: /Auto-fill/i }));

      await waitFor(() => {
        expect(draftSpy).toHaveBeenCalledTimes(1);
      });
      // 6th argument (useLiveFirebaseAi) MUST be false even though isLive is true!
      expect(draftSpy.mock.calls[0][5]).toBe(false);
    } finally {
      draftSpy.mockRestore();
    }
  });

  it('IntakeTab handles clipboard rejection without falsely showing Copied and reports error on failure', async () => {
    const onError = vi.fn();
    const origClipboard = navigator.clipboard;
    const origExec = document.execCommand;

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw new Error('Clipboard permission denied');
        }),
      },
    });
    document.execCommand = vi.fn(() => false);

    try {
      wrap(
        React.createElement(IntakeTab, {
          intakeSettings: {
            googleFormUrl: 'https://docs.google.com/forms/d/test/viewform',
            hasSecret: true,
            updatedAt: '2026-12-20T00:00:00Z',
          },
          intakeLogs: SEED_INTAKE_LOGS,
          aiSettings: SEED_AI_SETTINGS,
          connectors: SEED_CONNECTORS,
          automationLogs: SEED_AUTOMATION_LOGS,
          requests: SEED_REQUESTS,
          roadmap: SEED_ROADMAP,
          vision: SEED_VISION,
          isAdmin: true,
          isSuperAdmin: true,
          isLive: false,
          onOpenSubmitModal: vi.fn(),
          onSimulateGoogleForm: vi.fn(async () => {}),
          onConfigureIntake: vi.fn(async () => null),
          onConfigureAiSettings: vi.fn(async () => {}),
          onUpsertConnector: vi.fn(async () => {}),
          onDeleteConnector: vi.fn(async () => {}),
          onTestConnector: vi.fn(async () => ({
            ok: true,
            statusCode: 200,
            detail: 'OK',
          })),
          onBulkImportRequests: vi.fn(async () => ({
            count: 0,
            displayIds: [],
          })),
          onImportGoogleDoc: vi.fn(async () => ({
            ok: true,
            target: 'prd',
            title: 'Test',
            chars: 20,
          })),
          onRunAutomationSweep: vi.fn(async () => ({
            openCount: 0,
            staleCount: 0,
            pendingUnits: [],
            summary: 'OK',
          })),
          onError,
        })
      );

      // 1) Test AI Digest copy failure -> calls onError and never lies "Copied!"
      fireEvent.click(screen.getByRole('button', { name: /Draft with AI/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Copy digest/i })).toBeTruthy();
      });
      fireEvent.click(screen.getByRole('button', { name: /Copy digest/i }));
      await waitFor(() => {
        expect(onError).toHaveBeenCalledTimes(1);
      });
      expect(screen.queryByText(/^Copied!$/i)).toBeNull();

      // 2) Test Google Sheets script copy failure -> calls onError and never lies "Copied"
      fireEvent.click(
        screen.getByRole('button', { name: /Connected Tools/i })
      );
      fireEvent.click(screen.getByRole('button', { name: /Copy script/i }));
      await waitFor(() => {
        expect(onError).toHaveBeenCalledTimes(2);
      });
      expect(screen.queryByText(/^Copied$/i)).toBeNull();

      // 3) Test Google Forms script copy fallback succeeding via execCommand
      document.execCommand = vi.fn(() => true);
      fireEvent.click(screen.getByRole('button', { name: /Google Forms/i }));
      fireEvent.click(screen.getByRole('button', { name: /Copy script/i }));
      await waitFor(() => {
        expect(screen.getByText(/^Copied$/i)).toBeTruthy();
      });
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: origClipboard,
      });
      document.execCommand = origExec;
    }
  });

  it('VisionTab clamps uploaded document filename to 120 chars and localizes Remove priority aria-label in French', async () => {
    window.localStorage.setItem('vitara_portal_locale_v1', 'fr-CI');
    try {
      wrap(
        React.createElement(VisionTab, {
          vision: SEED_VISION,
          requests: SEED_REQUESTS,
          isAdmin: true,
          onSaveVision: vi.fn(async () => {}),
        })
      );

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Modifier Vision et priorités/i })
        ).toBeTruthy();
      });

      fireEvent.click(
        screen.getByRole('button', { name: /Modifier Vision et priorités/i })
      );

      // Localized French aria-label on Remove priority button
      const firstTitle = SEED_VISION.topPriorities[0].title;
      expect(
        screen.getByRole('button', {
          name: `Retirer la priorité ${firstTitle}`,
        })
      ).toBeTruthy();

      // Upload file with 180-char filename -> clamped to 120 chars
      const fileInput = document.querySelector(
        'input[type="file"][accept=".md,.txt"]'
      ) as HTMLInputElement;
      const longFilename = 'V'.repeat(180) + '.md';
      const mockFile = {
        name: longFilename,
        text: async () => 'Contenu de la vision stratégique Vitara pour 2027.',
      } as unknown as File;
      fireEvent.change(fileInput, { target: { files: [mockFile] } });

      await waitFor(() => {
        expect(
          screen.getByText(
            `Contenu du document Vision (${longFilename.slice(0, 120)})`
          )
        ).toBeTruthy();
      });
    } finally {
      window.localStorage.removeItem('vitara_portal_locale_v1');
    }
  });

  it('FieldIssuesTab indexes localized French service area names in Connection Errors search and promotes requests in French', async () => {
    window.localStorage.setItem('vitara_portal_locale_v1', 'fr-CI');
    const report = buildSandboxIssuesReport('default', 30);
    const onPromote = vi.fn();

    try {
      wrap(
        React.createElement(FieldIssuesTab, {
          aiSettings: SEED_AI_SETTINGS,
          isLive: false,
          canPromote: true,
          onAnalyze: vi.fn(async () => report),
          onPromoteToRequest: onPromote,
          onError: vi.fn(),
        })
      );

      await waitFor(() => {
        expect(
          screen.getAllByRole('button', { name: /Créer une demande/i }).length
        ).toBeGreaterThan(0);
      });

      // 1) Cluster Promote produces French title & problem
      fireEvent.click(
        screen.getAllByRole('button', { name: /Créer une demande/i })[0]
      );
      expect(onPromote).toHaveBeenCalledTimes(1);
      expect(onPromote.mock.calls[0][0].title).toContain(
        'Résoudre incident TreeSyt'
      );
      expect(onPromote.mock.calls[0][0].problem).toContain(
        'Créée depuis le regroupement'
      );

      // 2) User Reports Promote produces French title & problem
      fireEvent.click(
        screen.getByRole('button', { name: /^Signalements terrain \(/i })
      );
      await waitFor(() => {
        expect(
          screen.getAllByRole('button', { name: /^Créer demande$/i }).length
        ).toBeGreaterThan(0);
      });
      fireEvent.click(
        screen.getAllByRole('button', { name: /^Créer demande$/i })[0]
      );
      expect(onPromote).toHaveBeenCalledTimes(2);
      expect(onPromote.mock.calls[1][0].title).toContain('Signalement terrain');
      expect(onPromote.mock.calls[1][0].problem).toContain(
        'Créée depuis le signalement terrain'
      );

      // 3) Switch to Connection Errors tab, search by localized French service area name, and promote
      fireEvent.click(
        screen.getByRole('button', { name: /^Erreurs de connexion \(/i })
      );
      const searchInput = screen.getByPlaceholderText(
        /Rechercher par fonctionnalité/i
      );
      fireEvent.change(searchInput, {
        target: { value: 'Synchronisation achats et paiements' },
      });

      await waitFor(() => {
        expect(
          screen.queryByText(
            /Aucune erreur de connexion ne correspond à votre recherche/i
          )
        ).toBeNull();
      });

      const promoteEndpointBtns = screen.getAllByRole('button', {
        name: /Créer demande →/i,
      });
      fireEvent.click(promoteEndpointBtns[0]);
      expect(onPromote).toHaveBeenCalledTimes(3);
      expect(onPromote.mock.calls[2][0].title).toContain('Corriger TreeSyt');
      expect(onPromote.mock.calls[2][0].problem).toContain(
        'Les journaux de connexion mobile'
      );
    } finally {
      window.localStorage.removeItem('vitara_portal_locale_v1');
    }
  });

  it('UpdateRequestModal hides & clears linkedPrdIds and linkedRoadmapId when visibility is set to restricted', async () => {
    const teamRecord: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'team-with-prd',
      displayId: 'REQ-402',
      status: 'Under review',
      timingType: 'not_estimated',
      nextReview: 'Next weekly triage',
      visibility: 'team',
      linkedPrdIds: [SEED_PRDS[0].id],
      linkedRoadmapId: SEED_ROADMAP[0].id,
    };

    const onSave = vi.fn(async (_input: Record<string, unknown>) => {});
    wrap(
      React.createElement(UpdateRequestModal, {
        request: teamRecord,
        prds: SEED_PRDS,
        roadmap: SEED_ROADMAP,
        onClose: vi.fn(),
        onSave,
      })
    );

    // Initially team-wide: PRD code pill is visible
    expect(
      screen.getByRole('button', { name: SEED_PRDS[0].code })
    ).toBeTruthy();

    // Flip visibility to restricted -> PRD picker disappears, roadmap link clears & disables, confidentiality notice appears
    const selects = document.querySelectorAll('select');
    const visSelect = selects[selects.length - 1] as HTMLSelectElement;
    fireEvent.change(visSelect, { target: { value: 'restricted' } });

    expect(
      screen.queryByRole('button', { name: SEED_PRDS[0].code })
    ).toBeNull();
    expect(
      screen.getByText(
        /Restricted requests cannot be linked to shared Product Specs/i
      )
    ).toBeTruthy();

    const reasonInput = screen.getByPlaceholderText(
      /Explain what changed and why/i
    );
    fireEvent.change(reasonInput, {
      target: { value: 'Escalated to confidential restricted review.' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Save & Notify Watchers/i })
    );

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      requestId: 'team-with-prd',
      visibility: 'restricted',
      linkedPrdIds: [],
      linkedRoadmapId: null,
    });
  });

  it('PortalChatbot preserves visibility=restricted on Open Full Form and SubmitRequestModal localizes prefill badge in French', async () => {
    const openSubmitWithPrefill = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();

    wrap(
      React.createElement(PortalChatbot, {
        open: true,
        onOpenChange: vi.fn(),
        context: {
          uid: 'emp-1',
          displayName: 'Ama Boateng',
          lang: 'en',
          locale: 'en',
          isLive: false,
          isAdmin: false,
          isSuperAdmin: false,
          canViewVision: false,
          canViewProductHub: false,
          canViewFieldIssues: false,
          canViewAiTools: false,
          canExportData: false,
          allowedTabs: ['requests', 'notifications'],
          requests: SEED_REQUESTS,
          vision: SEED_VISION,
          prds: SEED_PRDS,
          roadmap: SEED_ROADMAP,
          framework: SEED_FRAMEWORK,
          aiSettings: SEED_AI_SETTINGS,
          connectors: SEED_CONNECTORS,
          createRequest: vi.fn(async () => ({
            id: 'r1',
            displayId: 'REQ-999',
            aiAssessment: SEED_REQUESTS[0].aiAssessment!,
          })),
          toggleWatch: vi.fn(async () => {}),
          upsertPrd: vi.fn(async () => {}),
          testConnector: vi.fn(async () => ({
            ok: true,
            statusCode: 200,
            detail: 'OK',
          })),
          runAutomationSweep: vi.fn(async () => ({
            openCount: 0,
            staleCount: 0,
            pendingUnits: [],
            summary: 'OK',
          })),
          navigateTab: vi.fn(),
          openRequest: vi.fn(),
          openSubmitWithPrefill,
        },
      })
    );

    const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: {
        value:
          'We need a restricted confidential write-off approval threshold for Finance.',
      },
    });
    fireEvent.submit(textarea.closest('form')!);

    await waitFor(() => {
      expect(screen.getByLabelText(/Draft visibility/i)).toBeTruthy();
    });
    const visSelect = screen.getByLabelText(
      /Draft visibility/i
    ) as HTMLSelectElement;
    expect(visSelect.value).toBe('restricted');

    fireEvent.click(screen.getByRole('button', { name: /Open Full Form/i }));
    expect(openSubmitWithPrefill).toHaveBeenCalledTimes(1);
    expect(openSubmitWithPrefill.mock.calls[0][0].visibility).toBe(
      'restricted'
    );

    cleanup();

    // Verify SubmitRequestModal applies prefill.visibility='restricted' and localizes prefill badge in French
    window.localStorage.setItem('vitara_portal_locale_v1', 'fr-CI');
    try {
      wrap(
        React.createElement(SubmitRequestModal, {
          open: true,
          onClose: vi.fn(),
          vision: SEED_VISION,
          roadmap: SEED_ROADMAP,
          framework: SEED_FRAMEWORK,
          aiSettings: SEED_AI_SETTINGS,
          isLive: true,
          prefill: {
            title: 'Seuil confidentiel Finance',
            problem: 'Validation confidentielle des ajustements.',
            team: 'Finance',
            priority: 'Requester scored P1',
            visibility: 'restricted',
            source: 'Portal Assistant',
          },
          onSubmit: vi.fn(async () => {}),
        })
      );

      await waitFor(() => {
        expect(screen.getByText('Depuis Portal Assistant')).toBeTruthy();
      });
      const selects = document.querySelectorAll('select');
      expect((selects[2] as HTMLSelectElement).value).toBe('restricted');
    } finally {
      window.localStorage.removeItem('vitara_portal_locale_v1');
    }
  });

  it('RequestsTab waits for requestsReady before locking employee default My requests view and preserves Details dialog under stacked Update dialog', async () => {
    const teamOnly = SEED_REQUESTS.filter((r) => r.requesterUid !== 'emp-live-1').slice(0, 3);
    const ownRestricted: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'emp-own-restricted',
      displayId: 'REQ-888',
      title: 'My private ops request',
      requesterUid: 'emp-live-1',
      visibility: 'restricted',
    };

    const baseProps = {
      prds: SEED_PRDS,
      roadmap: SEED_ROADMAP,
      vision: SEED_VISION,
      aiSettings: SEED_AI_SETTINGS,
      persona: {
        uid: 'emp-live-1',
        displayName: 'Live Employee',
        email: 'emp@vitara.ag',
        role: 'employee' as const,
        unit: 'Ops' as const,
        permissions: [],
        isLive: true,
      },
      isAdmin: false,
      isLive: true,
      openCount: 3,
      needsUpdateCount: 0,
      avgAlignment: 75,
      sandboxHistory: SEED_HISTORY,
      selectedRequestId: null as string | null,
      onSelectRequest: vi.fn(),
      search: '',
      teamFilter: 'ALL',
      timingFilter: 'ALL' as const,
      statusFilter: 'ALL' as const,
      minAiScore: 0,
      onStatusFilterChange: vi.fn(),
      onTeamFilterChange: vi.fn(),
      onResetTopFilters: vi.fn(),
      onOpenSubmitModal: vi.fn(),
      onEdit: vi.fn(),
      onDecline: vi.fn(),
      onWithdraw: vi.fn(),
      onToggleWatch: vi.fn(async () => {}),
      onRespondUnit: vi.fn(async () => {}),
      onRescore: vi.fn(async () => {}),
      onDraftPrd: vi.fn(async () => {}),
      onError: vi.fn(),
    };

    // Bucket 1 ('team') arrives before bucket 2 ('mine'): requestsReady=false
    const { rerender } = wrap(
      React.createElement(RequestsTab, {
        ...baseProps,
        requests: teamOnly,
        requestsReady: false,
      })
    );
    expect(
      screen
        .getByRole('button', { name: /^My requests\s+\d+$/i })
        .getAttribute('aria-pressed')
    ).toBe('false');

    // Bucket 2 ('mine') arrives and requestsReady becomes true -> switches to My requests
    rerender(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(RequestsTab, {
          ...baseProps,
          requests: [...teamOnly, ownRestricted],
          requestsReady: true,
        })
      )
    );
    await waitFor(() => {
      expect(
        screen
          .getByRole('button', { name: /^My requests\s+\d+$/i })
          .getAttribute('aria-pressed')
      ).toBe('true');
    });
    expect(document.querySelectorAll('article[data-request-id]').length).toBe(1);

    cleanup();

    // Verify stacked Radix Dialogs: Details open + UpdateRequestModal open -> Escape closes ONLY UpdateRequestModal
    function StackedDialogHarness() {
      const target = SEED_REQUESTS[0];
      const [selectedId, setSelectedId] = React.useState<string | null>(target.id);
      const [editing, setEditing] = React.useState<RequestRecord | null>(null);
      return React.createElement(
        LanguageProvider,
        null,
        React.createElement(RequestsTab, {
          ...baseProps,
          isAdmin: true,
          isLive: false,
          persona: { ...baseProps.persona, role: 'admin', isLive: false },
          requests: SEED_REQUESTS,
          requestsReady: true,
          selectedRequestId: selectedId,
          onSelectRequest: setSelectedId,
          onEdit: setEditing,
        }),
        React.createElement(UpdateRequestModal, {
          request: editing,
          prds: SEED_PRDS,
          roadmap: SEED_ROADMAP,
          onClose: () => setEditing(null),
          onSave: vi.fn(async () => {}),
        })
      );
    }

    render(React.createElement(StackedDialogHarness));
    expect(
      screen.getByRole('dialog', { name: SEED_REQUESTS[0].title })
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Update request/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('dialog', {
          name: new RegExp(`Update ${SEED_REQUESTS[0].displayId}`, 'i'),
        })
      ).toBeTruthy();
    });

    // Press Escape -> closes top UpdateRequestModal while Request Details remains open
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', {
          name: new RegExp(`Update ${SEED_REQUESTS[0].displayId}`, 'i'),
        })
      ).toBeNull();
    });
    expect(
      screen.getByRole('dialog', { name: SEED_REQUESTS[0].title })
    ).toBeTruthy();
  });

  it('ProductHubTab hides restricted requests from Roadmap cards even if linkedRoadmapId is present', () => {
    const restrictedLinked: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'res-linked-rm',
      displayId: 'REQ-909',
      visibility: 'restricted',
      linkedRoadmapId: SEED_ROADMAP[0].id,
    };
    const teamLinked: RequestRecord = {
      ...SEED_REQUESTS[1],
      id: 'team-linked-rm',
      displayId: 'REQ-910',
      visibility: 'team',
      linkedRoadmapId: SEED_ROADMAP[0].id,
    };

    wrap(
      React.createElement(ProductHubTab, {
        prds: SEED_PRDS,
        roadmap: SEED_ROADMAP,
        framework: SEED_FRAMEWORK,
        requests: [restrictedLinked, teamLinked],
        aiSettings: SEED_AI_SETTINGS,
        isAdmin: true,
        isLive: false,
        onUpsertPrd: vi.fn(async () => {}),
        onIngestRoadmap: vi.fn(async () => 0),
        onUpdateFramework: vi.fn(async () => {}),
        onJumpToRequest: vi.fn(),
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /Roadmap & Import/i }));
    expect(screen.getByRole('button', { name: 'REQ-910' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'REQ-909' })).toBeNull();
  });

  it('RequestsTab does not hijack into My requests when employee searches before requestsReady resolves, and matches space-separated IDs like REQ 104', async () => {
    const req104 = SEED_REQUESTS.find((r) => r.displayId === 'REQ-104')!;
    const ownReq: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'emp-own-search-race',
      displayId: 'REQ-889',
      title: 'My own unrelated request',
      requesterUid: 'emp-search-1',
      visibility: 'team',
    };

    const props = {
      prds: SEED_PRDS,
      roadmap: SEED_ROADMAP,
      vision: SEED_VISION,
      aiSettings: SEED_AI_SETTINGS,
      persona: {
        uid: 'emp-search-1',
        displayName: 'Searching Employee',
        email: 'emp@vitara.ag',
        role: 'employee' as const,
        unit: 'Ops' as const,
        permissions: [],
        isLive: true,
      },
      isAdmin: false,
      isLive: true,
      openCount: 2,
      needsUpdateCount: 0,
      avgAlignment: 75,
      sandboxHistory: SEED_HISTORY,
      selectedRequestId: null as string | null,
      onSelectRequest: vi.fn(),
      search: 'REQ 104',
      teamFilter: 'ALL',
      timingFilter: 'ALL' as const,
      statusFilter: 'ALL' as const,
      minAiScore: 0,
      onStatusFilterChange: vi.fn(),
      onTeamFilterChange: vi.fn(),
      onResetTopFilters: vi.fn(),
      onOpenSubmitModal: vi.fn(),
      onEdit: vi.fn(),
      onDecline: vi.fn(),
      onWithdraw: vi.fn(),
      onToggleWatch: vi.fn(async () => {}),
      onRespondUnit: vi.fn(async () => {}),
      onRescore: vi.fn(async () => {}),
      onDraftPrd: vi.fn(async () => {}),
      onError: vi.fn(),
    };

    const { rerender } = wrap(
      React.createElement(RequestsTab, {
        ...props,
        requests: [req104],
        requestsReady: false,
      })
    );

    // requestsReady flips true while search="REQ 104" is already active -> must NOT lock into My requests
    rerender(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(RequestsTab, {
          ...props,
          requests: [req104, ownReq],
          requestsReady: true,
        })
      )
    );

    expect(
      screen
        .getByRole('button', { name: /^My requests\s+\d+$/i })
        .getAttribute('aria-pressed')
    ).toBe('false');
    const matchedCards = document.querySelectorAll('article[data-request-id]');
    expect(matchedCards.length).toBe(1);
    expect(matchedCards[0].getAttribute('data-request-id')).toBe('REQ-104');
  });

  it('UpdateRequestModal pre-selects one-sided PRD/Roadmap back-references without resetting draft edits on background list updates', async () => {
    const reqWithBackRefOnly: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'backref-req-1',
      displayId: 'REQ-501',
      status: 'Under review',
      timingType: 'not_estimated',
      nextReview: 'Next weekly triage',
      visibility: 'team',
      linkedPrdIds: [],
      linkedRoadmapId: null,
    };
    const prdWithBackRef = {
      ...SEED_PRDS[0],
      id: 'prd-backref',
      code: 'SPEC-501',
      linkedRequestIds: ['backref-req-1'],
    };
    const rmWithBackRef = {
      ...SEED_ROADMAP[0],
      id: 'rm-backref',
      code: 'RM-501',
      linkedRequestIds: ['backref-req-1'],
    };

    const { rerender } = wrap(
      React.createElement(UpdateRequestModal, {
        request: reqWithBackRefOnly,
        prds: [prdWithBackRef],
        roadmap: [rmWithBackRef],
        onClose: vi.fn(),
        onSave: vi.fn(async () => {}),
      })
    );

    // One-sided PRD back-reference is pre-selected so admin can see & unlink it
    expect(
      screen.getByRole('button', { name: 'SPEC-501' }).getAttribute('aria-pressed')
    ).toBe('true');

    // Type a reason, then simulate live Firestore updating prds/roadmap prop references -> reason must NOT be wiped
    const reasonInput = screen.getByPlaceholderText(
      /Explain what changed and why/i
    ) as HTMLTextAreaElement;
    fireEvent.change(reasonInput, {
      target: { value: 'Preserved explanation text during background snapshot.' },
    });
    rerender(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(UpdateRequestModal, {
          request: reqWithBackRefOnly,
          prds: [{ ...prdWithBackRef }],
          roadmap: [{ ...rmWithBackRef }],
          onClose: vi.fn(),
          onSave: vi.fn(async () => {}),
        })
      )
    );
    expect(reasonInput.value).toBe(
      'Preserved explanation text during background snapshot.'
    );
  });

  it('SubmitRequestModal supports optional PNG image upload, rejects SVG, and RequestsTab renders attached image in Details', async () => {
    // Valid 1x1 transparent PNG bytes
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      'base64'
    );
    const pngFile = new File([pngBytes], 'warehouse-error.png', {
      type: 'image/png',
    });
    const svgFile = new File(['<svg><script>alert(1)</script></svg>'], 'xss.svg', {
      type: 'image/svg+xml',
    });

    const onSubmit = vi.fn(async (_input: Record<string, unknown>) => {});
    wrap(
      React.createElement(SubmitRequestModal, {
        open: true,
        onClose: vi.fn(),
        vision: SEED_VISION,
        roadmap: SEED_ROADMAP,
        framework: SEED_FRAMEWORK,
        aiSettings: SEED_AI_SETTINGS,
        isLive: false,
        onSubmit,
      })
    );

    const fileInput = document.querySelector(
      '#request-image-upload'
    ) as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // 1. SVG file is rejected cleanly
    fireEvent.change(fileInput, { target: { files: [svgFile] } });
    await waitFor(() => {
      expect(screen.getByText(/Unsupported image format/i)).toBeTruthy();
    });

    // 2. Valid PNG file is accepted, previewed, and submitted
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    await waitFor(() => {
      expect(screen.getByText('warehouse-error.png')).toBeTruthy();
    });

    fireEvent.change(
      screen.getByPlaceholderText(/Improve inventory reconciliation/i),
      { target: { value: 'Warehouse scanner freezes on batch sync' } }
    );
    fireEvent.change(
      screen.getByPlaceholderText(/Explain what is broken or missing today/i),
      {
        target: {
          value:
            'Attached screenshot shows the error banner when scanning 30+ bags offline.',
        },
      }
    );
    fireEvent.click(screen.getByRole('button', { name: /^Submit request$/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    const submitted = onSubmit.mock.calls[0]?.[0] as {
      attachmentImage?: { fileName: string; mimeType: string; dataUrl: string };
    };
    expect(submitted.attachmentImage?.fileName).toBe('warehouse-error.png');
    expect(submitted.attachmentImage?.mimeType).toBe('image/png');
    expect(submitted.attachmentImage?.dataUrl).toMatch(/^data:image\/png;base64,/);

    // 3. RequestsTab shows Image indicator and renders attached image in Details modal
    cleanup();
    const reqWithImage: RequestRecord = {
      ...SEED_REQUESTS[0],
      id: 'req-with-img',
      displayId: 'REQ-888',
      attachment: {
        fileName: 'warehouse-error.png',
        mimeType: 'image/png',
        sizeBytes: pngBytes.length,
      },
    };
    wrap(
      React.createElement(RequestsTab, {
        requests: [reqWithImage],
        prds: SEED_PRDS,
        roadmap: SEED_ROADMAP,
        vision: SEED_VISION,
        aiSettings: SEED_AI_SETTINGS,
        persona: {
          uid: 'admin-1',
          displayName: 'Product Lead',
          email: 'product@vitara.ag',
          role: 'admin',
          unit: null,
          permissions: [],
          isLive: false,
        },
        isAdmin: true,
        isLive: false,
        openCount: 1,
        needsUpdateCount: 0,
        avgAlignment: 80,
        sandboxHistory: {},
        sandboxAttachments: {
          'req-with-img': {
            fileName: 'warehouse-error.png',
            mimeType: 'image/png',
            sizeBytes: pngBytes.length,
            dataUrl: `data:image/png;base64,${pngBytes.toString('base64')}`,
          },
        },
        selectedRequestId: 'req-with-img',
        onSelectRequest: vi.fn(),
        search: '',
        teamFilter: 'ALL',
        timingFilter: 'ALL',
        statusFilter: 'ALL',
        minAiScore: 0,
        onStatusFilterChange: vi.fn(),
        onResetTopFilters: vi.fn(),
        onOpenSubmitModal: vi.fn(),
        onEdit: vi.fn(),
        onDecline: vi.fn(),
        onWithdraw: vi.fn(),
        onToggleWatch: vi.fn(async () => {}),
        onRespondUnit: vi.fn(async () => {}),
        onRescore: vi.fn(async () => {}),
        onDraftPrd: vi.fn(async () => {}),
        onError: vi.fn(),
      })
    );

    expect(screen.getByText(/Attached Image/i)).toBeTruthy();
    expect(screen.getByAltText('warehouse-error.png')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Download/i })).toBeTruthy();
  });
});
