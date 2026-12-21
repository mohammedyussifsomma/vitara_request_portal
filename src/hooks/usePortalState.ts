'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import { parseRoadmapText } from '@/domain/roadmapParser';
import {
  SEED_FRAMEWORK,
  SEED_HISTORY,
  SEED_INTAKE_LOGS,
  SEED_NOTIFICATIONS,
  SEED_PRDS,
  SEED_REQUESTS,
  SEED_ROADMAP,
  SEED_USERS,
  SEED_VISION,
  SANDBOX_ADMIN_NAME,
  SANDBOX_ADMIN_UID,
  SANDBOX_EMPLOYEE_NAME,
  SANDBOX_EMPLOYEE_UID,
  SANDBOX_SUPER_ADMIN_NAME,
  SANDBOX_SUPER_ADMIN_UID,
  SANDBOX_UNIT_LEAD_NAME,
  SANDBOX_UNIT_LEAD_UID,
} from '@/domain/seedData';
import type {
  DecisionFramework,
  HistoryEntry,
  IntakeLogEntry,
  IntakeSettings,
  PortalNotification,
  PrdDocument,
  RequestRecord,
  RoadmapItem,
  TeamName,
  UnitImpactStatus,
  UserProfile,
  UserRole,
  VisionConfig,
} from '@/domain/types';
import {
  api,
  extractErrorMessage,
  subscribeToFramework,
  subscribeToIntakeLogs,
  subscribeToNotifications,
  subscribeToPrds,
  subscribeToRequests,
  subscribeToRoadmap,
  subscribeToUserProfiles,
  subscribeToVision,
} from '@/lib/api';
import { firebaseAuth, hasFirebaseConfig } from '@/lib/firebase';

export type PortalTab =
  | 'requests'
  | 'vision'
  | 'product'
  | 'intake'
  | 'notifications'
  | 'admin';

export interface ActivePersona {
  uid: string;
  displayName: string;
  email: string | null;
  role: UserRole;
  unit: TeamName | null;
  isLive: boolean;
}

function getSandboxPersona(role: UserRole): ActivePersona {
  switch (role) {
    case 'super_admin':
      return {
        uid: SANDBOX_SUPER_ADMIN_UID,
        displayName: SANDBOX_SUPER_ADMIN_NAME,
        email: 'mohammedyussif@vitara.ag',
        role: 'super_admin',
        unit: null,
        isLive: false,
      };
    case 'admin':
      return {
        uid: SANDBOX_ADMIN_UID,
        displayName: SANDBOX_ADMIN_NAME,
        email: null,
        role: 'admin',
        unit: 'Product Committee',
        isLive: false,
      };
    case 'unit_lead':
      return {
        uid: SANDBOX_UNIT_LEAD_UID,
        displayName: SANDBOX_UNIT_LEAD_NAME,
        email: null,
        role: 'unit_lead',
        unit: 'Finance',
        isLive: false,
      };
    default:
      return {
        uid: SANDBOX_EMPLOYEE_UID,
        displayName: SANDBOX_EMPLOYEE_NAME,
        email: null,
        role: 'employee',
        unit: 'Ops',
        isLive: false,
      };
  }
}

export function usePortalState() {
  const [authReady, setAuthReady] = useState(!hasFirebaseConfig);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [liveRole, setLiveRole] = useState<UserRole>('employee');
  const [liveUnit, setLiveUnit] = useState<TeamName | null>(null);

  const [sandboxRole, setSandboxRole] = useState<UserRole>('employee');
  const [sandboxRequests, setSandboxRequests] =
    useState<RequestRecord[]>(SEED_REQUESTS);
  const [sandboxHistory, setSandboxHistory] =
    useState<Record<string, HistoryEntry[]>>(SEED_HISTORY);
  const [sandboxVision, setSandboxVision] = useState<VisionConfig>(SEED_VISION);
  const [sandboxPrds, setSandboxPrds] = useState<PrdDocument[]>(SEED_PRDS);
  const [sandboxRoadmap, setSandboxRoadmap] =
    useState<RoadmapItem[]>(SEED_ROADMAP);
  const [sandboxFramework, setSandboxFramework] =
    useState<DecisionFramework>(SEED_FRAMEWORK);
  const [sandboxNotifications, setSandboxNotifications] =
    useState<PortalNotification[]>(SEED_NOTIFICATIONS);
  const [sandboxIntakeLogs, setSandboxIntakeLogs] =
    useState<IntakeLogEntry[]>(SEED_INTAKE_LOGS);
  const [sandboxUsers, setSandboxUsers] = useState<UserProfile[]>(SEED_USERS);
  const [sandboxIntakeSettings, setSandboxIntakeSettings] =
    useState<IntakeSettings>({
      googleFormUrl: 'https://docs.google.com/forms/d/e/vitara-intake-demo/viewform',
      hasSecret: true,
      updatedAt: '2026-12-20T09:00:00Z',
    });
  const [sandboxNextSeq, setSandboxNextSeq] = useState(16);

  const [liveRequests, setLiveRequests] = useState<RequestRecord[]>([]);
  const [liveVision, setLiveVision] = useState<VisionConfig | null>(null);
  const [livePrds, setLivePrds] = useState<PrdDocument[]>([]);
  const [liveRoadmap, setLiveRoadmap] = useState<RoadmapItem[]>([]);
  const [liveFramework, setLiveFramework] = useState<DecisionFramework | null>(
    null
  );
  const [liveNotifications, setLiveNotifications] = useState<
    PortalNotification[]
  >([]);
  const [liveIntakeLogs, setLiveIntakeLogs] = useState<IntakeLogEntry[]>([]);
  const [liveUsers, setLiveUsers] = useState<UserProfile[]>([]);
  const [liveIntakeSettings, setLiveIntakeSettings] =
    useState<IntakeSettings | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  // Auth listener
  useEffect(() => {
    if (!firebaseAuth) {
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(firebaseAuth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setLiveRole('employee');
        setLiveUnit(null);
        setLiveRequests([]);
        setLiveNotifications([]);
        setAuthReady(true);
        return;
      }

      try {
        const tokenResult = await user.getIdTokenResult();
        const role = (tokenResult.claims.rtRole as UserRole) || 'employee';
        const unit = (tokenResult.claims.rtUnit as TeamName | null) || null;
        setLiveRole(role);
        setLiveUnit(unit);

        const syncRes = await api.syncUserProfile();
        if (syncRes.claimUpdated) {
          const refreshed = await user.getIdTokenResult(true);
          setLiveRole((refreshed.claims.rtRole as UserRole) || syncRes.role);
          setLiveUnit((refreshed.claims.rtUnit as TeamName | null) ?? null);
        } else {
          setLiveRole(syncRes.role);
          setLiveUnit(syncRes.unit);
        }
      } catch (err) {
        setErrorBanner(extractErrorMessage(err));
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const isLive = Boolean(firebaseUser);

  const persona: ActivePersona = useMemo(() => {
    if (firebaseUser) {
      return {
        uid: firebaseUser.uid,
        displayName:
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Vitara User',
        email: firebaseUser.email,
        role: liveRole,
        unit: liveUnit,
        isLive: true,
      };
    }
    return getSandboxPersona(sandboxRole);
  }, [firebaseUser, liveRole, liveUnit, sandboxRole]);

  // Firestore real-time subscriptions (when signed in)
  useEffect(() => {
    if (!firebaseUser) return;
    const isAdmin = liveRole === 'admin' || liveRole === 'super_admin';
    const isSuper = liveRole === 'super_admin';

    const unsubs = [
      subscribeToRequests(
        firebaseUser.uid,
        liveRole,
        liveUnit,
        (items) => {
          setLiveRequests(items);
          setErrorBanner(null);
        },
        (msg) => setErrorBanner(msg)
      ),
      subscribeToVision(setLiveVision, setLiveIntakeSettings),
      subscribeToPrds(setLivePrds),
      subscribeToRoadmap(setLiveRoadmap),
      subscribeToFramework(setLiveFramework),
      subscribeToNotifications(firebaseUser.uid, setLiveNotifications),
      subscribeToIntakeLogs(isAdmin, setLiveIntakeLogs),
      subscribeToUserProfiles(isSuper, setLiveUsers),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [firebaseUser, liveRole, liveUnit]);

  const requests = isLive ? liveRequests : sandboxRequests;
  const vision = isLive ? liveVision ?? SEED_VISION : sandboxVision;
  const prds = isLive ? livePrds : sandboxPrds;
  const roadmap = isLive ? liveRoadmap : sandboxRoadmap;
  const framework = isLive ? liveFramework ?? SEED_FRAMEWORK : sandboxFramework;
  const notifications = useMemo(() => {
    const raw = isLive ? liveNotifications : sandboxNotifications;
    if (isLive) return raw;
    // In sandbox, show notifications relevant to active sandbox persona (or all for admin)
    if (persona.role === 'admin' || persona.role === 'super_admin') return raw;
    return raw.filter((n) => n.recipientUid === persona.uid);
  }, [isLive, liveNotifications, sandboxNotifications, persona]);
  const intakeLogs = isLive ? liveIntakeLogs : sandboxIntakeLogs;
  const users = isLive ? liveUsers : sandboxUsers;
  const intakeSettings = isLive
    ? liveIntakeSettings ?? {
        googleFormUrl: '',
        hasSecret: false,
        updatedAt: null,
      }
    : sandboxIntakeSettings;

  const isAdmin = persona.role === 'admin' || persona.role === 'super_admin';
  const isSuperAdmin = persona.role === 'super_admin';

  // Actions
  const createRequest = async (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source?: string;
    requesterNameOverride?: string;
  }) => {
    if (isLive) {
      const res = await api.createRequest({
        title: input.title,
        problem: input.problem,
        team: input.team,
        priority: input.priority,
        visibility: input.visibility,
        impactedUnits: input.impactedUnits,
        source: input.source ?? 'VitaraRequestPortal',
      });
      showToast(
        `${res.displayId} submitted · AI Alignment ${res.aiAssessment.alignmentScore}/100 (${res.aiAssessment.alignmentTier})`
      );
      return res;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const seq = sandboxNextSeq;
    setSandboxNextSeq((s) => s + 1);
    const id = `sandbox-${Date.now()}`;
    const displayId = `REQ-${String(seq).padStart(3, '0')}`;
    const requesterName = input.requesterNameOverride || persona.displayName;
    const aiAssessment = computeDeterministicAlignment(
      {
        title: input.title,
        problem: input.problem,
        team: input.team,
        priority: input.priority,
        requestedImpactedUnits: input.impactedUnits,
      },
      sandboxVision,
      sandboxRoadmap,
      sandboxFramework,
      now
    );

    const impactedUnitNames = Array.from(
      new Set<TeamName>([
        input.team,
        ...input.impactedUnits,
        ...aiAssessment.impactedUnits,
      ])
    ).slice(0, 5);

    const newRecord: RequestRecord = {
      id,
      displayId,
      title: input.title,
      problem: input.problem,
      team: input.team,
      requesterUid: persona.uid,
      requesterName,
      source: input.source ?? 'VitaraRequestPortal',
      status: 'Submitted',
      priority: input.priority,
      roadmapLink: aiAssessment.roadmapOverlap,
      timingType: 'not_estimated',
      timingLabel: null,
      timingEndDate: null,
      nextReview: 'Next weekly triage',
      complianceCheck: aiAssessment.complianceRisk,
      complianceNote: aiAssessment.complianceHint,
      visibility: input.visibility,
      latestUpdate: `Submitted via ${input.source ?? 'VitaraRequestPortal'}. AI alignment: ${aiAssessment.alignmentScore}/100 (${aiAssessment.alignmentTier}).`,
      latestUpdateAt: nowIso,
      latestUpdateBy: requesterName,
      createdAt: nowIso,
      updatedAt: nowIso,
      aiAssessment,
      impactedUnits: impactedUnitNames.map((unit) => ({
        unit,
        status: 'pending',
        leadName: null,
        leadUid: null,
        note: null,
        updatedAt: null,
      })),
      impactedUnitNames,
      watchers: [persona.uid],
      linkedPrdIds: [],
      linkedRoadmapId: null,
    };

    setSandboxRequests((prev) => [newRecord, ...prev]);
    setSandboxHistory((prev) => ({
      ...prev,
      [id]: [
        {
          id: `h-${Date.now()}`,
          type: 'created',
          actorUid: persona.uid,
          actorName: requesterName,
          actorRole: persona.role,
          reason: `Submitted via ${newRecord.source}`,
          changes: [{ field: 'status', from: '—', to: 'Submitted' }],
          createdAt: nowIso,
        },
      ],
    }));
    setSandboxIntakeLogs((prev) => [
      {
        id: `in-${Date.now()}`,
        source: newRecord.source === 'Google Form' ? 'Google Form' : 'Portal',
        displayId,
        title: input.title,
        team: input.team,
        requesterName,
        aiScore: aiAssessment.alignmentScore,
        status: 'accepted',
        createdAt: nowIso,
      },
      ...prev,
    ]);

    if (impactedUnitNames.includes('Finance')) {
      setSandboxNotifications((prev) => [
        {
          id: `n-${Date.now()}`,
          recipientUid: SANDBOX_UNIT_LEAD_UID,
          type: 'unit_lead_review',
          requestId: id,
          requestDisplayId: displayId,
          requestTitle: input.title,
          message: `Finance unit check requested: confirm impact and alignment for ${displayId}.`,
          read: false,
          createdAt: nowIso,
        },
        ...prev,
      ]);
    }

    showToast(
      `${displayId} submitted (Sandbox) · AI Alignment ${aiAssessment.alignmentScore}/100`
    );
    return { id, displayId, aiAssessment };
  };

  const updateRequest = async (input: {
    requestId: string;
    status: RequestRecord['status'];
    timingType: RequestRecord['timingType'];
    timingLabel: string | null;
    timingEndDate: string | null;
    nextReview: string | null;
    priority: string;
    roadmapLink: string | null;
    complianceCheck: boolean;
    complianceNote: string | null;
    visibility: RequestRecord['visibility'];
    impactedUnits?: TeamName[];
    linkedPrdIds?: string[];
    linkedRoadmapId?: string | null;
    reason: string;
  }) => {
    if (isLive) {
      await api.updateRequest(input);
      showToast('Request updated and watchers notified.');
      return;
    }
    const nowIso = new Date().toISOString();
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== input.requestId) return r;
        const changes: HistoryEntry['changes'] = [];
        if (r.status !== input.status)
          changes.push({ field: 'status', from: r.status, to: input.status });
        const nextTiming =
          input.timingType === 'not_estimated'
            ? 'Not estimated'
            : `${input.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${input.timingLabel ?? ''}`;
        const prevTiming =
          r.timingType === 'not_estimated'
            ? 'Not estimated'
            : `${r.timingType === 'committed' ? 'Committed' : 'Estimate'}: ${r.timingLabel ?? ''}`;
        if (prevTiming !== nextTiming)
          changes.push({ field: 'timing', from: prevTiming, to: nextTiming });
        if ((r.nextReview ?? null) !== input.nextReview)
          changes.push({
            field: 'nextReview',
            from: r.nextReview ?? '—',
            to: input.nextReview ?? '—',
          });
        if (r.priority !== input.priority)
          changes.push({
            field: 'priority',
            from: r.priority,
            to: input.priority,
          });

        const nextUnitNames = input.impactedUnits ?? r.impactedUnitNames;
        const existingMap = new Map(r.impactedUnits.map((u) => [u.unit, u]));
        const nextUnits = nextUnitNames.map(
          (unit) =>
            existingMap.get(unit) ?? {
              unit,
              status: 'pending' as const,
              leadName: null,
              leadUid: null,
              note: null,
              updatedAt: null,
            }
        );

        setSandboxHistory((h) => ({
          ...h,
          [r.id]: [
            {
              id: `h-${Date.now()}`,
              type: input.status === 'Declined' ? 'declined' : 'updated',
              actorUid: persona.uid,
              actorName: persona.displayName,
              actorRole: persona.role,
              reason: input.reason,
              changes,
              createdAt: nowIso,
            },
            ...(h[r.id] ?? []),
          ],
        }));

        const watcherNotifs: PortalNotification[] = r.watchers
          .filter((w) => w !== persona.uid)
          .map((uid) => ({
            id: `n-${Date.now()}-${uid}`,
            recipientUid: uid,
            type: 'status_evolution',
            requestId: r.id,
            requestDisplayId: r.displayId,
            requestTitle: r.title,
            message: `${r.displayId} updated (${input.status}): ${input.reason}`,
            read: false,
            createdAt: nowIso,
          }));
        if (watcherNotifs.length > 0) {
          setSandboxNotifications((n) => [...watcherNotifs, ...n]);
        }

        return {
          ...r,
          status: input.status,
          timingType: input.timingType,
          timingLabel:
            input.timingType === 'not_estimated' ? null : input.timingLabel,
          timingEndDate:
            input.timingType === 'not_estimated' ? null : input.timingEndDate,
          nextReview: input.nextReview,
          priority: input.priority,
          roadmapLink: input.roadmapLink,
          complianceCheck: input.complianceCheck,
          complianceNote: input.complianceCheck ? input.complianceNote : null,
          visibility: input.visibility,
          impactedUnits: nextUnits,
          impactedUnitNames: nextUnitNames,
          linkedPrdIds: input.linkedPrdIds ?? r.linkedPrdIds,
          linkedRoadmapId:
            input.linkedRoadmapId !== undefined
              ? input.linkedRoadmapId
              : r.linkedRoadmapId,
          latestUpdate: input.reason,
          latestUpdateAt: nowIso,
          latestUpdateBy: persona.displayName,
          updatedAt: nowIso,
        };
      })
    );
    showToast('Request updated (Sandbox) & watchers notified.');
  };

  const declineRequest = async (input: {
    requestId: string;
    reason: string;
    complianceCheck?: boolean;
    complianceNote?: string | null;
  }) => {
    if (isLive) {
      await api.declineRequest(input);
      showToast('Request declined with recorded reason.');
      return;
    }
    const nowIso = new Date().toISOString();
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== input.requestId) return r;
        setSandboxHistory((h) => ({
          ...h,
          [r.id]: [
            {
              id: `h-${Date.now()}`,
              type: 'declined',
              actorUid: persona.uid,
              actorName: persona.displayName,
              actorRole: persona.role,
              reason: input.reason,
              changes: [{ field: 'status', from: r.status, to: 'Declined' }],
              createdAt: nowIso,
            },
            ...(h[r.id] ?? []),
          ],
        }));
        return {
          ...r,
          status: 'Declined',
          timingType: 'not_estimated',
          timingLabel: null,
          timingEndDate: null,
          nextReview: null,
          complianceCheck: input.complianceCheck ?? r.complianceCheck,
          complianceNote:
            (input.complianceCheck ?? r.complianceCheck)
              ? input.complianceNote ?? r.complianceNote ?? input.reason
              : null,
          latestUpdate: `Declined: ${input.reason}`,
          latestUpdateAt: nowIso,
          latestUpdateBy: persona.displayName,
          updatedAt: nowIso,
        };
      })
    );
    showToast('Request declined (Sandbox).');
  };

  const withdrawRequest = async (input: {
    requestId: string;
    reason: string | null;
  }) => {
    if (isLive) {
      await api.withdrawRequest(input);
      showToast('Request withdrawn; history retained.');
      return;
    }
    const nowIso = new Date().toISOString();
    const reasonText =
      input.reason ?? 'Requester confirmed this work is no longer needed.';
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== input.requestId) return r;
        setSandboxHistory((h) => ({
          ...h,
          [r.id]: [
            {
              id: `h-${Date.now()}`,
              type: 'withdrawn',
              actorUid: persona.uid,
              actorName: persona.displayName,
              actorRole: persona.role,
              reason: reasonText,
              changes: [{ field: 'status', from: r.status, to: 'Withdrawn' }],
              createdAt: nowIso,
            },
            ...(h[r.id] ?? []),
          ],
        }));
        return {
          ...r,
          status: 'Withdrawn',
          timingType: 'not_estimated',
          timingLabel: null,
          timingEndDate: null,
          nextReview: null,
          latestUpdate: `Withdrawn by requester: ${reasonText}`,
          latestUpdateAt: nowIso,
          latestUpdateBy: persona.displayName,
          updatedAt: nowIso,
        };
      })
    );
    showToast('Request withdrawn (Sandbox).');
  };

  const toggleWatch = async (requestId: string) => {
    if (isLive) {
      const res = await api.toggleWatchRequest(requestId);
      showToast(
        res.watching
          ? 'Watching request — you will be notified of status updates.'
          : 'Stopped watching request.'
      );
      return;
    }
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== requestId) return r;
        const already = r.watchers.includes(persona.uid);
        const watchers = already
          ? r.watchers.filter((w) => w !== persona.uid)
          : [...r.watchers, persona.uid];
        showToast(
          already
            ? 'Stopped watching request (Sandbox).'
            : 'Watching request — notifications enabled (Sandbox).'
        );
        return { ...r, watchers };
      })
    );
  };

  const respondUnitImpact = async (input: {
    requestId: string;
    unit: TeamName;
    decision: Exclude<UnitImpactStatus, 'pending'>;
    note: string | null;
  }) => {
    if (isLive) {
      await api.respondUnitImpact(input);
      showToast(`${input.unit} unit check recorded.`);
      return;
    }
    const nowIso = new Date().toISOString();
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== input.requestId) return r;
        const updated = r.impactedUnits.map((u) =>
          u.unit === input.unit
            ? {
                ...u,
                status: input.decision,
                leadName: persona.displayName,
                leadUid: persona.uid,
                note: input.note,
                updatedAt: nowIso,
              }
            : u
        );
        setSandboxHistory((h) => ({
          ...h,
          [r.id]: [
            {
              id: `h-${Date.now()}`,
              type: 'unit_impact',
              actorUid: persona.uid,
              actorName: persona.displayName,
              actorRole: persona.role,
              reason:
                input.note ??
                `${input.unit} Unit Lead ${input.decision} impact.`,
              changes: [
                {
                  field: `unit:${input.unit}`,
                  from: 'pending',
                  to: input.decision,
                },
              ],
              createdAt: nowIso,
            },
            ...(h[r.id] ?? []),
          ],
        }));
        return { ...r, impactedUnits: updated, updatedAt: nowIso };
      })
    );
    showToast(`${input.unit} unit ${input.decision} (Sandbox).`);
  };

  const rescoreRequest = async (requestId: string) => {
    if (isLive) {
      const res = await api.rescoreRequest(requestId);
      showToast(
        `AI re-scored: ${res.aiAssessment.alignmentScore}/100 (${res.aiAssessment.alignmentTier})`
      );
      return;
    }
    const nowIso = new Date().toISOString();
    setSandboxRequests((prev) =>
      prev.map((r) => {
        if (r.id !== requestId) return r;
        const nextAi = computeDeterministicAlignment(
          {
            title: r.title,
            problem: r.problem,
            team: r.team as TeamName,
            priority: r.priority,
            requestedImpactedUnits: r.impactedUnitNames,
          },
          sandboxVision,
          sandboxRoadmap,
          sandboxFramework
        );
        setSandboxHistory((h) => ({
          ...h,
          [r.id]: [
            {
              id: `h-${Date.now()}`,
              type: 'ai_rescored',
              actorUid: persona.uid,
              actorName: persona.displayName,
              actorRole: persona.role,
              reason: `Re-scored against ${sandboxVision.quarterLabel} vision.`,
              changes: [
                {
                  field: 'aiScore',
                  from: String(r.aiAssessment?.alignmentScore ?? '—'),
                  to: `${nextAi.alignmentScore}/100`,
                },
              ],
              createdAt: nowIso,
            },
            ...(h[r.id] ?? []),
          ],
        }));
        showToast(
          `AI re-scored: ${nextAi.alignmentScore}/100 (${nextAi.alignmentTier})`
        );
        return { ...r, aiAssessment: nextAi, updatedAt: nowIso };
      })
    );
  };

  const updateVision = async (next: Omit<VisionConfig, 'id' | 'updatedAt' | 'updatedBy'>) => {
    if (isLive) {
      await api.updateVisionConfig(next);
      showToast('Company vision & priorities updated.');
      return;
    }
    setSandboxVision({
      ...next,
      id: 'active',
      updatedAt: new Date().toISOString(),
      updatedBy: persona.displayName,
    });
    showToast('Company vision & priorities updated (Sandbox).');
  };

  const upsertPrd = async (
    prd: Omit<PrdDocument, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
  ) => {
    if (isLive) {
      await api.upsertPrd(prd);
      showToast(`${prd.code} saved to PRDs bucket.`);
      return;
    }
    const nowIso = new Date().toISOString();
    const id = prd.id || `prd-${Date.now()}`;
    const docItem: PrdDocument = {
      ...prd,
      id,
      updatedAt: nowIso,
      updatedBy: persona.displayName,
    };
    setSandboxPrds((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = docItem;
        return copy;
      }
      return [docItem, ...prev];
    });
    showToast(`${prd.code} saved (Sandbox).`);
  };

  const ingestRoadmap = async (sourceDoc: string, rawText: string) => {
    if (isLive) {
      const res = await api.ingestRoadmapDoc({ sourceDoc, rawText });
      showToast(`Ingested ${res.count} roadmap items from "${sourceDoc}".`);
      return res.count;
    }
    const parsed = parseRoadmapText(rawText, sourceDoc);
    if (parsed.length === 0) {
      throw new Error('Could not parse any roadmap items from the provided text.');
    }
    const created: RoadmapItem[] = parsed.map((item, i) => ({
      ...item,
      id: `rm-${Date.now()}-${i}`,
      linkedRequestIds: [],
    }));
    setSandboxRoadmap((prev) => [...created, ...prev]);
    showToast(`Ingested ${created.length} roadmap items (Sandbox).`);
    return created.length;
  };

  const updateFramework = async (
    fw: Omit<DecisionFramework, 'id' | 'updatedAt' | 'updatedBy'>
  ) => {
    if (isLive) {
      await api.updateDecisionFramework(fw);
      showToast('Decision-making framework saved.');
      return;
    }
    setSandboxFramework({
      ...fw,
      id: 'active',
      updatedAt: new Date().toISOString(),
      updatedBy: persona.displayName,
    });
    showToast('Decision-making framework saved (Sandbox).');
  };

  const markNotificationsRead = async (opts: {
    notificationId?: string;
    markAll?: boolean;
  }) => {
    if (isLive) {
      await api.markNotificationsRead(opts);
      return;
    }
    setSandboxNotifications((prev) =>
      prev.map((n) => {
        if (opts.markAll && n.recipientUid === persona.uid) {
          return { ...n, read: true };
        }
        if (opts.notificationId && n.id === opts.notificationId) {
          return { ...n, read: true };
        }
        return n;
      })
    );
  };

  const setUserRole = async (
    email: string,
    role: UserRole,
    unit: TeamName | null
  ) => {
    if (isLive) {
      await api.setUserRole({ email, role, unit });
      showToast(`Assigned ${role} to ${email}.`);
      return;
    }
    const newUser: UserProfile = {
      uid: `sb-${Date.now()}`,
      displayName: email.split('@')[0],
      role,
      unit: role === 'unit_lead' ? unit : null,
      updatedAt: new Date().toISOString(),
    };
    setSandboxUsers((prev) => [newUser, ...prev]);
    showToast(`Assigned ${role} in Sandbox directory.`);
  };

  const configureIntake = async (
    googleFormUrl: string,
    rotateSecret: boolean
  ): Promise<string | null> => {
    if (isLive) {
      const res = await api.configureIntakeSettings({
        googleFormUrl,
        rotateSecret,
      });
      showToast(
        rotateSecret
          ? 'Webhook secret rotated — copy it now!'
          : 'Google Form intake settings updated.'
      );
      return res.plainSecret;
    }
    const fakeSecret = rotateSecret
      ? `vitara_sb_${Math.random().toString(36).slice(2, 14)}`
      : null;
    setSandboxIntakeSettings({
      googleFormUrl,
      hasSecret: true,
      updatedAt: new Date().toISOString(),
    });
    showToast('Intake settings updated (Sandbox).');
    return fakeSecret;
  };

  const seedData = async (mode: 'seed' | 'reset') => {
    if (isLive) {
      const res = await api.seedPortalData(mode);
      showToast(`Seeded ${res.count} Vitara sample requests into Firestore.`);
      return;
    }
    setSandboxRequests(SEED_REQUESTS);
    setSandboxHistory(SEED_HISTORY);
    setSandboxVision(SEED_VISION);
    setSandboxPrds(SEED_PRDS);
    setSandboxRoadmap(SEED_ROADMAP);
    setSandboxFramework(SEED_FRAMEWORK);
    setSandboxNotifications(SEED_NOTIFICATIONS);
    setSandboxIntakeLogs(SEED_INTAKE_LOGS);
    setSandboxUsers(SEED_USERS);
    showToast('Sandbox data reset to Vitara defaults.');
  };

  const signOutUser = async () => {
    if (firebaseAuth) {
      await signOut(firebaseAuth);
      showToast('Signed out — switched to Interactive Sandbox.');
    }
  };

  return {
    authReady,
    isLive,
    persona,
    isAdmin,
    isSuperAdmin,
    sandboxRole,
    setSandboxRole,
    sandboxHistory,
    requests,
    vision,
    prds,
    roadmap,
    framework,
    notifications,
    intakeLogs,
    users,
    intakeSettings,
    errorBanner,
    toast,
    showToast,
    createRequest,
    updateRequest,
    declineRequest,
    withdrawRequest,
    toggleWatch,
    respondUnitImpact,
    rescoreRequest,
    updateVision,
    upsertPrd,
    ingestRoadmap,
    updateFramework,
    markNotificationsRead,
    setUserRole,
    configureIntake,
    seedData,
    signOutUser,
  };
}
