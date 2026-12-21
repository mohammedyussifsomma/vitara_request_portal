import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'treesyt-3bac7',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const PORTAL_ENV: 'production' | 'staging' =
  process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' ? 'staging' : 'production';

export const IS_STAGING = PORTAL_ENV === 'staging';

export const DATABASE_ID = IS_STAGING
  ? 'request-tracker-staging'
  : process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || 'request-tracker';

export const FUNCTIONS_REGION = 'us-central1';

export const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.appId && firebaseConfig.projectId
);

export const firebaseApp = hasFirebaseConfig
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
export const firestoreDb = firebaseApp
  ? getFirestore(firebaseApp, DATABASE_ID)
  : null;
export const firebaseFunctions = firebaseApp
  ? getFunctions(firebaseApp, FUNCTIONS_REGION)
  : null;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
