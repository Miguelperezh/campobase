// Drop-in replacement for supabase-client.js after the Firebase cutover.
// Keeps the export names existing modules import, but every call goes to
// Firebase Auth/Firestore or fails safely with CAMPOBASE_WORKER_REQUIRED.
// No Supabase URL/key remains in the shipped app.

import {
  fetchDelegateAccount,
  fetchTeamContext,
  getCloudStore,
  saveDelegatePermissions,
  signOut,
  waitForUser,
  workerRequiredError,
} from './firebase-runtime.js';
import { getCurrentProfile, getCurrentSession } from './auth-manager.js';

export const CAMPOBASE_REALTIME_TABLES = Object.freeze([
  'jugadores', 'convocatorias', 'partidos', 'asistencias', 'configuracion',
]);
export const VIDEO_BUCKET = 'ejercicio-videos';
// Compatibility exports for legacy modules (e.g. ejercicio-videos.js imports
// SUPABASE_URL). Empty on purpose: no Supabase endpoint is used after cutover;
// hosted catalog videos resolve to GitHub Releases and uploads stay disabled
// until the Worker exists.
export const SUPABASE_URL = '';
export const SUPABASE_PUBLISHABLE_KEY = '';

function disabled(feature) {
  return { data: null, error: workerRequiredError(feature) };
}

async function rpc(name, args = {}) {
  switch (name) {
    case 'mi_equipo_contexto': {
      const context = await fetchTeamContext();
      return { data: context ? {
        team_id: context.teamId,
        owner_user_id: context.ownerUserId,
        data_owner_user_id: context.ownerUserId,
        role: context.role,
        membership_role: context.role === 'owner' ? 'coach' : context.role,
        delegate: context.delegate,
        permissions: context.permissions,
        view_permissions: context.permissions,
        access_state: context.accessState,
      } : null, error: null };
    }
    case 'get_delegate_account': {
      const delegate = await fetchDelegateAccount();
      return { data: delegate ? {
        ...delegate,
        user_id: delegate.userId,
        view_permissions: delegate.permissions,
      } : null, error: null };
    }
    case 'set_delegate_permissions_v2':
    case 'set_delegate_permissions': {
      const permissions = args.p_permissions || args.permissions || [];
      const saved = await saveDelegatePermissions(permissions);
      return { data: { success: true, view_permissions: saved.permissions }, error: null };
    }
    case 'get_my_subscription': {
      const context = await fetchTeamContext();
      const estado = {
        active: 'active', gift_free: 'gift_free', trial: 'trial',
        pending: 'pending_payment', pending_payment: 'pending_payment',
      }[context?.accessState] || 'pending_payment';
      return { data: context ? {
        estado,
        status: context.accessState,
        expira_en: context.accessUntilMs ? new Date(context.accessUntilMs).toISOString() : null,
        access_until_ms: context.accessUntilMs,
        source: 'firebase',
      } : null, error: null };
    }
    case 'username_available':
      // Availability cannot be checked without enumerating usernames.
      return disabled('comprobar el usuario');
    case 'resolve_login_email':
      return disabled('entrar con usuario en un dispositivo nuevo');
    default:
      return disabled(name);
  }
}

const client = {
  auth: {
    async getSession() { return { data: { session: await getCurrentSession() }, error: null }; },
    async getUser() {
      const user = await waitForUser();
      return { data: { user: user ? { id: user.uid, email: user.email || '' } : null }, error: null };
    },
    async signOut() { await signOut(); return { error: null }; },
    onAuthStateChange(callback) {
      let unsubscribe = () => {};
      import('./firebase-runtime.js').then(({ onAuthState }) => {
        onAuthState(user => callback(user ? 'SIGNED_IN' : 'SIGNED_OUT',
          user ? { user: { id: user.uid, email: user.email || '' } } : null))
          .then(fn => { unsubscribe = fn; });
      });
      return { data: { subscription: { unsubscribe: () => unsubscribe() } } };
    },
  },
  rpc,
  from(table) {
    // Only perfiles reads are emulated; everything else must use db.js +
    // the Firestore adapter, never ad-hoc table queries.
    const builder = {
      select() { return builder; },
      eq() { return builder; },
      async maybeSingle() {
        if (table !== 'perfiles') return disabled(`leer ${table}`);
        return { data: await getCurrentProfile(), error: null };
      },
      async single() { return builder.maybeSingle(); },
    };
    return builder;
  },
  functions: {
    async invoke(name) { return disabled(name); },
  },
  storage: {
    from() {
      return {
        async upload() { return disabled('subir vídeos'); },
        async remove() { return disabled('borrar vídeos'); },
        getPublicUrl() { return { data: { publicUrl: '' } }; },
      };
    },
  },
  channel() { throw workerRequiredError('realtime de Supabase'); },
  async removeChannel() { return null; },
};

export function getCampoBaseSupabaseClient() { return client; }
export const getSupabaseAuthClient = getCampoBaseSupabaseClient;
export function getFirebaseClient() { return client; }

export async function getRemoteMainSettings() {
  const store = await getCloudStore();
  const snapshot = await store.getSnapshot('settings');
  return snapshot.records.find(record => record.id === 'main') || null;
}

// Synchronous surface db.js expects; each method delegates to the async
// Firebase store once loaded. Offline queueing stays in db.js.
let uiInitialized = false;
function initializeCloudUi() {
  if (uiInitialized || typeof document === 'undefined') return;
  uiInitialized = true;
  void import('./cloud-ui-bootstrap.js?v=20261022-pilot-safety-1')
    .catch(error => console.warn('No se pudieron cargar las ayudas de pantalla:', error));
  void import('./saas-session-guard.js?v=20261208-firebase-3')
    .then(({ guardSaasSession }) => guardSaasSession(client))
    .then(() => import('./saas-auth-ui-v2.js?v=20261208-firebase-3'))
    .then(({ initSaasAuth }) => initSaasAuth(client))
    .then(() => import('./legacy-data-link-guard.js?v=1'))
    .then(({ initLegacyDataLinkGuard }) => initLegacyDataLinkGuard())
    .catch(error => {
      console.warn('No se pudo cargar el acceso de usuario:', error);
      // Sin sesión Firebase nunca se ofrece el PIN remoto: se deja el diálogo
      // bloqueado y el formulario PIN oculto hasta recargar el acceso por cuenta.
      document.body?.classList.add('auth-locked');
      const dialog = document.getElementById('auth-dialog');
      document.getElementById('auth-form')?.classList.add('hidden');
      document.getElementById('saas-auth-shell')?.classList.remove('hidden');
      if (dialog && !dialog.open) dialog.showModal();
    });
  void import('./promo-codes-admin.js?v=4')
    .then(() => import('./promo-codes-ui-v2.js?v=2'))
    .catch(error => console.warn('No se pudo cargar el módulo de promociones:', error));
  void import('./billing-manager.js?v=1')
    .then(({ initBillingManager }) => initBillingManager(client))
    .catch(error => console.warn('No se pudo cargar el estado de la cuenta:', error));
  void import('./team-access.js?v=20261009-delegate-pin-7')
    .then(({ initTeamAccess }) => initTeamAccess(client))
    .catch(error => console.warn('No se pudo cargar el acceso del equipo:', error));
}

export function createCampoBaseCloudStore({ initializeUi = true } = {}) {
  if (initializeUi) initializeCloudUi();
  const delegate = method => async (...args) => {
    const store = await getCloudStore();
    return store[method](...args);
  };
  return {
    prepare: delegate('prepare'),
    shouldApplyMutation: delegate('shouldApplyMutation'),
    getSnapshot: delegate('getSnapshot'),
    upsert: delegate('upsert'),
    remove: delegate('remove'),
    subscribeToChanges: delegate('subscribeToChanges'),
    stopRealtimeChanges: delegate('stopRealtimeChanges'),
    uploadVideo: delegate('uploadVideo'),
    removeVideo: delegate('removeVideo'),
  };
}
