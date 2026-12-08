// Browser bootstrap for the static CampoBase PWA. The modular Firebase SDK is
// vendored in vendor/firebase/ (v12.11.0) so the PWA starts offline. Firestore's
// persistent cache is a second layer; db.js IndexedDB + syncQueue remains the
// authoritative offline queue, so a change made without coverage is retained
// locally and flushed by the existing sync flow when connectivity returns.

import { createFirebaseCloudStore } from './firebase-cloud-store.js';

const FIREBASE_SDK_VERSION = '12.11.0';
const cdn = name => new URL(`../vendor/firebase/${name}`, import.meta.url).href; // SDK vendorizado v12.11.0: arranque offline

let cached = null;
let loading = null;

export async function loadFirebase(config) {
  if (cached?.config?.projectId === config?.projectId) return cached;
  if (loading?.projectId === config?.projectId) return loading.promise;
  if (!config?.apiKey || !config?.projectId || !config?.appId) {
    throw new TypeError('Falta la configuración web pública de Firebase.');
  }
  const promise = loadFirebaseOnce(config);
  loading = { projectId: config.projectId, promise };
  try {
    return await promise;
  } finally {
    if (loading?.promise === promise) loading = null;
  }
}

async function loadFirebaseOnce(config) {
  const [appModule, authModule, firestoreModule] = await Promise.all([
    import(cdn('firebase-app.js')),
    import(cdn('firebase-auth.js')),
    import(cdn('firebase-firestore.js')),
  ]);
  const app = appModule.getApps?.().find(item => item.options?.projectId === config.projectId)
    || appModule.initializeApp(config);
  // The app already keeps its authorized snapshots and offline queue in
  // account-scoped IndexedDB. A shared Firestore cache is unnecessary.
  const auth = authModule.getAuth(app);
  await authModule.setPersistence(auth, authModule.browserSessionPersistence);
  const db = firestoreModule.initializeFirestore(app, { ignoreUndefinedProperties: true });
  cached = { app, auth, db, authModule, firestoreModule, config };
  return cached;
}

export async function createCampoBaseCloudStore({
  config,
  teamId = null,
  legacyUserId = null,
  videoGateway = null,
} = {}) {
  const { auth, db, firestoreModule } = await loadFirebase(config);
  const sdk = {
    doc: firestoreModule.doc,
    collection: firestoreModule.collection,
    getDoc: firestoreModule.getDoc,
    getDocFromServer: firestoreModule.getDocFromServer,
    getDocsFromServer: firestoreModule.getDocsFromServer,
    getDocs: firestoreModule.getDocs,
    query: firestoreModule.query,
    where: firestoreModule.where,
    limit: firestoreModule.limit,
    onSnapshot: firestoreModule.onSnapshot,
    runTransaction: firestoreModule.runTransaction,
  };
  return createFirebaseCloudStore({ db, auth, sdk, teamId, legacyUserId, videoGateway });
}

export async function signInWithEmail(config, email, password) {
  const { auth, authModule } = await loadFirebase(config);
  return authModule.signInWithEmailAndPassword(auth, email, password);
}

export async function registerWithEmail(config, email, password) {
  const { auth, authModule } = await loadFirebase(config);
  return authModule.createUserWithEmailAndPassword(auth, email, password);
}

export async function sendPasswordReset(config, email) {
  const { auth, authModule } = await loadFirebase(config);
  return authModule.sendPasswordResetEmail(auth, email);
}

export async function signOutFirebase(config) {
  const { auth, authModule } = await loadFirebase(config);
  return authModule.signOut(auth);
}

export async function onFirebaseAuthState(config, callback) {
  const { auth, authModule } = await loadFirebase(config);
  return authModule.onAuthStateChanged(auth, callback);
}

export async function updateFirebasePassword(config, password) {
  const { auth, authModule } = await loadFirebase(config);
  if (!auth.currentUser) throw new Error('Inicia sesión para cambiar la contraseña.');
  return authModule.updatePassword(auth.currentUser, String(password));
}

export async function waitForFirebaseUser(config) {
  const { auth } = await loadFirebase(config);
  await auth.authStateReady();
  return auth.currentUser || null;
}
