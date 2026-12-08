import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { hashPin, verifyPin } from '../../js/domain.js';
import { hasUsableTeamSnapshot } from '../../js/training-session-status.js';
import { firebaseTeamPrincipal } from '../../js/firebase-model.js';

const app = readFileSync(new URL('../../js/app.js', import.meta.url), 'utf8');
const runtime = readFileSync(new URL('../../js/firebase-runtime.js', import.meta.url), 'utf8');
const auth = readFileSync(new URL('../../js/auth-manager.js', import.meta.url), 'utf8');

export function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

export const tick = () => new Promise(resolve => setImmediate(resolve));

export function sessionFor(role, ownerId = 'titular') {
  return { user: { id: role === 'delegate' ? 'delegado' : ownerId, app_metadata: {
    campobase_role: role === 'delegate' ? 'delegate_pin' : 'owner', campobase_owner_id: ownerId,
  } } };
}

export async function makeAppPinFixture({ knownOwner = false, bound = knownOwner ? 'titular' : '', online = true } = {}) {
  const marker = new Map(), events = [];
  const access = { bound, revision: 1, locked: false, currentView: true, database: bound ? `campobase_${bound}` : 'campobase' };
  const state = { role: null, cloudConnected: false, dataLoaded: true,
    players: knownOwner ? [{ id: 'ficticio' }] : [],
    settings: knownOwner ? { pinSalt: 'prueba', ownerPinHash: await hashPin('3472', 'prueba') } : {} };
  const dialog = { open: true, close() { this.open = false; events.push('cerrar'); } };
  const button = { disabled: false };
  const status = { textContent: '' };
  const navigator = { onLine: online };
  const listeners = new Map();
  const context = {
    state, navigator, hasUsableTeamSnapshot, verifyPin,
    hasLocalPin: () => false, verifyLocalPin: async () => false, setLocalPin: async () => {},
    getOne: async () => ({ ...state.settings }),
    viewContext: () => ({ id: access.bound, revision: access.revision, role: state.role }),
    sameViewContext: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    configureRealDatabase() { events.push('vincular'); access.database = `campobase_${access.bound}`; },
    getBoundSaasUserId: () => access.bound, setBoundSaasUserId: id => { access.bound = id; },
    currentDatabaseName: () => access.database, viewAccountIsCurrent: () => access.currentView,
    beginPinAccess() { access.locked = true; return ++access.revision; },
    finishPinAccess(revision) { if (access.revision !== revision) return false; access.locked = false; return true; },
    getPinAccessRevision: () => access.revision, isPinAccessLocked: () => access.locked,
    getSupabaseAuthClient: () => ({}), getCurrentSession: async () => null,
    signInWithCampoBasePin: async () => sessionFor('owner'),
    startDemoSession: async session => { events.push(session.id); state.role = 'demo'; },
    createDemoSession: () => ({ id: 'demo-local' }), crypto: webcrypto,
    SESSION_ROLE_KEY: 'campobase.sessionRole', isDemoSessionActive: () => false,
    sessionStorage: { getItem: key => marker.get(key), setItem: (key, value) => marker.set(key, value), removeItem: key => marker.delete(key) },
    synchronizeCloud: async () => { events.push('descarga'); return { online: true }; },
    refresh: async () => events.push('cargar'), renderAll: () => events.push('render'),
    applyRole(role) { state.role = role; events.push(role); },
    ensureRealtimeSubscription: async () => {}, realtimeCloudStore: { async stopRealtimeChanges() {} },
    loadTeamAccess: () => events.push('permisos'),
    window: { addEventListener: (event, fn) => listeners.set(event, fn), removeEventListener: event => listeners.delete(event) },
    console: { warn() { events.push('error en segundo plano'); } },
    $: selector => selector === '#auth-error' ? status : selector === '#auth-submit-btn' ? button : dialog,
  };
  vm.createContext(context);
  vm.runInContext(app.slice(app.indexOf('function hasAuthorizedOwnerCopy'), app.indexOf('async function changePins')), context);
  return { access, state, marker, listeners, events, context, dialog, button, status, navigator };
}

export function makeFirebasePinFixture() {
  const pinIdentities = {
    ownerEmail: 'owner@invalid.test', delegateEmail: 'delegate@invalid.test', demoEmail: 'demo@invalid.test',
    pinSalt: 'prueba', demoPinSalt: 'demo-ficticia',
  };
  const users = {
    [pinIdentities.ownerEmail]: { uid: 'pin-owner', email: pinIdentities.ownerEmail },
    [pinIdentities.delegateEmail]: { uid: 'pin-delegate', email: pinIdentities.delegateEmail },
    [pinIdentities.demoEmail]: { uid: 'pin-demo', email: pinIdentities.demoEmail },
  };
  const paths = new Map([
    ['users/pin-owner', { teamId: 'team', pinOwnerUid: 'owner' }],
    ['users/pin-delegate', { teamId: 'team', pinOwnerUid: 'owner' }],
    ['teams/team', { ownerUid: 'owner', accessState: 'gift_free', memberRoles: { 'pin-owner': 'owner', 'pin-delegate': 'delegate' } }],
  ]);
  const storage = () => {
    const values = new Map();
    return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  };
  const actor = { currentUser: null };
  const effects = [];
  const hooks = { beforeRead: async () => {}, beforeSignIn: async () => {} };
  const c = { crypto: webcrypto, TextEncoder, firebaseTeamPrincipal,
    assertPinFormat: pin => { if (!/^\d{4,8}$/.test(pin)) throw Error('PIN no válido'); return pin; },
    FIREBASE_CONFIG: {}, PIN_IDENTITIES: pinIdentities,
    localStorage: storage(), sessionStorage: storage(),
    loadFirebase: async () => ({
      auth: actor, db: {},
      firestoreModule: {
        doc: (_, ...path) => path.join('/'),
        getDocFromServer: async path => {
          await hooks.beforeRead(path);
          return { exists: () => paths.has(path), data: () => structuredClone(paths.get(path)) };
        },
      },
    }),
    waitForFirebaseUser: async () => actor.currentUser,
    signInWithEmail: async (_config, email, password) => {
      await hooks.beforeSignIn(email);
      const role = email.split('@')[0];
      const pin = { owner: '3472', delegate: '4920', demo: '7801' }[role];
      const salt = role === 'demo' ? pinIdentities.demoPinSalt : pinIdentities.pinSalt;
      if (password !== await hashPin(pin, salt)) throw Object.assign(new Error('credencial'), { code: 'auth/invalid-credential' });
      actor.currentUser = users[email];
      effects.push(role);
      return { user: actor.currentUser };
    },
    signOutFirebase: async () => { actor.currentUser = null; effects.push('cerrar'); },
  };
  vm.createContext(c);
  vm.runInContext(runtime.slice(runtime.indexOf('let cloudStorePromise')).replace(/^export /gm, ''), c);
  vm.runInContext(auth.slice(auth.indexOf('export const SAAS_USER_STORAGE_KEY'), auth.indexOf('// --- IndexedDB')).replace(/^export /gm, ''), c);
  return { c, actor, paths, effects, hooks, users, pinIdentities };
}
