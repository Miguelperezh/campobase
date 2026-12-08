import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
const firebase = await readFile(new URL('../js/firebase-cloud-store.js', import.meta.url), 'utf8');

test('Realtime se añade como segunda vía sin retirar los respaldos actuales', () => {
  assert.match(firebase, /for \(const store of STORES\)/);
  assert.match(firebase, /sdk\.onSnapshot\(target/);
  assert.match(firebase, /listen\(store, storeCollection\(access\.teamId, store\)\)/);
  assert.match(app, /ensureRealtimeSubscription/);
  assert.match(app, /if \(!realtimeSubscriptionActive \|\| !state\.cloudConnected \|\| state\.cloudError \|\| pending\)\s*\{\s*scheduleRealtimeCloudSync\(\);\s*\}\s*\}, 60000\)/);
  assert.match(app, /setInterval\(\(\) => pollLiveState\(\)\.catch\(handleError\),\s*1000\)/);
});

test('los eventos Realtime se agrupan antes de usar la sincronización segura existente', () => {
  assert.match(app, /function scheduleRealtimeCloudSync\(\)/);
  assert.match(app, /window\.setTimeout\([\s\S]*synchronizeCloud\(\)\.catch\(handleError\);[\s\S]*250\)/);
  assert.match(app, /subscribeToChanges\([\s\S]*scheduleRealtimeCloudSync/);
});

test('si Realtime falla se conserva explícitamente el polling de seguridad', () => {
  assert.match(app, /Realtime no disponible; se mantiene el polling de seguridad/);
  assert.match(app, /No se pudo iniciar Realtime; se mantiene el polling de seguridad/);
});
