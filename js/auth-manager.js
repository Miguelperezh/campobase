// Drop-in Firebase replacement for the Supabase auth-manager.js.
// Same exports the PWA already imports. Differences, by design:
// - Login is email/password. Username login only resolves from an account
//   remembered on THIS device (no server lookup, no email enumeration);
//   on a new device the user signs in with email once.
// - PIN-only entry (admin/delegate/demo) is restored via Firebase Auth
//   technical identities; see firebase-runtime signInWithPinIdentity.
// - Registration creates a pending account/team; access activation needs
//   the Worker. Migrated users keep UID/password via Auth import.

import {
  changePassword,
  currentFirebaseUser,
  fetchProfile,
  provisionPendingAccount,
  register,
  resetPassword,
  signIn,
  signInWithPinIdentity,
  signOut,
  waitForUser,
  workerRequiredError,
} from './firebase-runtime.js';
import { assertPinFormat, hasLocalPin, verifyLocalPin } from './local-pin.js';

export const SAAS_USER_STORAGE_KEY = 'campobase.saasUserId';
export const REMEMBERED_ACCOUNT_STORAGE_KEY = 'campobase.rememberedAccount.v1';
export const LEGACY_DATABASE_NAME = 'campobase';
export const DATABASE_VERSION = 3;
export const DATABASE_STORES = ['players', 'callups', 'matches', 'trainings', 'settings', 'syncQueue'];
export const PRODUCTION_APP_URL = 'https://miguelperezh.github.io/campobase/';

const PIN_MODE_KEY = 'campobase.pinAccessMode';
const PIN_LOCK_KEY = 'campobase.pinAccessLocked';
const PIN_REVISION_KEY = 'campobase.pinAccessRevision';
const pinAccessFallback = new Map();
function readPinAccess(key) {
  try { return sessionStorage.getItem(key); } catch { return pinAccessFallback.get(key) || null; }
}
function writePinAccess(key, value) {
  if (value === null) pinAccessFallback.delete(key); else pinAccessFallback.set(key, value);
  try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch {}
}
export function getPinAccessRevision() { return Number(readPinAccess(PIN_REVISION_KEY) || 0); }
export function isPinAccessLocked() { return readPinAccess(PIN_LOCK_KEY) === '1'; }
export function isPinAccessSession() { return readPinAccess(PIN_MODE_KEY) === 'pin'; }
export function lockPinAccess() {
  const revision = getPinAccessRevision() + 1;
  writePinAccess(PIN_LOCK_KEY, '1');
  writePinAccess(PIN_REVISION_KEY, String(revision));
  return revision;
}
export function beginPinAccess() { writePinAccess(PIN_MODE_KEY, 'pin'); return lockPinAccess(); }
export function finishPinAccess(revision) {
  if (revision !== getPinAccessRevision()) return false;
  writePinAccess(PIN_LOCK_KEY, null);
  return true;
}
export function clearPinAccess() {
  lockPinAccess();
  writePinAccess(PIN_MODE_KEY, null);
  writePinAccess(PIN_LOCK_KEY, null);
}

export function normalizeUsername(raw = '') {
  return String(raw).trim().toLocaleLowerCase('es').replace(/^@/, '').replace(/\s+/g, '_');
}
export function classifyIdentifier(identifier = '') {
  const clean = String(identifier).trim();
  if (clean.startsWith('@')) return 'username';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? 'email' : 'username';
}
export function getBoundSaasUserId() {
  try { return String(localStorage.getItem(SAAS_USER_STORAGE_KEY) || ''); } catch { return ''; }
}
export function setBoundSaasUserId(userId) {
  if (!userId) throw new TypeError('Falta el identificador del usuario.');
  try { localStorage.setItem(SAAS_USER_STORAGE_KEY, String(userId)); } catch {}
}
export function clearBoundSaasUserId() {
  try { localStorage.removeItem(SAAS_USER_STORAGE_KEY); } catch {}
}
export function getRememberedSaasAccount() {
  try {
    const parsed = JSON.parse(localStorage.getItem(REMEMBERED_ACCOUNT_STORAGE_KEY) || 'null');
    const id = parsed?.id || parsed?.userId || '';
    return id ? { ...parsed, id: String(id) } : null;
  } catch { return null; }
}
export function rememberSaasAccount(user, profile = {}) {
  const id = user?.id || user?.uid;
  if (!id) throw new TypeError('Falta el usuario que se quiere recordar.');
  const account = {
    id: String(id),
    email: String(profile?.email || user.email || '').trim(),
    username: String(profile?.username || '').trim(),
    fullName: String(profile?.full_name || profile?.fullName || user.displayName || '').trim(),
    clubName: String(profile?.club_name || profile?.clubName || '').trim(),
    rememberedAt: Date.now(),
  };
  try { localStorage.setItem(REMEMBERED_ACCOUNT_STORAGE_KEY, JSON.stringify(account)); } catch {}
  return account;
}
export function clearRememberedSaasAccount() {
  try { localStorage.removeItem(REMEMBERED_ACCOUNT_STORAGE_KEY); } catch {}
}
export function userDatabaseName(userId) {
  if (!userId) throw new TypeError('Falta el usuario para aislar la base local.');
  return `campobase_${String(userId)}`;
}

function sessionShape(user) {
  if (!user) return null;
  // PIN technical identities map back to the owner uid the app is bound to.
  let mappedId = user.uid;
  if (String(user.uid).startsWith('campobase-pin-')) {
    try { mappedId = localStorage.getItem('campobase.pinOwner.' + user.uid) || getBoundSaasUserId() || user.uid; } catch {}
  }
  return { user: { id: mappedId, uid: user.uid, email: user.email || '' } };
}
export async function getCurrentSession() {
  return sessionShape(await waitForUser());
}
export async function getCurrentProfile(_client, userId = '') {
  return fetchProfile(userId);
}

function rememberedEmailForUsername(username) {
  const remembered = getRememberedSaasAccount();
  if (remembered?.email && normalizeUsername(remembered.username) === normalizeUsername(username)) {
    return remembered.email;
  }
  return '';
}

export async function signInWithCampoBasePin(_client, _userIdOrIdentifier, pin, requestedRole = 'auto') {
  assertPinFormat(pin);
  const result = await signInWithPinIdentity(pin, requestedRole);
  if (result.role === 'demo') return { user: null, role: 'demo' };
  // Local database stays bound to the owner uid, as in the original app,
  // so divergent mobile/computer data merges instead of opening a new DB.
  setBoundSaasUserId(result.ownerUserId);
  try { localStorage.setItem('campobase.pinOwner.' + result.user.uid, result.ownerUserId); } catch {}
  const session = { user: { id: result.ownerUserId, uid: result.user.uid, email: result.user.email || '' } };
  session.user.app_metadata = {
    campobase_role: result.role === 'delegate' ? 'delegate_pin' : 'owner',
    campobase_owner_id: result.ownerUserId || '',
    campobase_team_id: result.teamId || '',
  };
  return session;
}

export async function loginWithEmailOrUsername(_client, identifier, password) {
  const cleanId = String(identifier || '').trim();
  if (!cleanId) throw new Error('Introduce tu correo o nombre de usuario.');
  if (!password) throw new Error('Introduce tu contraseña.');
  let email = '';
  if (classifyIdentifier(cleanId) === 'email') {
    email = cleanId.toLocaleLowerCase('es');
  } else {
    email = rememberedEmailForUsername(cleanId);
    if (!email) {
      throw new Error('En este dispositivo entra primero con tu correo; después podrás usar tu usuario.');
    }
  }
  try {
    const user = await signIn(email, String(password));
    setBoundSaasUserId(user.uid);
    const profile = await fetchProfile(user.uid).catch(() => null);
    rememberSaasAccount(user, profile || {});
    return { session: sessionShape(user), user: sessionShape(user).user };
  } catch (error) {
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(error?.code || '')) {
      throw new Error('Correo, usuario o contraseña incorrectos.');
    }
    throw error;
  }
}

export async function registerCoachAccount(_client, { email, username, password, fullName = '', clubName = '' }) {
  const cleanEmail = String(email || '').trim().toLocaleLowerCase('es');
  const cleanUsername = normalizeUsername(username);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Introduce un correo electrónico válido.');
  if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) throw new Error('El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo.');
  if (String(password).length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
  if (!String(fullName).trim()) throw new Error('Introduce tu nombre y apellidos.');
  const user = await register(cleanEmail, String(password));
  try {
    await provisionPendingAccount(user, {
      username: cleanUsername, fullName: String(fullName).trim(), clubName: String(clubName).trim(),
    });
  } catch (error) {
    if (/permission-denied|already-exists/.test(error?.code || '')) {
      throw new Error(`El usuario @${cleanUsername} ya existe o no se pudo reservar. Elige otro nombre.`);
    }
    throw error;
  }
  setBoundSaasUserId(user.uid);
  return { user: sessionShape(user).user, session: sessionShape(user), pendingActivation: true };
}

export async function sendPasswordResetEmail(_client, emailOrUser) {
  const clean = String(emailOrUser || '').trim();
  if (!clean) throw new Error('Introduce tu correo primero.');
  const email = classifyIdentifier(clean) === 'email'
    ? clean.toLocaleLowerCase('es')
    : rememberedEmailForUsername(clean);
  if (!email) throw new Error('Introduce tu correo para recuperar la contraseña.');
  await resetPassword(email);
  return { success: true };
}

export async function updatePassword(_client, password) {
  if (String(password).length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
  await changePassword(String(password));
  return { success: true };
}

export async function legacyOwnerClaimAvailable() { return false; }
export async function claimLegacyOwner() {
  throw workerRequiredError('vincular datos antiguos');
}
export async function signOutCampoBase() {
  clearPinAccess();
  await signOut();
}

// --- IndexedDB helpers (unchanged behaviour; same names/stores as before) ---
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('La operación local se canceló.'));
  });
}
export function openRawDatabase(name) {
  return new Promise((resolve, reject) => {
    let rejected = false;
    const fail = error => { rejected = true; reject(error); };
    const request = indexedDB.open(name, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      for (const store of [...DATABASE_STORES, 'localRecovery']) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      if (rejected) { database.close(); return; }
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error('Cierra otras pestañas de la aplicación y vuelve a intentarlo.'));
  });
}
export async function bootstrapUserDatabase(userId, profile = {}) {
  if (typeof indexedDB === 'undefined') return;
  const db = await openRawDatabase(userDatabaseName(userId));
  try {
    const transaction = db.transaction(['settings'], 'readwrite');
    const store = transaction.objectStore('settings');
    const [main, seeded] = await Promise.all([
      requestResult(store.get('main')),
      requestResult(store.get('squad-26-27-seeded')),
    ]);
    if (!main) {
      store.put({
        id: 'main',
        teamName: String(profile?.club_name || profile?.clubName || '').trim() || 'Mi equipo',
        format: 'F7',
        createdAt: Date.now(),
      });
    }
    if (!seeded) store.put({ id: 'squad-26-27-seeded', recordType: 'migration', version: 1, createdAt: Date.now() });
    await transactionDone(transaction);
  } finally { db.close(); }
}
async function readDatabaseSnapshot(name) {
  const db = await openRawDatabase(name);
  try {
    const snapshot = {};
    for (const storeName of DATABASE_STORES) {
      const transaction = db.transaction(storeName, 'readonly');
      snapshot[storeName] = await requestResult(transaction.objectStore(storeName).getAll());
      await transactionDone(transaction);
    }
    return snapshot;
  } finally { db.close(); }
}
export async function migrateLegacyDatabaseToUser(userId) {
  if (typeof indexedDB === 'undefined') return;
  const snapshot = await readDatabaseSnapshot(LEGACY_DATABASE_NAME);
  const target = await openRawDatabase(userDatabaseName(userId));
  try {
    for (const storeName of DATABASE_STORES) {
      const records = snapshot[storeName] || [];
      if (!records.length) continue;
      const transaction = target.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      for (const record of records) store.put(record);
      await transactionDone(transaction);
    }
  } finally { target.close(); }
}
