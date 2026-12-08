// Public Firebase web config for CampoBase (Spark). This is not a secret;
// access is enforced by Firebase Auth + Firestore Security Rules.
export const FIREBASE_CONFIG = Object.freeze({
  apiKey: 'AIzaSyAM061TuPCzPV1meYsaXjThAqhuMzQSUcI',
  authDomain: 'campobase-340d9.firebaseapp.com',
  projectId: 'campobase-340d9',
  storageBucket: 'campobase-340d9.firebasestorage.app',
  messagingSenderId: '377742578765',
  appId: '1:377742578765:web:670d8b07f5d999df087804',
});

// Features that need a trusted backend. They stay disabled until the free
// Worker exists; the main team/sync flows do not depend on them.
export const CAMPOBASE_FEATURES = Object.freeze({
  firebaseAuth: true,
  firestoreSync: true,
  localPinLock: true,
  remotePinLogin: false,
  delegateInvites: false,
  promoCodes: false,
  stripeBilling: false,
  uploadedVideos: false,
});

export function workerRequiredError(feature) {
  const error = new Error(
    `«${feature}» necesita el backend gratuito de CampoBase y está desactivado por ahora. ` +
    'El resto de la app y la sincronización siguen funcionando.',
  );
  error.code = 'CAMPOBASE_WORKER_REQUIRED';
  error.feature = feature;
  return error;
}
