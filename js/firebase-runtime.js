// CampoBase Firebase runtime: one place that owns Auth session, profile/team
// context and the Firestore cloud store. db.js keeps IndexedDB + syncQueue as
// the offline source of truth; this runtime only supplies the cloud adapter
// and identity, so offline edits queue locally and flush on reconnect.

import {
  createCampoBaseCloudStore,
  loadFirebase,
  onFirebaseAuthState,
  registerWithEmail,
  sendPasswordReset,
  signInWithEmail,
  signOutFirebase,
  updateFirebasePassword,
  waitForFirebaseUser,
} from './firebase-browser.js';
import { firebaseTeamPrincipal } from './firebase-model.js';
import { CAMPOBASE_FEATURES, FIREBASE_CONFIG, PIN_IDENTITIES, workerRequiredError } from './firebase-config.js';

export { CAMPOBASE_FEATURES, FIREBASE_CONFIG, PIN_IDENTITIES, workerRequiredError };

let cloudStorePromise = null;
let contextCache = null;
let contextRequest = null;
let pinRequest = Promise.resolve();

export async function firebase() {
  return loadFirebase(FIREBASE_CONFIG);
}
export async function currentFirebaseUser() {
  const { auth } = await firebase();
  return auth.currentUser || null;
}
export async function waitForUser() {
  return waitForFirebaseUser(FIREBASE_CONFIG);
}
export async function onAuthState(callback) {
  return onFirebaseAuthState(FIREBASE_CONFIG, callback);
}
export async function signIn(email, password) {
  const credential = await signInWithEmail(FIREBASE_CONFIG, email, password);
  contextCache = null;
  return credential.user;
}
export async function register(email, password) {
  const credential = await registerWithEmail(FIREBASE_CONFIG, email, password);
  contextCache = null;
  return credential.user;
}
export async function resetPassword(email) {
  return sendPasswordReset(FIREBASE_CONFIG, email);
}
export async function changePassword(password) {
  return updateFirebasePassword(FIREBASE_CONFIG, password);
}
export async function signOut() {
  contextCache = null;
  cloudStorePromise = null;
  return signOutFirebase(FIREBASE_CONFIG);
}

async function docData(path) {
  const { db, firestoreModule } = await firebase();
  const snap = await firestoreModule.getDocFromServer(firestoreModule.doc(db, ...path));
  return snap.exists() ? snap.data() : null;
}
async function setDocData(path, data, merge = true) {
  const { db, firestoreModule } = await firebase();
  return firestoreModule.setDoc(firestoreModule.doc(db, ...path), data, { merge });
}

// Profile + team context in the shape the old Supabase UI consumed:
// { userId, teamId, ownerUserId, role, delegate, permissions, profile, team }
export async function fetchTeamContext({ force = false } = {}) {
  const user = await waitForUser();
  if (!user) return null;
  if (!force && contextCache?.actor === user && Date.now() - contextCache.checkedAt < 2000) return contextCache.value;
  if (contextRequest?.actor === user) return contextRequest.promise;
  const promise = (async () => {
    const profile = await docData(['users', user.uid]);
    const teamId = profile?.teamId;
    if (!teamId) return null;
    const team = await docData(['teams', teamId]);
    if (await currentFirebaseUser() !== user) throw new Error('La cuenta ha cambiado. Introduce de nuevo tu PIN.');
    const principal = firebaseTeamPrincipal(user, profile, teamId, team);
    if (!principal) return null;
    const value = {
      ...principal,
      email: user.email || profile.email || '',
      delegate: principal.role === 'delegate',
      permissions: Array.isArray(team.delegatePermissions) ? [...team.delegatePermissions] : [],
      accessState: team.accessState || 'pending',
      accessUntilMs: team.accessUntilMs ?? null,
      profile,
      team,
    };
    contextCache = { actor: user, value, checkedAt: Date.now() };
    return value;
  })().finally(() => {
    if (contextRequest?.promise === promise) contextRequest = null;
  });
  contextRequest = { actor: user, promise };
  return promise;
}

export async function fetchProfile(userId = '') {
  const user = await waitForUser();
  const id = userId || user?.uid || '';
  if (!id) return null;
  const profile = await docData(['users', id]);
  if (!profile) return null;
  return {
    id,
    username: profile.username || '',
    email: profile.email || user?.email || '',
    full_name: profile.fullName || profile.full_name || '',
    club_name: profile.clubName || profile.club_name || '',
    role: profile.role || null,
    avatar_url: profile.avatarUrl || profile.avatar_url || null,
    teamId: profile.teamId || null,
  };
}

// Delegate account as seen by the owner. Membership/permissions live on the
// team document; inviting a new delegate needs the Worker.
export async function fetchDelegateAccount() {
  const context = await fetchTeamContext();
  if (!context?.team) return null;
  const entry = Object.entries(context.team.memberRoles || {})
    .find(([, role]) => role === 'delegate');
  if (!entry) return null;
  return {
    userId: entry[0],
    role: 'delegate',
    permissions: [...context.permissions],
    teamId: context.teamId,
  };
}

// Owner can update delegate permissions directly: rules allow the owner to
// update the team document but never accessState/ownerUid.
export async function saveDelegatePermissions(permissions = [], { expectedUserId, assertCurrent } = {}) {
  const context = await fetchTeamContext({ force: true });
  if (!context?.teamId || context.role !== 'owner' || (expectedUserId && expectedUserId !== context.userId)) {
    throw new Error('Solo el propietario puede cambiar los permisos del delegado.');
  }
  const clean = [...new Set((Array.isArray(permissions) ? permissions : [])
    .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
  const { db, firestoreModule, auth } = await firebase();
  assertCurrent?.();
  if (auth.currentUser?.uid !== context.authUid) throw new Error('La cuenta ha cambiado.');
  await firestoreModule.updateDoc(firestoreModule.doc(db, 'teams', context.teamId), { delegatePermissions: clean });
  assertCurrent?.();
  contextCache = null;
  return { permissions: clean };
}

export async function inviteDelegate() {
  throw workerRequiredError('invitar al delegado');
}

// Registration without Worker: reserve username, create a pending profile and
// a pending team. Access is NOT granted from the client; the Worker/importer
// activates it. Migrated users already have teamId/access from the importer.
export async function provisionPendingAccount(user, { username, fullName = '', clubName = '' } = {}) {
  const { db, firestoreModule } = await firebase();
  const teamId = `team-${user.uid}`;
  // Username reservation: create-only rule; a clash surfaces as permission error.
  await firestoreModule.setDoc(firestoreModule.doc(db, 'usernames', username), {
    uid: user.uid, createdAt: Date.now(),
  });
  await setDocData(['users', user.uid], {
    email: user.email || '',
    username,
    fullName,
    clubName: clubName || 'Mi equipo',
    pendingTeamId: teamId,
    createdAt: Date.now(),
  }, false);
  await firestoreModule.setDoc(firestoreModule.doc(db, 'teams', teamId), {
    ownerUid: user.uid,
    memberUids: [user.uid],
    memberRoles: { [user.uid]: 'owner' },
    delegatePermissions: [],
    accessState: 'pending',
    accessUntilMs: null,
    name: clubName || 'Mi equipo',
    createdAt: Date.now(),
  });
  await firestoreModule.setDoc(
    firestoreModule.doc(db, 'teams', teamId, 'members', user.uid),
    { uid: user.uid, role: 'owner' },
  ).catch(() => null); // members write needs active access; team doc is authoritative
  contextCache = null;
  return { teamId, accessState: 'pending' };
}

export function getCloudStore() {
  if (!cloudStorePromise) {
    cloudStorePromise = createCampoBaseCloudStore({ config: FIREBASE_CONFIG });
  }
  return cloudStorePromise;
}

// Wire Firebase into db.js. Call once at startup, before syncFromCloud().
// configureCloudStore/configureUserDatabase are injected to avoid a circular
// import with db.js/auth-manager.js.
export async function initFirebaseCampoBase({ configureCloudStore, configureUserDatabase, onUser } = {}) {
  const store = await getCloudStore();
  configureCloudStore?.(store);
  const user = await waitForUser();
  if (user) {
    configureUserDatabase?.(user.uid);
    onUser?.(user, await fetchTeamContext().catch(() => null));
  }
  const unsubscribe = await onAuthState(async nextUser => {
    contextCache = null;
    if (nextUser) configureUserDatabase?.(nextUser.uid);
    onUser?.(nextUser, nextUser ? await fetchTeamContext().catch(() => null) : null);
  });
  return { store, user, unsubscribe };
}

// Original PIN-only entry without any extra backend. The derived value is
// SHA-256(`${salt}:${pin}`), exactly the original hashPin(); each technical
// identity's Firebase Auth password is the migrated hash, set server-side.
// Neither PIN nor hash is in the client. Wrong PIN = failed Auth sign-in
// (rate-limited by Google). Demo signs in only to verify, then signs out
// and opens the isolated local demo, as before.
async function derivePinPassword(pin, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function signInWithPinIdentity(pin, requestedRole = 'auto', assertCurrent = () => {}) {
  const attempt = pinRequest.then(() => verifyPinIdentity(pin, requestedRole, assertCurrent));
  pinRequest = attempt.catch(() => {});
  return attempt;
}

async function verifyPinIdentity(pin, requestedRole, assertCurrent) {
  const candidates = [
    { role: 'owner', email: PIN_IDENTITIES.ownerEmail, salt: PIN_IDENTITIES.pinSalt },
    { role: 'delegate', email: PIN_IDENTITIES.delegateEmail, salt: PIN_IDENTITIES.pinSalt },
    { role: 'demo', email: PIN_IDENTITIES.demoEmail, salt: PIN_IDENTITIES.demoPinSalt },
  ].filter(candidate => requestedRole === 'auto' || candidate.role === requestedRole);
  for (const candidate of candidates) {
    assertCurrent();
    const password = await derivePinPassword(pin, candidate.salt);
    assertCurrent();
    let credential;
    try {
      credential = await signInWithEmail(FIREBASE_CONFIG, candidate.email, password);
    } catch (error) {
      if (/too-many-requests/.test(error?.code || '')) {
        throw new Error('Demasiados intentos. Espera unos minutos y vuelve a intentarlo.');
      }
      if (/invalid-credential|wrong-password|user-not-found/.test(error?.code || '')) continue;
      throw new Error('No se pudo comprobar el PIN en Firebase. Revisa la conexión y vuelve a intentarlo.');
    }
    contextCache = null;
    try {
      assertCurrent();
      if (candidate.role === 'demo') {
        await signOut();
        assertCurrent();
        return { role: 'demo' };
      }
      const context = await fetchTeamContext({ force: true });
      assertCurrent();
      if (context?.role !== candidate.role || context.authUid !== credential.user.uid
        || !['active', 'trial', 'gift_free'].includes(context.accessState)
        || (context.accessUntilMs !== null && Number(context.accessUntilMs) <= Date.now())) {
        throw new Error('El PIN se verificó, pero el acceso al equipo no está habilitado.');
      }
      return { ...context, user: credential.user };
    } catch (error) {
      if (await currentFirebaseUser() === credential.user) await signOut().catch(() => {});
      throw error;
    }
  }
  throw new Error('PIN incorrecto. Comprueba que estás usando el PIN de CampoBase de esta cuenta.');
}
