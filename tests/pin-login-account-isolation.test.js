import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, makeAppPinFixture, makeFirebasePinFixture, sessionFor, tick } from './helpers/firebase-pin-fixture.js';

test('un resultado remoto antiguo no se vincula tras seleccionar otra cuenta o revisión', async () => {
  for (const change of [h => { h.access.bound = 'otra'; }, h => { h.access.revision++; }]) {
    const h = await makeAppPinFixture(), wait = deferred();
    h.context.signInWithCampoBasePin = () => wait.promise;
    const pending = h.context.completePinLogin('auto', '3472');
    await tick();
    change(h);
    wait.resolve(sessionFor('owner'));
    await assert.rejects(pending, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
    assert.equal(h.dialog.open, true);
    assert.deepEqual(h.events, []);
  }
});

test('la recuperación en segundo plano de la copia local se invalida si cambia de cuenta', async () => {
  const h = await makeAppPinFixture({ knownOwner: true }), wait = deferred();
  h.context.getCurrentSession = () => wait.promise;
  await h.context.completePinLogin('owner', '3472');
  h.access.bound = 'otra';
  h.events.length = 0;
  wait.resolve(sessionFor('owner'));
  await tick();
  assert.equal(h.access.bound, 'otra');
  assert.deepEqual(h.events, []);
});

test('un cambio de cuenta mientras llega el snapshot evita el render de la anterior', async () => {
  const h = await makeAppPinFixture(), wait = deferred();
  h.context.synchronizeCloud = () => wait.promise;
  const pending = h.context.completePinLogin('auto', '3472');
  await tick();
  assert.equal(h.access.bound, 'titular');
  h.access.bound = 'otra';
  wait.resolve({ online: true });
  await assert.rejects(pending, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.equal(h.dialog.open, true);
  assert.deepEqual(h.events, ['vincular']);
});

test('el formulario no comunica éxito ni aparece una cuenta tardía si el PIN cambia mientras espera', async () => {
  const h = await makeAppPinFixture(), wait = deferred();
  h.context.signInWithCampoBasePin = () => wait.promise;
  const event = { preventDefault() {}, currentTarget: { elements: { pin: { value: '3472' } } }, target: { reset() {} } };
  const pending = h.context.submitAuth(event);
  await tick();
  assert.equal(h.button.disabled, true);
  h.access.revision++;
  wait.resolve(sessionFor('owner'));
  await pending;
  assert.equal(h.button.disabled, false);
  assert.equal(h.dialog.open, true);
  assert.equal(h.state.role, null);
  assert.deepEqual(h.events, []);
});

test('la autorización comprueba el PIN antes de entregar una identidad local y no cambia el enlace', async () => {
  const env = makeFirebasePinFixture();
  const result = await env.c.signInWithCampoBasePin({}, '', '3472');
  assert.equal(result.user.id, 'owner');
  assert.equal(result.user.uid, 'pin-owner');
  assert.equal(env.c.getBoundSaasUserId(), '');
  assert.deepEqual(env.effects, ['owner']);
});

test('una revisión nueva invalida el PIN Firebase pendiente durante el inicio de sesión', async () => {
  const env = makeFirebasePinFixture(), gate = deferred(), entered = deferred();
  env.hooks.beforeSignIn = () => { entered.resolve(); return gate.promise; };
  env.c.beginPinAccess();
  const pending = env.c.signInWithCampoBasePin({}, '', '3472');
  await entered.promise;
  env.c.beginPinAccess();
  gate.resolve();
  await assert.rejects(pending, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.deepEqual(env.effects, ['owner', 'cerrar']);
  assert.equal(env.actor.currentUser, null);
});

test('una autenticación antigua no puede cerrar la sesión más nueva', async () => {
  const env = makeFirebasePinFixture(), gate = deferred(), entered = deferred();
  env.hooks.beforeRead = path => {
    if (path === 'users/pin-owner') { entered.resolve(); return gate.promise; }
  };
  env.c.beginPinAccess();
  const first = env.c.signInWithCampoBasePin({}, '', '3472');
  await entered.promise;
  env.c.beginPinAccess();
  const second = env.c.signInWithCampoBasePin({}, '', '4920', 'delegate');
  gate.resolve();
  await assert.rejects(first, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  const result = await second;
  assert.equal(result.user.id, 'pin-delegate');
  assert.equal(env.actor.currentUser.uid, 'pin-delegate');
  assert.deepEqual(env.effects, ['owner', 'cerrar', 'delegate']);
});

test('el cambio de cuenta mientras se prepara el PIN cancela la vinculación local', async () => {
  const env = makeFirebasePinFixture(), gate = deferred(), entered = deferred();
  env.hooks.beforeRead = path => { if (path === 'teams/team') { entered.resolve(); return gate.promise; } };
  env.c.setBoundSaasUserId('primero');
  const pending = env.c.signInWithCampoBasePin({}, '', '3472');
  await entered.promise;
  env.c.setBoundSaasUserId('segundo');
  gate.resolve();
  await assert.rejects(pending, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.equal(env.c.getBoundSaasUserId(), 'segundo');
});
