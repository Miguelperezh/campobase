import { createFirebaseFixture } from './helpers/firebase-sync-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [app, authUi, db, cloud, nav] = await Promise.all([
  readFile(new URL('../js/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/saas-auth-ui-v2.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/db.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/supabase-client.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/redesign-nav.js', import.meta.url), 'utf8'),
]);

test('isUserInteracting no bloquea el repintado de datos cuando auth-dialog está abierto', () => {
  assert.match(app, /dialog\[open\]:not\(#auth-dialog\)/, 'isUserInteracting debe excluir #auth-dialog');
  assert.match(app, /!active\.closest\('#auth-dialog'\)/, 'isUserInteracting debe ignorar foco en inputs del auth-dialog');
});

test('showView plantilla ejecuta renderPlayers explícitamente', () => {
  const showViewFn = app.slice(app.indexOf('function showView('), app.indexOf('function applyGlobalSearch('));
  assert.match(showViewFn, /if \(viewId === 'plantilla'\)\s*\{\s*renderPlayers\(\);/);
  assert.match(showViewFn, /refreshPlantillaStaff\(\)/);
});

test('triggerStandardView en redesign-nav incluye caso para plantilla que repinta', () => {
  const navTrigger = nav.slice(nav.indexOf('export function triggerStandardView('), nav.indexOf('export function renderSubNav('));
  assert.match(navTrigger, /viewId === 'plantilla'/);
  assert.match(navTrigger, /renderAll\(\)/);
});

test('unlockBoundSession carga y repinta antes de cerrar el acceso', () => {
  const unlockFn = authUi.slice(authUi.indexOf('async function unlockBoundSession('), authUi.indexOf('async function handlePersistentSession('));
  const closeIdx = unlockFn.indexOf('dialog.close()');
  const renderAllIdx = unlockFn.indexOf('app.renderAll()');
  assert.ok(closeIdx > 0, 'Debe llamar a dialog.close()');
  assert.ok(renderAllIdx > 0, 'Debe llamar a app.renderAll()');
  assert.ok(renderAllIdx < closeIdx, 'renderAll() debe ejecutarse antes de revelar la app');
});

test('auth-dialog tiene listener de evento close para repintar al desbloquear', () => {
  assert.match(app, /\$\('#auth-dialog'\)\.addEventListener\('close'/);
  assert.match(app, /renderAll\(\)/);
});

test('replaceLocalStore nunca borra jugadores locales si la respuesta del servidor llega vacía', () => {
  const replaceFn = db.slice(db.indexOf('async function replaceLocalStore('), db.indexOf('async function queueInitialRecords('));
  assert.match(replaceFn, /store === 'players'/);
  assert.match(replaceFn, /localRecords\.length > 0/);
  assert.match(replaceFn, /omite vaciado local de jugadores/);
});

test('un contexto inválido bloquea lecturas y escrituras sin adivinar quién es el titular', async () => {
  const env = createFirebaseFixture();
  const options = { expectedContext: env.ownerContext };
  env.documents.delete('users/pin-titular');
  await assert.rejects(env.adapter.getSnapshot('players', options), { code: 'CAMPOBASE_CONTEXT_UNAVAILABLE' });
  await assert.rejects(env.adapter.upsert({ store: 'players', recordId: 'p', operation: 'upsert', queuedAt: 10, payload: { id: 'p' } }, options), { code: 'CAMPOBASE_CONTEXT_UNAVAILABLE' });
  assert.equal(env.assertions.transactions, 0);
});
