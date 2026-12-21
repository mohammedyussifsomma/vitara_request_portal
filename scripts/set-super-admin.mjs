#!/usr/bin/env node
/**
 * Grants a VitaraRequestPortal role (default: super_admin) to a Firebase Auth user
 * while preserving all existing custom claims on treesyt-3bac7.
 *
 * Usage:
 *   node scripts/set-super-admin.mjs [email] [role] [unit]
 * Example:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json node scripts/set-super-admin.mjs mohammedyussif@vitara.ag super_admin
 */

import { createRequire } from 'node:module';

const require = createRequire(
  new URL('../functions/package.json', import.meta.url)
);
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

const email = (process.argv[2] || 'mohammedyussif@vitara.ag').trim().toLowerCase();
const role = process.argv[3] || 'super_admin';
const unit = process.argv[4] || null;

const VALID_ROLES = new Set(['employee', 'unit_lead', 'admin', 'super_admin']);
if (!VALID_ROLES.has(role)) {
  console.error(`Invalid role "${role}". Expected one of: ${Array.from(VALID_ROLES).join(', ')}`);
  process.exit(1);
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId: 'treesyt-3bac7',
});

const auth = getAuth(app);
const db = getFirestore(app, 'request-tracker');

try {
  const user = await auth.getUserByEmail(email);
  const existingClaims = user.customClaims || {};
  await auth.setCustomUserClaims(user.uid, {
    ...existingClaims,
    rtRole: role,
    rtUnit: role === 'unit_lead' ? unit : null,
  });

  await db
    .collection('user_profiles')
    .doc(user.uid)
    .set(
      {
        uid: user.uid,
        displayName: user.displayName || email.split('@')[0],
        role,
        unit: role === 'unit_lead' ? unit : null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  console.log(`Updated ${email} (uid=${user.uid}) -> rtRole=${role}${unit ? `, rtUnit=${unit}` : ''}`);
} catch (err) {
  console.error('Failed to assign role:', err.message || err);
  process.exit(1);
}
