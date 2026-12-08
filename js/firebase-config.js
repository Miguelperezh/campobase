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

// Original PIN-only entry (admin / delegate / demo), restored without any
// extra backend: the client derives SHA-256(`${salt}:${pin}`) exactly as
// the original app did and signs in to a Firebase Auth technical identity
// whose password is the migrated PIN hash (set server-side by
// provision-pin-identities.mjs). Only the salts live here; they are not
// secret (the original app synced them to every device). Neither the PIN
// nor its hash is ever in the client, and a wrong PIN fails Firebase Auth
// sign-in, which Google rate-limits.
export const PIN_IDENTITIES = Object.freeze({
  pinSalt: 'c928a1e4fd91ae2cd1383f3274ca55fc',
  demoPinSalt: 'a9c21b1b-8627-4a59-9fbb-f41304903426',
  ownerEmail: 'pin-admin@campobase.invalid',
  delegateEmail: 'pin-delegate@campobase.invalid',
  demoEmail: 'pin-demo@campobase.invalid',
});

export const CAMPOBASE_FEATURES = Object.freeze({
  firebaseAuth: true,
  firestoreSync: true,
  localPinLock: true,
  remotePinLogin: true,
  delegateInvites: false,
  promoCodes: false,
  stripeBilling: false,
  uploadedVideos: false,
});

export function workerRequiredError(feature) {
  const error = new Error(
    `«${feature}» está desactivado por ahora. ` +
    'El resto de la app y la sincronización siguen funcionando.',
  );
  error.code = 'CAMPOBASE_WORKER_REQUIRED';
  error.feature = feature;
  return error;
}
