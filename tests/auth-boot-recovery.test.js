import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const projectFile = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('CampoBase nunca queda abierto sin login o PIN', async () => {
  const html = await projectFile('index.html');
  assert.match(html, /Salvavidas del arranque/);
  assert.match(html, /if \(app\?\.state\?\.role\) return/);
  assert.match(html, /document\.body\.classList\.add\('auth-locked'\)/);
  assert.match(html, /dialog\.showModal\(\)/);
});

test('recargar conserva la sesión segura de la pestaña y evita expulsar al usuario', async () => {
  const [app, auth, sw] = await Promise.all([
    projectFile('js/app.js'),
    projectFile('js/saas-auth-ui-v2.js'),
    projectFile('sw.js'),
  ]);
  assert.match(app, /campobase\.activeView/);
  assert.match(app, /register\('\.\/sw\.js\?v=[^']+'\)/);
  assert.match(auth, /browserSessionIsActive\(session\.user\.id\)[\s\S]*return unlockBoundSession\(client\)/);
  assert.doesNotMatch(auth, /browserSessionIsActive\(session\.user\.id\)[\s\S]{0,120}clearBrowserSessionActive\(\)/);
  assert.doesNotMatch(sw, /client\.navigate\(client\.url\)/);
});


test('el usuario local se vincula solo después de comprobar el PIN y la identidad de Firebase', async () => {
  const app = await projectFile('js/app.js');
  const login = app.slice(app.indexOf('async function completePinLogin'), app.indexOf('function loginWithPin'));
  assert.match(login, /await signInWithCampoBasePin.*\n\s*assertCurrent\(\);/);
  assert.match(login, /const role = authorization[\s\S]*setBoundSaasUserId\(session\.user\.id\)[\s\S]*await synchronizeCloud\(\{ authenticated: true \}\)/);
  assert.match(login, /if \(!result\?\.online\) throw/);
});

test('si hay sesión válida y PIN del equipo, se conserva la sesión y se pide PIN', async () => {
  const auth = await projectFile('js/saas-auth-ui-v2.js');
  assert.match(auth, /Conserva la sesión válida/);
  assert.match(auth, /ownerPinHash/);
  assert.match(auth, /delegatePinHash/);
  assert.match(auth, /showLocalPin\(\)/);
  assert.doesNotMatch(auth, /await client\.auth\.signOut\(\)\.catch\(\(\) => \{\}\);\s*clearBoundSaasUserId\(\);\s*showPane\('login'\);\s*prefillRememberedIdentifier\(\);\s*return true;/);
});

test('el arranque tiene una salvaguarda final para que nunca queden app y acceso ocultos', async () => {
  const app = await projectFile('js/app.js');
  assert.match(app, /function ensureAuthPromptVisible/);
  assert.match(app, /if \(!state\.role\) ensureAuthPromptVisible\(\)/);
});
