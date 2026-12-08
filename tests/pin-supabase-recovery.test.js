import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeAppPinFixture } from './helpers/firebase-pin-fixture.js';

const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const cloud = await readFile(new URL('../js/firebase-cloud-store.js', import.meta.url), 'utf8');

test('Firebase autentica sin descargar los hashes de acceso', () => {
  const authorize = app.slice(app.indexOf('async function completePinLogin'), app.indexOf('function loginWithPin'));
  assert.doesNotMatch(authorize, /getRemoteMainSettings|ownerPinHash|delegatePinHash/);
  assert.match(authorize, /await signInWithCampoBasePin/);
  const remoteRecord = cloud.slice(cloud.indexOf('async function remoteFullRecord'), cloud.indexOf('async function hydrateRecords'));
  assert.doesNotMatch(remoteRecord, /teamPrivateRef\(access\.teamId, 'security'\)/);
});

test('la recuperación local comprueba el PIN actual del titular dentro de su propia base', async () => {
  const h = await makeAppPinFixture({ knownOwner: true, online: false });
  await h.context.loginWithPin('3472');
  assert.equal(h.access.database, 'campobase_titular');
  assert.equal(h.state.role, 'owner');
});

test('el formulario de acceso nunca crea ni cambia un PIN durante el envío', () => {
  const submit = app.slice(app.indexOf('async function submitAuth'), app.indexOf('async function changePins'));
  assert.match(submit, /await loginWithPin\(event\.currentTarget\.elements\.pin\.value\)/);
  assert.doesNotMatch(submit, /savePins|upsert|put\('settings'/);
  const show = app.slice(app.indexOf('function showAuth'), app.indexOf('function ensureAuthPromptVisible'));
  assert.match(show, /\$\('#initial-pin-fields'\)\.classList\.add\('hidden'\)/);
});
