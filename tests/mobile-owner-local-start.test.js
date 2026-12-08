import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, makeAppPinFixture, sessionFor, tick } from './helpers/firebase-pin-fixture.js';

test('el titular abre su copia verificada mientras Firebase todavía está pendiente', async () => {
  const h = await makeAppPinFixture({ knownOwner: true }), cloud = deferred();
  h.context.getCurrentSession = () => { h.events.push('verificar SDK'); return cloud.promise; };
  await h.context.completePinLogin('owner', '3472');
  assert.deepEqual(h.events, ['owner', 'cerrar', 'render', 'verificar SDK']);
  assert.equal(h.dialog.open, false);
  assert.equal(h.access.bound, 'titular');
  cloud.resolve(sessionFor('owner'));
  await tick();
  assert.deepEqual(h.events.slice(4), ['descarga', 'permisos']);
});

test('un PIN incorrecto sin cobertura no abre la copia', async () => {
  const h = await makeAppPinFixture({ knownOwner: true, online: false });
  await assert.rejects(h.context.loginWithPin('2222'), /Conéctate para verificar/);
  assert.deepEqual(h.events, []);
  assert.equal(h.dialog.open, true);
});

test('un PIN incorrecto con cobertura puede probar la cuenta de otro rol, pero no abre la copia local', async () => {
  const h = await makeAppPinFixture({ knownOwner: true });
  h.context.signInWithCampoBasePin = async () => { throw new Error('PIN incorrecto'); };
  await assert.rejects(h.context.loginWithPin('2222'), /PIN incorrecto/);
  assert.deepEqual(h.events, []);
  assert.equal(h.state.role, null);
});

test('el PIN local retenido no puede abrir una cuenta, revisión o base diferente', async () => {
  for (const change of [h => { h.access.bound = 'otra-cuenta'; }, h => { h.access.revision++; }]) {
    const h = await makeAppPinFixture({ knownOwner: true }), hashing = deferred();
    h.context.verifyPin = () => hashing.promise;
    const pending = h.context.loginWithPin('3472');
    await tick();
    change(h);
    hashing.resolve(true);
    await assert.rejects(pending, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
    assert.equal(h.dialog.open, true);
    assert.deepEqual(h.events, []);
  }
});

test('un hash modificado durante la comprobación obliga a verificar con Firebase', async () => {
  const h = await makeAppPinFixture({ knownOwner: true }), hashing = deferred(), network = deferred();
  h.context.verifyPin = () => hashing.promise;
  h.context.signInWithCampoBasePin = () => network.promise;
  const pending = h.context.loginWithPin('3472');
  await tick();
  h.state.settings.ownerPinHash = 'nuevo-hash-ficticio';
  hashing.resolve(true);
  await tick();
  assert.equal(h.dialog.open, true);
  assert.deepEqual(h.events, []);
  network.resolve(sessionFor('owner'));
  await pending;
  assert.equal(h.state.role, 'owner');
});

test('la base no vinculada, la vista ajena y el snapshot sin cargar no conceden acceso local', async () => {
  for (const change of [
    h => { h.access.database = 'campobase'; },
    h => { h.access.currentView = false; },
    h => { h.state.dataLoaded = false; },
  ]) {
    const h = await makeAppPinFixture({ knownOwner: true, online: false });
    change(h);
    await assert.rejects(h.context.loginWithPin('3472'), /Conéctate para verificar/);
    assert.deepEqual(h.events, []);
    assert.equal(h.dialog.open, true);
  }
});

test('el SDK no vuelve a vincular la copia del titular si tiene una sesión de otra cuenta o rol', async () => {
  for (const session of [sessionFor('delegate'), sessionFor('owner', 'otro-titular')]) {
    const h = await makeAppPinFixture({ knownOwner: true });
    h.context.getCurrentSession = async () => session;
    await h.context.loginWithPin('3472');
    await tick();
    assert.equal(h.state.role, 'owner');
    assert.equal(h.access.bound, 'titular');
    assert.deepEqual(h.events, ['owner', 'cerrar', 'render', 'error en segundo plano']);
  }
});

test('sin cobertura el titular conserva los registros y vuelve a sincronizar cuando se conecta', async () => {
  const h = await makeAppPinFixture({ knownOwner: true, online: false });
  const original = JSON.stringify(h.state.players);
  await h.context.loginWithPin('3472');
  assert.equal(h.state.role, 'owner');
  assert.equal(JSON.stringify(h.state.players), original);
  assert.deepEqual(h.events, ['owner', 'cerrar', 'render']);
  h.navigator.onLine = true;
  h.listeners.get('online')();
  await tick();
  assert.deepEqual(h.events.slice(3), ['descarga', 'permisos']);
});

test('un fallo remoto deja la copia comprobada en pantalla sin anunciar una sincronización', async () => {
  const h = await makeAppPinFixture({ knownOwner: true });
  h.context.getCurrentSession = async () => { throw Error('sin cobertura móvil'); };
  h.context.signInWithCampoBasePin = async () => { throw Error('Firebase no responde'); };
  await h.context.loginWithPin('3472');
  await tick();
  assert.equal(h.state.role, 'owner');
  assert.equal(h.dialog.open, false);
  assert.deepEqual(h.events, ['owner', 'cerrar', 'render', 'error en segundo plano']);
});

test('la recarga conserva la vista local solo con la marca de pestaña del titular correspondiente', async () => {
  const h = await makeAppPinFixture({ knownOwner: true, online: false });
  h.marker.set('campobase.sessionRole', 'owner');
  h.marker.set('campobase.saasActiveBrowserSession', 'otra-cuenta');
  assert.equal(await h.context.restoreSessionRole(), false);
  h.marker.set('campobase.saasActiveBrowserSession', 'titular');
  assert.equal(await h.context.restoreSessionRole(), true);
  assert.equal(h.state.role, 'owner');
  assert.equal(h.marker.get('campobase.sessionRole'), 'owner');
});

test('cerrar el acceso de delegado mientras Firebase responde cancela la restauración tardía', async () => {
  const h = await makeAppPinFixture({ bound: 'delegado' }), cloud = deferred();
  h.marker.set('campobase.sessionRole', 'delegate');
  h.marker.set('campobase.saasActiveBrowserSession', 'delegado');
  h.context.getCurrentSession = async () => sessionFor('delegate');
  h.context.synchronizeCloud = () => cloud.promise;
  assert.equal(await h.context.restoreSessionRole(), false);
  await tick();
  h.access.revision++;
  h.access.locked = true;
  cloud.resolve({ online: true });
  await tick();
  assert.equal(h.state.role, null);
  assert.deepEqual(h.events, []);
});
