import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeAppPinFixture } from './helpers/firebase-pin-fixture.js';

const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const cloud = await readFile(new URL('../js/supabase-client.js', import.meta.url), 'utf8');

test('el acceso principal mantiene un solo formulario PIN sin iniciar el registro SaaS', () => {
  assert.doesNotMatch(cloud, /initSaasAuth\(client\)/);
  const show = app.slice(app.indexOf('function showAuth'), app.indexOf('function ensureAuthPromptVisible'));
  assert.match(show, /\$\('#saas-auth-shell'\)\?\.classList\.add\('hidden'\)/);
  assert.match(show, /\$\('#auth-help'\)\.textContent = 'Introduce tu PIN de acceso\.'/);
});

test('el PIN local recordado funciona sin consultar Firebase en un dispositivo vinculado', async () => {
  const h = await makeAppPinFixture({ knownOwner: true, online: false });
  h.state.settings = { teamName: 'Equipo ficticio' };
  h.context.hasLocalPin = owner => owner === 'titular';
  let checks = 0;
  h.context.verifyLocalPin = async (owner, pin) => { checks++; return owner === 'titular' && pin === '3472'; };
  h.context.signInWithCampoBasePin = () => { throw new Error('No debe consultar Firebase'); };
  await h.context.loginWithPin('3472');
  assert.equal(checks, 1);
  assert.equal(h.state.role, 'owner');
  assert.deepEqual(h.events, ['owner', 'cerrar', 'render']);
});
