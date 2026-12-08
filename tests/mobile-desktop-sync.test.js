import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppPinFixture, makeFirebasePinFixture, sessionFor } from './helpers/firebase-pin-fixture.js';

test('un navegador limpio autentica con el PIN solo y recupera su propia base', async () => {
  const h = await makeAppPinFixture();
  await h.context.loginWithPin('3472');
  assert.equal(h.access.database, 'campobase_titular');
  assert.deepEqual(h.events, ['vincular', 'descarga', 'cargar', 'owner', 'cerrar', 'render']);
});

test('el PIN delegado sustituye la sesión titular por una identidad propia del mismo equipo', async () => {
  const env = makeFirebasePinFixture();
  const owner = await env.c.signInWithCampoBasePin({}, '', '3472');
  const delegate = await env.c.signInWithCampoBasePin({}, '', '4920');
  assert.equal(owner.user.id, 'owner');
  assert.equal(delegate.user.id, 'pin-delegate');
  assert.equal(delegate.user.app_metadata.campobase_owner_id, owner.user.id);
  assert.equal((await env.c.getCurrentSession()).user.app_metadata.campobase_role, 'delegate_pin');
});

test('el resultado de Firebase para el PIN delegado no puede tener rol de titular', async () => {
  const env = makeFirebasePinFixture();
  env.paths.get('teams/team').memberRoles['pin-delegate'] = 'owner';
  await assert.rejects(env.c.signInWithCampoBasePin({}, '', '4920', 'delegate'), /acceso al equipo no está habilitado/);
  assert.equal(env.actor.currentUser, null);
});

test('la demo no conserva una autenticación técnica ni cambia el equipo vinculado', async () => {
  const env = makeFirebasePinFixture();
  env.c.setBoundSaasUserId('owner');
  const demo = await env.c.signInWithCampoBasePin({}, '', '7801', 'demo');
  assert.equal(demo.role, 'demo');
  assert.equal(env.actor.currentUser, null);
  assert.equal(env.c.getBoundSaasUserId(), 'owner');
});

test('si la descarga del delegado falla, el acceso queda bloqueado y no muestra el perfil de titular', async () => {
  const h = await makeAppPinFixture({ knownOwner: true });
  h.context.signInWithCampoBasePin = async () => sessionFor('delegate');
  h.context.synchronizeCloud = async () => ({ online: false, error: 'Sin conexión con el equipo' });
  await assert.rejects(h.context.loginWithPin('4920'), /Sin conexión con el equipo/);
  assert.equal(h.access.database, 'campobase_delegado');
  assert.equal(h.state.role, null);
  assert.equal(h.dialog.open, true);
  assert.deepEqual(h.events, ['vincular']);
});
