import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const isConfigured = Boolean(config.apiKey && config.projectId);

export const app = initializeApp(isConfigured ? config : { apiKey: 'demo', projectId: 'demo-prompt-harem', appId: 'demo' });
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
// Cache locale persistente: riduce le letture Firestore (quota Spark: 50.000/giorno) e abilita l'uso offline.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
