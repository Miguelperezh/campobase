import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const db = await readFile(new URL('../js/db.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');

test('una limitación de Firebase no sustituye ni vacía la base local', () => {
  assert.match(db, /function isCloudServiceRestricted\(error\)/);
  assert.match(db, /error\?\.code === 'resource-exhausted'/);
  assert.match(db, /mergeMissingLegacyRecordsIntoBoundDatabase/);
  assert.match(db, /cloudRestricted:\s*true/);
});

test('la recuperación legacy conserva la cola pendiente y nunca limpia el destino', () => {
  assert.match(db, /legacyDatabaseForOwner\(context\)/);
  assert.match(db, /main\?\.saasUserId/);
  assert.match(db, /pendingIds\.has\(`\$\{storeName\}:\$\{record\.id\}`\)/);
  assert.match(db, /existing \? mergeCloudRecord\(storeName, record, existing\)/);
  assert.match(db, /store\.put\(merged\)/);
  const recoveryStart = db.indexOf('async function mergeMissingLegacyRecordsIntoBoundDatabase');
  const recoveryEnd = db.indexOf('function isCloudServiceRestricted', recoveryStart);
  const recovery = db.slice(recoveryStart, recoveryEnd);
  assert.doesNotMatch(recovery, /\.clear\(\)/);
  assert.doesNotMatch(recovery, /\.delete\(/);
});

test('la interfaz avisa de cuota restringida y sigue refrescando datos locales recuperados', () => {
  assert.match(app, /La conexión con Firebase está temporalmente limitada/);
  assert.match(app, /if \(result\.changed === true \|\| \(result\.online && result\.changed !== false\)\)\s*\{\s*await refresh\(\);/);
});

test('se mantienen los respaldos de sincronización actuales', () => {
  assert.match(app, /setInterval\(\(\) => pollLiveState\(\)\.catch\(handleError\),\s*1000\)/);
  assert.match(app, /if \(!realtimeSubscriptionActive \|\| !state\.cloudConnected \|\| state\.cloudError \|\| pending\)\s*\{\s*scheduleRealtimeCloudSync\(\);\s*\}\s*\}, 60000\)/);
});
