import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const projectFile = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('la cola local nunca se lee antes de preparar y vincular la sesión cloud', async () => {
  const db = await projectFile('js/db.js');
  const flush = db.slice(db.indexOf('async function flushQueuedMutations'), db.indexOf('async function replaceLocalStore'));
  const prepareIndex = flush.indexOf("await adapter.prepare");
  const queueIndex = flush.indexOf("const queueDatabase = await contextDatabase(context)");
  assert.ok(prepareIndex >= 0, 'flushSyncQueue debe preparar la sesión cloud');
  assert.ok(queueIndex > prepareIndex, 'la sesión debe prepararse antes de abrir la cola local');
});

test('la base IndexedDB real se resuelve de nuevo después de recuperar el usuario SaaS', async () => {
  const db = await projectFile('js/db.js');
  const open = db.slice(db.indexOf('export function openDatabase'), db.indexOf('function requestResult'));
  assert.match(open, /if \(!demoSession\) activeDatabaseName = boundDatabaseName\(\)/);
});

test('el store cloud valida usuario, cuenta local y revisión antes de sincronizar', async () => {
  const cloud = await projectFile('js/firebase-cloud-store.js');
  assert.match(cloud, /async function prepare[\s\S]*requireAccess\(expectedContext, options\?\.force\)/);
  assert.match(cloud, /function assertActor[\s\S]*assertCurrent\?\.\(\)[\s\S]*assertExpectedContext\(access, expectedContext\)/);
  assert.match(cloud, /expectedContext\.database !== `campobase_\$\{access\.userId\}`/);
});

test('CampoBase conserva la pestaña activa durante una recarga de la misma pestaña', async () => {
  const app = await projectFile('js/app.js');
  assert.match(app, /const ACTIVE_VIEW_KEY = 'campobase\.activeView'/);
  assert.match(app, /sessionStorage\.setItem\(ACTIVE_VIEW_KEY, viewId\)/);
  assert.match(app, /params\.get\('view'\) \|\| storedActiveView\(\)/);
});

test('el acceso local de la misma pestaña puede restaurarse sin volver a pedir PIN', async () => {
  const app = await projectFile('js/app.js');
  const restore = app.slice(app.indexOf('async function restoreSessionRole'), app.indexOf('function showAuth'));
  assert.match(restore, /if \(!userId \|\| isPinAccessLocked\(\) \|\| sessionStorage\.getItem/);
  assert.match(restore, /hasAuthorizedOwnerCopy\(userId\)[\s\S]*applyRole\('owner'\);\s*return true/);
  const localRestore = restore.slice(restore.indexOf('const userId'));
  assert.doesNotMatch(localRestore, /removeItem\(SESSION_ROLE_KEY\)/);
});

test('la sesión SaaS activa de la pestaña no se consume después de una sola recarga', async () => {
  const auth = await projectFile('js/saas-auth-ui-v2.js');
  assert.match(auth, /markBrowserSessionActive\(session\.user\.id\)/);
  assert.doesNotMatch(auth, /browserSessionIsActive\(session\.user\.id\)[\s\S]{0,120}clearBrowserSessionActive\(\)/);
});

test('el service worker no fuerza una segunda navegación de todas las pestañas', async () => {
  const sw = await projectFile('sw.js');
  assert.doesNotMatch(sw, /client\.navigate\(client\.url\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
});

test('la URL de validación no registra ni sustituye el service worker de producción', async () => {
  const app = await projectFile('js/app.js');
  assert.match(app, /isValidationPreview = location\.pathname\.endsWith\('\/validacion-estabilidad\.html'\)/);
  assert.match(app, /'serviceWorker' in navigator && !isValidationPreview/);
});

test('showView recorre colecciones con $$ y no vuelve a provocar forEach sobre un único elemento', async () => {
  const app = await projectFile('js/app.js');
  const showView = app.slice(app.indexOf('function showView'), app.indexOf('// Buscador global'));
  assert.match(showView, /\$\$\('\.view'\)\.forEach/);
  assert.match(showView, /\$\$\('\.bottom-nav button'\)\.forEach/);
  assert.doesNotMatch(showView, /(^|[^$])\$\('\.view'\)\.forEach/m);
  assert.doesNotMatch(showView, /(^|[^$])\$\('\.bottom-nav button'\)\.forEach/m);
});

test('Firebase aplica la mutación dentro de una transacción y la cola confirma solo su estado original', async () => {
  const [db, cloud] = await Promise.all([projectFile('js/db.js'), projectFile('js/firebase-cloud-store.js')]);
  assert.match(db, /!adapter\.atomicMutations && typeof adapter\.shouldApplyMutation/);
  assert.match(db, /await adapter\.upsert\(mutation,cloudOptions\(context\)\);\s*assertActor\(\);\s*await removeQueuedMutation\(mutation\.id, mutation, queueDatabase,context\)/);
  assert.match(cloud, /runTransaction\(db[\s\S]*remoteFullRecord\(access, mutation\.store, mutation\.recordId, remote, tx\)/);
  assert.match(cloud, /remoteFull && canonicalJson\(payload\) === canonicalJson\(remoteFull\)/);
});

test('una sincronización derivada no pisa la ficha del jugador en Firebase', async () => {
  const [cloud, model] = await Promise.all([projectFile('js/firebase-cloud-store.js'), projectFile('js/firebase-model.js')]);
  for (const field of ['fatherName', 'fatherPhone', 'motherName', 'motherPhone', 'name', 'number', 'positions', 'foot', 'notes', 'photo']) {
    assert.ok(model.includes(`'${field}'`), `Debe proteger el campo personal ${field}`);
  }
  assert.match(cloud, /Number\(remoteFull\.profileUpdatedAt \|\| 0\) > Number\(effective\.profileUpdatedAt/);
  assert.match(cloud, /if \(Object\.hasOwn\(remoteFull, field\)\) merged\[field\] = clone\(remoteFull\[field\]\)/);
});

test('un fallo de guardado cloud online no se oculta como si hubiera guardado correctamente', async () => {
  const db = await projectFile('js/db.js');
  const writeArea = db.slice(db.indexOf('export async function put(store'), db.indexOf('async function flushQueuedMutations'));
  assert.doesNotMatch(writeArea, /flushSyncQueue\(\)\.catch\(\(\) => false\)/);
  assert.match(writeArea, /if \(canUseCloud\(\)\) await flushSyncQueue\(cloudOptions\(context\)\)/);
});

test('Actualizar app conserva sesión, vista y evita una segunda recarga del service worker', async () => {
  const app = await projectFile('js/app.js');
  const helper = app.slice(app.indexOf('async function reloadAppPreservingSession'), app.indexOf("$('#auth-reload-btn')"));
  assert.match(helper, /sessionStorage\.setItem\(ACTIVE_VIEW_KEY, activeView\)/);
  assert.match(helper, /window\._swReloading = true/);
  assert.match(helper, /registration\.update\(\)\.catch/);
  assert.match(helper, /window\.location\.reload\(\)/);
  assert.doesNotMatch(helper, /removeItem\(SESSION_ROLE_KEY\)/);
  assert.doesNotMatch(helper, /removeItem\(DEMO_SESSION_KEY\)/);

  const authHandler = app.slice(app.indexOf("$('#auth-reload-btn')"), app.indexOf('let authResetConfirming'));
  assert.match(authHandler, /await reloadAppPreservingSession\(\)/);
  assert.doesNotMatch(authHandler, /removeItem\(SESSION_ROLE_KEY\)/);

  const settingsHandler = app.slice(app.indexOf("$('#settings-reload')"), app.indexOf("$('#pin-settings-form')"));
  assert.match(settingsHandler, /await reloadAppPreservingSession\(\)/);
});

test('cada escritura intenta recuperar el vínculo SaaS antes de decidir qué IndexedDB usar', async () => {
  const db = await projectFile('js/db.js');
  assert.match(db, /async function prepareStorageBindingForWrite\(context\)/);
  assert.match(db, /await cloudStore\.prepare\(undefined,cloudOptions\(context\)\)/);
  const putArea = db.slice(db.indexOf('export async function put(store'), db.indexOf('export async function putPlayerProfile'));
  const profileArea = db.slice(db.indexOf('export async function putPlayerProfile'), db.indexOf('export async function putBatch'));
  const batchArea = db.slice(db.indexOf('export async function putBatch'), db.indexOf('export async function remove(store'));
  const removeArea = db.slice(db.indexOf('export async function remove(store'), db.indexOf('async function flushQueuedMutations'));
  for (const area of [putArea, profileArea, batchArea, removeArea]) {
    assert.match(area, /await prepareStorageBindingForWrite\(context\)/);
  }
});

test('la app puede diagnosticar y recuperar una cola legacy pendiente sin borrarla antes de sincronizar', async () => {
  const db = await projectFile('js/db.js');
  assert.match(db, /export async function getSyncDiagnostics\(\)/);
  assert.match(db, /export async function recoverLegacyPendingMutations\(/);
  const recover = db.slice(db.indexOf('export async function recoverLegacyPendingMutations'), db.indexOf('export async function exportDatabase'));
  const flushAt = recover.indexOf('await flushSyncQueue(cloudOptions(context))');
  const cleanupAt = recover.indexOf("legacyDb.transaction(SYNC_QUEUE,'readwrite')");
  assert.ok(flushAt >= 0 && cleanupAt > flushAt, 'La cola legacy solo debe limpiarse después de sincronizar');
});

test('Ajustes muestra estado de sincronización y acciones manuales de recuperación', async () => {
  const [html, app] = await Promise.all([
    projectFile('index.html'),
    projectFile('js/app.js'),
  ]);
  assert.match(html, /id="sync-status-panel"/);
  assert.match(html, /id="sync-now"/);
  assert.match(html, /id="recover-local-pending"/);
  assert.match(app, /async function refreshSyncStatusPanel\(\)/);
  assert.match(app, /await recoverLegacyPendingMutations\(\)/);
  assert.match(app, /await synchronizeCloud\(\)/);
});

test('el PIN del móvil puede desbloquear su copia aunque Firebase no responda', async () => {
  const app = await projectFile('js/app.js');
  const local = app.slice(app.indexOf('async function getConfiguredPinRole'), app.indexOf('function loginWithPin'));
  assert.match(local, /hasAuthorizedOwnerCopy\(ownerId\)/);
  assert.match(local, /const main = await getOne\('settings', 'main'\)/);
  assert.match(local, /await verifyLocalPin\(ownerId, pin\)/);
  assert.match(local, /const current = await getOne\('settings', 'main'\)/);
  assert.doesNotMatch(local, /await put\('settings'/);
});

test('mostrar el diálogo de acceso no consume sessionRole y el login PIN restaura datos cloud inmediatamente', async () => {
  const app = await projectFile('js/app.js');
  const showAuth = app.slice(app.indexOf('function showAuth'), app.indexOf('function ensureAuthPromptVisible'));
  assert.doesNotMatch(showAuth, /removeItem\(SESSION_ROLE_KEY\)/);

  const submit = app.slice(app.indexOf('async function submitAuth'), app.indexOf('async function changePins'));
  assert.match(submit, /await loginWithPin/);
  const login = app.slice(app.indexOf('async function completePinLogin'), app.indexOf('function loginWithPin'));
  assert.match(login, /await synchronizeCloud\(\{ authenticated: true \}\)[\s\S]*if \(!result\?\.online\) throw[\s\S]*await refresh\(true\);\s*assertCurrent\(\);[\s\S]*applyRole\(role\)/);
  assert.match(app, /window\.__campobase = \{ refresh, synchronizeCloud,/);
});

test('restaurar una sesión SaaS válida descarga Supabase antes de cerrar el diálogo', async () => {
  const auth = await projectFile('js/saas-auth-ui-v2.js');
  const unlock = auth.slice(auth.indexOf('async function unlockBoundSession'), auth.indexOf('async function handlePersistentSession'));
  assert.match(unlock, /if \(typeof app\.synchronizeCloud === 'function'\) await app\.synchronizeCloud\(\)/);
  assert.match(unlock, /if \(typeof app\.refresh === 'function'\) await app\.refresh\(true\)/);
});

