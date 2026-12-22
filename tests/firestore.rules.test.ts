import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'treesyt-3bac7-rules-test';
const RULES_PATH = path.resolve(__dirname, '../firestore.rules');

function parseEmulatorHost(): { host: string; port: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return {
    host: host || '127.0.0.1',
    port: Number(portStr || '8080'),
  };
}

let testEnv: RulesTestEnvironment;

async function seedFixtureData() {
  const now = Timestamp.fromDate(new Date('2026-12-20T12:00:00Z'));

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await setDoc(doc(db, 'requests', 'req-team'), {
      displayId: 'REQ-104',
      title: 'Team-wide inventory request',
      problem: 'Manual reconciliation across two sheets.',
      team: 'Ops',
      requesterUid: 'owner-emp',
      requesterName: 'Ama Boateng',
      visibility: 'team',
      status: 'Backlog',
      impactedUnitNames: ['Ops'],
      updatedAt: now,
      createdAt: now,
    });

    await setDoc(doc(db, 'requests', 'req-team', 'history', 'h-team-1'), {
      type: 'created',
      actorUid: 'owner-emp',
      actorName: 'Ama Boateng',
      actorRole: 'employee',
      reason: 'Created',
      changes: [],
      createdAt: now,
    });

    await setDoc(doc(db, 'requests', 'req-restricted'), {
      displayId: 'REQ-106',
      title: 'Restricted dual-approval financial write-off threshold',
      problem: 'Confidential threshold for Finance & Ops.',
      team: 'Finance',
      requesterUid: 'owner-emp',
      requesterName: 'Ama Boateng',
      visibility: 'restricted',
      status: 'Under review',
      impactedUnitNames: ['Finance', 'Ops'],
      updatedAt: now,
      createdAt: now,
    });

    await setDoc(
      doc(db, 'requests', 'req-restricted', 'history', 'h-restricted-1'),
      {
        type: 'created',
        actorUid: 'owner-emp',
        actorName: 'Ama Boateng',
        actorRole: 'employee',
        reason: 'Restricted creation event',
        changes: [],
        createdAt: now,
      }
    );

    await setDoc(doc(db, 'requests', 'req-restricted-legacy'), {
      displayId: 'REQ-109',
      title: 'Legacy restricted doc missing impactedUnitNames',
      problem: 'Tests defensive list check in rules.',
      team: 'Finance',
      requesterUid: 'owner-emp',
      requesterName: 'Ama Boateng',
      visibility: 'restricted',
      status: 'Under review',
      updatedAt: now,
      createdAt: now,
    });

    // Orphan history event (parent request doc does NOT exist)
    await setDoc(
      doc(db, 'requests', 'req-missing-parent', 'history', 'h-orphan-1'),
      {
        type: 'created',
        actorUid: 'owner-emp',
        actorName: 'Ama Boateng',
        actorRole: 'employee',
        reason: 'Orphan event',
        changes: [],
        createdAt: now,
      }
    );

    // Optional image attachments on team, restricted, and orphan requests
    await setDoc(doc(db, 'requests', 'req-team', 'attachments', 'primary'), {
      fileName: 'team-shot.png',
      mimeType: 'image/png',
      sizeBytes: 68,
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      createdAt: now,
    });
    await setDoc(
      doc(db, 'requests', 'req-restricted', 'attachments', 'primary'),
      {
        fileName: 'confidential.png',
        mimeType: 'image/png',
        sizeBytes: 68,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        createdAt: now,
      }
    );
    await setDoc(
      doc(db, 'requests', 'req-missing-parent', 'attachments', 'primary'),
      {
        fileName: 'orphan.png',
        mimeType: 'image/png',
        sizeBytes: 68,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        createdAt: now,
      }
    );

    await setDoc(doc(db, 'notifications', 'notif-owner'), {
      recipientUid: 'owner-emp',
      type: 'status_evolution',
      requestId: 'req-team',
      requestDisplayId: 'REQ-104',
      requestTitle: 'Team-wide inventory request',
      message: 'Status changed to Backlog',
      read: false,
      createdAt: now,
    });

    await setDoc(doc(db, 'notifications', 'notif-other'), {
      recipientUid: 'other-emp',
      type: 'status_evolution',
      requestId: 'req-team',
      requestDisplayId: 'REQ-104',
      requestTitle: 'Team-wide inventory request',
      message: 'Private notification for other employee',
      read: false,
      createdAt: now,
    });

    await setDoc(doc(db, 'user_profiles', 'owner-emp'), {
      uid: 'owner-emp',
      displayName: 'Ama Boateng',
      role: 'employee',
      unit: 'Ops',
      updatedAt: now,
    });

    await setDoc(doc(db, 'user_profiles', 'other-emp'), {
      uid: 'other-emp',
      displayName: 'Kwame Mensah',
      role: 'employee',
      unit: 'Logistics',
      updatedAt: now,
    });

    await setDoc(doc(db, 'vision_config', 'active'), {
      visionStatement: 'Vitara 2027 Vision',
      quarterLabel: 'Q1 2027',
    });

    await setDoc(doc(db, 'vision_config', 'intake_public'), {
      googleFormUrl: 'https://docs.google.com/forms/d/test/viewform',
      hasSecret: true,
    });

    await setDoc(doc(db, 'product_prds', 'prd-1'), {
      code: 'SPEC-001',
      title: 'TreeSyt Inventory Spec',
      linkedRequestIds: ['req-team'],
    });

    await setDoc(doc(db, 'roadmap_items', 'rm-1'), {
      code: 'RM-01',
      title: 'Offline Warehouse Sync',
      quarter: 'Q1 2027',
    });

    await setDoc(doc(db, 'decision_framework', 'active'), {
      name: 'Vitara Scoring Matrix',
      sprintCapacityPoints: 40,
    });

    await setDoc(doc(db, 'intake_logs', 'ilog-1'), {
      source: 'Google Form',
      displayId: 'REQ-104',
      createdAt: now,
    });

    await setDoc(doc(db, 'integrations_public', 'ai_settings'), {
      model: 'gemini-2.5-flash',
      backend: 'firebase_google_ai',
    });

    await setDoc(doc(db, 'integrations_public', 'connectors'), {
      items: [{ id: 'c1', name: 'Google Chat', maskedUrl: 'https://chat.googleapis.com/***' }],
    });

    await setDoc(doc(db, 'automation_logs', 'alog-1'), {
      connectorId: 'c1',
      event: 'request.created',
      status: 'sent',
      createdAt: now,
    });

    await setDoc(doc(db, 'role_invites', 'inv_123'), {
      email: 'future.lead@vitara.ag',
      role: 'unit_lead',
      unit: 'Finance',
    });

    await setDoc(doc(db, 'meta', 'counters'), {
      nextRequestNumber: 120,
    });

    await setDoc(doc(db, 'meta', 'integrations_secrets'), {
      items: [{ id: 'c1', webhookUrl: 'https://chat.googleapis.com/secret' }],
    });

    await setDoc(doc(db, 'meta', 'form_resp_deadbeef'), {
      sourceResponseId: 'resp-1',
      requestId: 'req-team',
    });

    await setDoc(doc(db, 'unexpected_collection', 'doc-1'), {
      secret: true,
    });
  });
}

describe('Firestore Security Rules (Dynamic Emulator Verification)', () => {
  beforeAll(async () => {
    const { host, port } = parseEmulatorHost();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port,
        rules: fs.readFileSync(RULES_PATH, 'utf8'),
      },
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedFixtureData();
  });

  // Helper contexts
  const unauthDb = () => testEnv.unauthenticatedContext().firestore();

  const unverifiedVitaraDb = () =>
    testEnv
      .authenticatedContext('unverified-emp', {
        email: 'unverified@vitara.ag',
        email_verified: false,
        rtRole: 'employee',
      })
      .firestore();

  const unauthorizedExternalDb = () =>
    testEnv
      .authenticatedContext('ext-uninvited', {
        email: 'outsider@gmail.com',
        email_verified: true,
      })
      .firestore();

  const invitedExternalDb = () =>
    testEnv
      .authenticatedContext('ext-invited', {
        email: 'consultant@partner.org',
        email_verified: true,
        rtRole: 'employee',
        rtInvited: true,
      })
      .firestore();

  const sommalifeDb = () =>
    testEnv
      .authenticatedContext('somma-emp', {
        email: 'ops@sommalife.com',
        email_verified: true,
        rtRole: 'employee',
      })
      .firestore();

  const ownerEmpDb = () =>
    testEnv
      .authenticatedContext('owner-emp', {
        email: 'ama.boateng@vitara.ag',
        email_verified: true,
        rtRole: 'employee',
      })
      .firestore();

  const otherEmpDb = (rtPerms: string[] = []) =>
    testEnv
      .authenticatedContext('other-emp', {
        email: 'kwame.mensah@vitara.ag',
        email_verified: true,
        rtRole: 'employee',
        rtPerms,
      })
      .firestore();

  const financeLeadDb = () =>
    testEnv
      .authenticatedContext('lead-finance', {
        email: 'senyo@vitara.ag',
        email_verified: true,
        rtRole: 'unit_lead',
        rtUnit: 'Finance',
      })
      .firestore();

  const logisticsLeadDb = () =>
    testEnv
      .authenticatedContext('lead-logistics', {
        email: 'kofi@vitara.ag',
        email_verified: true,
        rtRole: 'unit_lead',
        rtUnit: 'Logistics',
      })
      .firestore();

  const adminDb = () =>
    testEnv
      .authenticatedContext('prod-admin', {
        email: 'product@vitara.ag',
        email_verified: true,
        rtRole: 'admin',
      })
      .firestore();

  const superAdminDb = () =>
    testEnv
      .authenticatedContext('super-admin', {
        email: 'mohammedyussif@vitara.ag',
        email_verified: true,
        rtRole: 'super_admin',
      })
      .firestore();

  it('denies unauthenticated, unverified-email, and uninvited external users across all collections', async () => {
    const unverifiedSuperAdminDb = testEnv
      .authenticatedContext('unverified-sa', {
        email: 'mohammedyussif@vitara.ag',
        email_verified: false,
        rtRole: 'super_admin',
        rtInvited: true,
      })
      .firestore();

    const uppercaseVitaraDb = testEnv
      .authenticatedContext('upper-emp', {
        email: 'AMA.BOATENG@VITARA.AG',
        email_verified: true,
        rtRole: 'employee',
      })
      .firestore();

    for (const db of [
      unauthDb(),
      unverifiedVitaraDb(),
      unverifiedSuperAdminDb,
      unauthorizedExternalDb(),
    ]) {
      await assertFails(getDoc(doc(db, 'requests', 'req-team')));
      await assertFails(getDoc(doc(db, 'requests', 'req-restricted')));
      await assertFails(
        getDoc(doc(db, 'requests', 'req-team', 'history', 'h-team-1'))
      );
      await assertFails(getDoc(doc(db, 'notifications', 'notif-owner')));
      await assertFails(getDoc(doc(db, 'user_profiles', 'owner-emp')));
      await assertFails(getDoc(doc(db, 'integrations_public', 'ai_settings')));
      await assertFails(getDoc(doc(db, 'vision_config', 'active')));
      await assertFails(getDoc(doc(db, 'product_prds', 'prd-1')));
    }

    // Verified @sommalife.com, uppercase @VITARA.AG, and explicitly invited external (rtInvited: true) users ARE allowed team reads
    for (const db of [sommalifeDb(), uppercaseVitaraDb, invitedExternalDb()]) {
      await assertSucceeds(getDoc(doc(db, 'requests', 'req-team')));
      await assertSucceeds(
        getDoc(doc(db, 'integrations_public', 'ai_settings'))
      );
      // But they still CANNOT read someone else's restricted request
      await assertFails(getDoc(doc(db, 'requests', 'req-restricted')));
    }
  });

  it('enforces strict restricted request visibility across owner, impacted unit_lead, non-impacted unit_lead, unrelated employee, and admin', async () => {
    // Owner can get & list own restricted request
    await assertSucceeds(getDoc(doc(ownerEmpDb(), 'requests', 'req-restricted')));
    await assertSucceeds(
      getDocs(
        query(
          collection(ownerEmpDb(), 'requests'),
          where('requesterUid', '==', 'owner-emp'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      )
    );

    // Impacted unit_lead (Finance) can get & list impacted restricted request
    await assertSucceeds(
      getDoc(doc(financeLeadDb(), 'requests', 'req-restricted'))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(financeLeadDb(), 'requests'),
          where('impactedUnitNames', 'array-contains', 'Finance'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      )
    );

    // Non-impacted unit_lead (Logistics) CANNOT get restricted request or run unfiltered list
    await assertFails(
      getDoc(doc(logisticsLeadDb(), 'requests', 'req-restricted'))
    );
    await assertFails(
      getDocs(
        query(
          collection(logisticsLeadDb(), 'requests'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      )
    );

    // Unrelated employee CANNOT get restricted request or run unfiltered list,
    // but CAN list team-visible requests
    await assertFails(getDoc(doc(otherEmpDb(), 'requests', 'req-restricted')));
    await assertFails(
      getDocs(
        query(
          collection(otherEmpDb(), 'requests'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      )
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(otherEmpDb(), 'requests'),
          where('visibility', '==', 'team'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      )
    );

    // Admin and Super Admin CAN get restricted request AND run unfiltered list
    for (const db of [adminDb(), superAdminDb()]) {
      await assertSucceeds(getDoc(doc(db, 'requests', 'req-restricted')));
      await assertSucceeds(getDoc(doc(db, 'requests', 'req-restricted-legacy')));
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'requests'),
            orderBy('updatedAt', 'desc'),
            limit(50)
          )
        )
      );
    }

    // Legacy restricted request missing impactedUnitNames cleanly denies unit_lead and allows owner
    await assertFails(
      getDoc(doc(financeLeadDb(), 'requests', 'req-restricted-legacy'))
    );
    await assertSucceeds(
      getDoc(doc(ownerEmpDb(), 'requests', 'req-restricted-legacy'))
    );
  });

  it('enforces history subcollection parent isolation including non-existent parent denial', async () => {
    // Team request history readable by unrelated employee
    await assertSucceeds(
      getDoc(doc(otherEmpDb(), 'requests', 'req-team', 'history', 'h-team-1'))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(otherEmpDb(), 'requests', 'req-team', 'history'),
          orderBy('createdAt', 'desc'),
          limit(50)
        )
      )
    );

    // Restricted request history: allowed for owner, Finance unit_lead, admin, super_admin
    for (const db of [
      ownerEmpDb(),
      financeLeadDb(),
      adminDb(),
      superAdminDb(),
    ]) {
      await assertSucceeds(
        getDoc(
          doc(db, 'requests', 'req-restricted', 'history', 'h-restricted-1')
        )
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'requests', 'req-restricted', 'history'),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        )
      );
    }

    // Restricted request history: DENIED for non-impacted Logistics unit_lead and unrelated employee
    for (const db of [logisticsLeadDb(), otherEmpDb()]) {
      await assertFails(
        getDoc(
          doc(db, 'requests', 'req-restricted', 'history', 'h-restricted-1')
        )
      );
      await assertFails(
        getDocs(
          query(
            collection(db, 'requests', 'req-restricted', 'history'),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        )
      );
    }

    // Orphan history whose parent request does not exist is DENIED even for super_admin
    await assertFails(
      getDoc(
        doc(
          superAdminDb(),
          'requests',
          'req-missing-parent',
          'history',
          'h-orphan-1'
        )
      )
    );
  });

  it('isolates notifications strictly to recipientUid', async () => {
    await assertSucceeds(
      getDoc(doc(ownerEmpDb(), 'notifications', 'notif-owner'))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(ownerEmpDb(), 'notifications'),
          where('recipientUid', '==', 'owner-emp'),
          orderBy('createdAt', 'desc'),
          limit(50)
        )
      )
    );

    // Owner cannot read other employee's notification or list unfiltered
    await assertFails(
      getDoc(doc(ownerEmpDb(), 'notifications', 'notif-other'))
    );
    await assertFails(
      getDocs(
        query(
          collection(ownerEmpDb(), 'notifications'),
          where('recipientUid', '==', 'other-emp')
        )
      )
    );
    await assertFails(getDocs(collection(ownerEmpDb(), 'notifications')));

    // Even admin & super_admin cannot read another user's private notifications
    await assertFails(getDoc(doc(adminDb(), 'notifications', 'notif-owner')));
    await assertFails(
      getDoc(doc(superAdminDb(), 'notifications', 'notif-owner'))
    );
  });

  it('isolates user_profiles to self or super_admin only', async () => {
    await assertSucceeds(getDoc(doc(ownerEmpDb(), 'user_profiles', 'owner-emp')));
    await assertFails(getDoc(doc(ownerEmpDb(), 'user_profiles', 'other-emp')));
    await assertFails(getDocs(collection(ownerEmpDb(), 'user_profiles')));

    // Product Admin is NOT Super Admin — cannot read other user profiles or list directory
    await assertFails(getDoc(doc(adminDb(), 'user_profiles', 'owner-emp')));
    await assertFails(getDocs(collection(adminDb(), 'user_profiles')));

    // Super Admin can read any profile and list directory
    await assertSucceeds(
      getDoc(doc(superAdminDb(), 'user_profiles', 'owner-emp'))
    );
    await assertSucceeds(getDocs(collection(superAdminDb(), 'user_profiles')));
  });

  it('enforces granular rtPerms across vision_config, product_prds, roadmap_items, decision_framework, intake_logs, integrations_public, and automation_logs', async () => {
    // Base employee (no rtPerms) can read ai_settings ONLY
    const baseEmp = otherEmpDb([]);
    await assertSucceeds(
      getDoc(doc(baseEmp, 'integrations_public', 'ai_settings'))
    );
    await assertFails(getDoc(doc(baseEmp, 'vision_config', 'active')));
    await assertFails(getDoc(doc(baseEmp, 'vision_config', 'intake_public')));
    await assertFails(getDoc(doc(baseEmp, 'product_prds', 'prd-1')));
    await assertFails(getDoc(doc(baseEmp, 'roadmap_items', 'rm-1')));
    await assertFails(getDoc(doc(baseEmp, 'decision_framework', 'active')));
    await assertFails(getDoc(doc(baseEmp, 'intake_logs', 'ilog-1')));
    await assertFails(getDoc(doc(baseEmp, 'integrations_public', 'connectors')));
    await assertFails(getDoc(doc(baseEmp, 'automation_logs', 'alog-1')));

    // view_vision only
    const visionEmp = otherEmpDb(['view_vision']);
    await assertSucceeds(getDoc(doc(visionEmp, 'vision_config', 'active')));
    await assertFails(getDoc(doc(visionEmp, 'vision_config', 'intake_public')));
    await assertFails(getDoc(doc(visionEmp, 'product_prds', 'prd-1')));

    // view_product_hub only
    const hubEmp = otherEmpDb(['view_product_hub']);
    await assertSucceeds(getDoc(doc(hubEmp, 'product_prds', 'prd-1')));
    await assertSucceeds(getDoc(doc(hubEmp, 'roadmap_items', 'rm-1')));
    await assertSucceeds(getDoc(doc(hubEmp, 'decision_framework', 'active')));
    await assertFails(getDoc(doc(hubEmp, 'vision_config', 'active')));
    await assertFails(getDoc(doc(hubEmp, 'intake_logs', 'ilog-1')));

    // view_ai_tools only
    const aiEmp = otherEmpDb(['view_ai_tools']);
    await assertSucceeds(getDoc(doc(aiEmp, 'vision_config', 'intake_public')));
    await assertSucceeds(getDoc(doc(aiEmp, 'intake_logs', 'ilog-1')));
    await assertSucceeds(
      getDoc(doc(aiEmp, 'integrations_public', 'connectors'))
    );
    await assertSucceeds(getDoc(doc(aiEmp, 'automation_logs', 'alog-1')));
    await assertFails(getDoc(doc(aiEmp, 'vision_config', 'active')));
    await assertFails(getDoc(doc(aiEmp, 'product_prds', 'prd-1')));

    // Admin has access to all module collections without explicit rtPerms
    const adm = adminDb();
    await assertSucceeds(getDoc(doc(adm, 'vision_config', 'active')));
    await assertSucceeds(getDoc(doc(adm, 'vision_config', 'intake_public')));
    await assertSucceeds(getDoc(doc(adm, 'product_prds', 'prd-1')));
    await assertSucceeds(getDoc(doc(adm, 'roadmap_items', 'rm-1')));
    await assertSucceeds(getDoc(doc(adm, 'decision_framework', 'active')));
    await assertSucceeds(getDoc(doc(adm, 'intake_logs', 'ilog-1')));
    await assertSucceeds(getDoc(doc(adm, 'integrations_public', 'connectors')));
    await assertSucceeds(getDoc(doc(adm, 'automation_logs', 'alog-1')));
  });

  it('completely blocks client reads on role_invites, meta, and unknown collections even for super_admin', async () => {
    for (const db of [otherEmpDb(['view_ai_tools']), adminDb(), superAdminDb()]) {
      await assertFails(getDoc(doc(db, 'role_invites', 'inv_123')));
      await assertFails(getDocs(collection(db, 'role_invites')));
      await assertFails(getDoc(doc(db, 'meta', 'counters')));
      await assertFails(getDoc(doc(db, 'meta', 'integrations_secrets')));
      await assertFails(getDoc(doc(db, 'meta', 'form_resp_deadbeef')));
      await assertFails(getDocs(collection(db, 'meta')));
      await assertFails(getDoc(doc(db, 'unexpected_collection', 'doc-1')));
    }
  });

  it('enforces zero client writes (create, update, delete) across every collection even for super_admin', async () => {
    const sa = superAdminDb();
    const owner = ownerEmpDb();

    // Create attempts
    await assertFails(setDoc(doc(sa, 'requests', 'client-new'), { title: 'x' }));
    await assertFails(
      setDoc(doc(sa, 'requests', 'req-team', 'history', 'h-new'), { type: 'x' })
    );
    await assertFails(
      setDoc(doc(sa, 'requests', 'req-team', 'attachments', 'primary'), {
        fileName: 'hacked.png',
      })
    );
    await assertFails(
      setDoc(doc(owner, 'notifications', 'n-new'), { recipientUid: 'owner-emp' })
    );
    await assertFails(
      setDoc(doc(owner, 'user_profiles', 'owner-emp-2'), { uid: 'owner-emp-2' })
    );
    await assertFails(setDoc(doc(sa, 'vision_config', 'active'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'product_prds', 'prd-new'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'roadmap_items', 'rm-new'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'decision_framework', 'active'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'intake_logs', 'i-new'), { x: 1 }));
    await assertFails(
      setDoc(doc(sa, 'integrations_public', 'ai_settings'), { x: 1 })
    );
    await assertFails(setDoc(doc(sa, 'automation_logs', 'a-new'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'role_invites', 'inv-new'), { x: 1 }));
    await assertFails(setDoc(doc(sa, 'meta', 'counters'), { x: 1 }));
    await assertFails(
      setDoc(doc(sa, 'unexpected_collection', 'doc-new'), { x: 1 })
    );

    // Update attempts
    await assertFails(
      updateDoc(doc(sa, 'requests', 'req-team'), { status: 'Done' })
    );
    await assertFails(
      updateDoc(doc(owner, 'notifications', 'notif-owner'), { read: true })
    );
    await assertFails(
      updateDoc(doc(owner, 'user_profiles', 'owner-emp'), { role: 'super_admin' })
    );
    await assertFails(
      updateDoc(doc(sa, 'product_prds', 'prd-1'), { title: 'Hacked' })
    );

    // Delete attempts
    await assertFails(deleteDoc(doc(sa, 'requests', 'req-team')));
    await assertFails(
      deleteDoc(doc(sa, 'requests', 'req-team', 'history', 'h-team-1'))
    );
    await assertFails(
      deleteDoc(doc(sa, 'requests', 'req-team', 'attachments', 'primary'))
    );
    await assertFails(deleteDoc(doc(owner, 'notifications', 'notif-owner')));
    await assertFails(deleteDoc(doc(sa, 'user_profiles', 'owner-emp')));
    await assertFails(deleteDoc(doc(sa, 'role_invites', 'inv_123')));
    await assertFails(deleteDoc(doc(sa, 'meta', 'counters')));
  });

  it('enforces parent-request RBAC on requests/{requestId}/attachments subcollection', async () => {
    await assertFails(
      getDoc(doc(unauthDb(), 'requests', 'req-team', 'attachments', 'primary'))
    );
    await assertSucceeds(
      getDoc(doc(otherEmpDb(), 'requests', 'req-team', 'attachments', 'primary'))
    );
    await assertSucceeds(
      getDoc(doc(sommalifeDb(), 'requests', 'req-team', 'attachments', 'primary'))
    );
    await assertSucceeds(
      getDoc(
        doc(ownerEmpDb(), 'requests', 'req-restricted', 'attachments', 'primary')
      )
    );
    await assertSucceeds(
      getDoc(
        doc(
          financeLeadDb(),
          'requests',
          'req-restricted',
          'attachments',
          'primary'
        )
      )
    );
    await assertSucceeds(
      getDoc(
        doc(adminDb(), 'requests', 'req-restricted', 'attachments', 'primary')
      )
    );
    await assertFails(
      getDoc(
        doc(otherEmpDb(), 'requests', 'req-restricted', 'attachments', 'primary')
      )
    );
    await assertFails(
      getDoc(
        doc(
          logisticsLeadDb(),
          'requests',
          'req-restricted',
          'attachments',
          'primary'
        )
      )
    );
    await assertFails(
      getDoc(
        doc(
          superAdminDb(),
          'requests',
          'req-missing-parent',
          'attachments',
          'primary'
        )
      )
    );
  });
});
