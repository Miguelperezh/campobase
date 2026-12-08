import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirebaseFixture } from './helpers/firebase-sync-fixture.js';
import { recordEnvelope, stampRecordForWrite } from '../js/firebase-model.js';

function write(store = 'matches', payload = { id: 'm', notes: 'prueba' }, queuedAt = 30) {
  return { store, recordId: payload.id, operation: 'upsert', payload, queuedAt };
}

function holdRead(sdk, predicate, method = 'getDoc') {
  const read = sdk[method];
  let release, notify;
  const started = new Promise(resolve => { notify = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  sdk[method] = async path => {
    if (predicate(path)) { notify(); await held; }
    return read(path);
  };
  return { held, started, release };
}

test('la autenticación que cambia durante la lectura del equipo no traslada las escrituras de A a B', async () => {
  const env = createFirebaseFixture();
  const gate = holdRead(env.sdk, path => path === env.root);
  const saving = env.adapter.upsert(write(), { expectedContext: env.ownerContext });
  await gate.started;
  env.auth.currentUser = env.outsider;
  gate.release();
  await assert.rejects(saving, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.deepEqual(env.assertions.writes, []);
  assert.equal(env.assertions.transactions, 0);
});

test('la cuenta que cambia durante la lectura privada no escribe el jugador ni sus teléfonos', async () => {
  const env = createFirebaseFixture();
  const ref = env.root + '/players/p';
  env.documents.set(ref, recordEnvelope({ store: 'players', recordId: 'p', updatedAt: 10, payload: { id: 'p', name: 'Ficticio' } }));
  const gate = holdRead(env.sdk, path => path === ref + '/privateProfile/profile');
  const saving = env.adapter.upsert(write('players', { id: 'p', fatherPhone: 'ficticio' }), { expectedContext: env.ownerContext });
  await gate.started;
  env.auth.currentUser = env.outsider;
  gate.release();
  await assert.rejects(saving, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.deepEqual(env.assertions.writes, []);
});

test('un snapshot retenido se cancela si cambia la revisión del PIN', async () => {
  const env = createFirebaseFixture();
  let active = true;
  const assertCurrent = () => {
    if (!active) throw Object.assign(new Error('Cambió el PIN'), { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  };
  const gate = holdRead(env.sdk, () => true, 'getDocs');
  const reading = env.adapter.getSnapshot('players', { expectedContext: { ...env.ownerContext, assertCurrent } });
  await gate.started;
  active = false;
  gate.release();
  await assert.rejects(reading, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
});

test('contexto inexistente, propietario incorrecto, acceso caducado o rol inválido bloquean la nube', async () => {
  const cases = [
    env => env.documents.delete('users/pin-titular'),
    env => { env.documents.get('users/pin-titular').pinOwnerUid = 'ajeno'; },
    env => { env.documents.get(env.root).accessUntilMs = 1; },
    env => { env.documents.get(env.root).memberRoles['pin-titular'] = 'incorrecto'; },
  ];
  for (const change of cases) {
    const env = createFirebaseFixture();
    change(env);
    await assert.rejects(env.adapter.getSnapshot('matches', { expectedContext: env.ownerContext }),
      error => ['CAMPOBASE_CONTEXT_UNAVAILABLE', 'CAMPOBASE_PERMISSION_REVOKED'].includes(error.code));
    assert.deepEqual(env.assertions.writes, []);
  }
});

test('sesión ausente, equipo inesperado o base ajena no autorizan lecturas o escrituras', async () => {
  const env = createFirebaseFixture();
  for (const context of [{ teamId: 'otro' }, { database: 'campobase_otro' }, { userId: 'otro' }]) {
    const options = { expectedContext: { ...env.ownerContext, ...context } };
    await assert.rejects(env.adapter.getSnapshot('matches', options), { code: 'CAMPOBASE_AUTH_REQUIRED' });
    await assert.rejects(env.adapter.upsert(write(), options), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  }
  env.auth.currentUser = null;
  await assert.rejects(env.adapter.getSnapshot('matches'), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  assert.deepEqual(env.assertions.writes, []);
});

test('el delegado no lee el perfil privado de los jugadores ni puede escribir partidos', async () => {
  const env = createFirebaseFixture();
  const ref = env.root + '/players/p';
  env.documents.set(ref, recordEnvelope({ store: 'players', recordId: 'p', updatedAt: 10, payload: { id: 'p' } }));
  env.documents.set(ref + '/privateProfile/profile', { payload: { fatherPhone: 'ficticio' } });
  env.auth.currentUser = env.delegate;
  const snapshot = await env.adapter.getSnapshot('players', { expectedContext: env.delegateContext });
  assert.equal(snapshot.records[0].fatherPhone, undefined);
  assert.ok(!env.assertions.reads.includes(ref + '/privateProfile/profile'));
  await assert.rejects(env.adapter.upsert(write(), { expectedContext: env.delegateContext }), { code: 'CAMPOBASE_PERMISSION_REVOKED' });
});

test('los vídeos requieren un backend habilitado y el delegado no sube ni borra medios', async () => {
  const env = createFirebaseFixture();
  await assert.rejects(env.adapter.uploadVideo('ejercicio.mp4', null, { expectedContext: env.ownerContext }), { code: 'CAMPOBASE_VIDEO_BACKEND_REQUIRED' });
  await assert.rejects(env.adapter.removeVideo('ejercicio.mp4', { expectedContext: env.ownerContext }), { code: 'CAMPOBASE_VIDEO_BACKEND_REQUIRED' });
  env.auth.currentUser = env.delegate;
  await assert.rejects(env.adapter.uploadVideo('ejercicio.mp4', null, { expectedContext: env.delegateContext }), /Solo el entrenador/);
  await assert.rejects(env.adapter.removeVideo('ejercicio.mp4', { expectedContext: env.delegateContext }), /Solo el entrenador/);
});

test('cambiar el objeto de opciones pendiente no reemplaza el contexto capturado por la operación', async () => {
  const env = createFirebaseFixture();
  const gate = holdRead(env.sdk, path => path === env.root);
  const expectedContext = { ...env.ownerContext };
  const saving = env.adapter.upsert(write(), { expectedContext });
  await gate.started;
  expectedContext.database = env.delegateContext.database;
  expectedContext.userId = env.delegateContext.userId;
  gate.release();
  assert.deepEqual(await saving, { applied: true });
  assert.deepEqual(env.assertions.writes, [env.root + '/matches/m']);
});

test('un snapshot interrumpido por el cambio de identidad no se confirma en la cuenta posterior', async () => {
  const env = createFirebaseFixture();
  const gate = holdRead(env.sdk, () => true, 'getDocs');
  const reading = env.adapter.getSnapshot('matches', { expectedContext: env.ownerContext });
  await gate.started;
  env.auth.currentUser = env.outsider;
  gate.release();
  await assert.rejects(reading, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  const next = await env.adapter.prepare(undefined, { expectedContext: { userId: 'titular-otro', teamId: 'otro' } });
  assert.equal(next.teamId, 'otro');
});

test('un snapshot de entorno equivocado tampoco se entrega si se conserva el identificador local', async () => {
  const env = createFirebaseFixture();
  const gate = holdRead(env.sdk, () => true, 'getDocs');
  const reading = env.adapter.getSnapshot('settings', { expectedContext: env.ownerContext });
  await gate.started;
  env.auth.currentUser = { ...env.owner };
  gate.release();
  await assert.rejects(reading, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
});

test('los fallos de lectura no se tratan como snapshots vacíos ni se cachean', async () => {
  const env = createFirebaseFixture();
  let reads = 0;
  env.sdk.getDoc = async () => { reads++; throw new Error('proyecto temporalmente inaccesible'); };
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(env.adapter.getSnapshot('matches', { expectedContext: env.ownerContext }), /inaccesible/);
  }
  assert.equal(reads, 2);
});

test('una escritura anterior no puede sustituir ni borrar una versión posterior', async () => {
  const env = createFirebaseFixture();
  const payload = stampRecordForWrite(null, { id: 'm', notes: 'nuevo' }, 100);
  await env.adapter.upsert(write('matches', payload, 100), { expectedContext: env.ownerContext });
  await env.adapter.upsert(write('matches', { id: 'm', notes: 'antiguo' }, 30), { expectedContext: env.ownerContext });
  assert.deepEqual(await env.adapter.remove({ store: 'matches', operation: 'delete', recordId: 'm', queuedAt: 50 }, { expectedContext: env.ownerContext }), { applied: false });
  assert.equal(env.documents.get(env.root + '/matches/m').payload.notes, 'nuevo');
});

test('las estadísticas de otra versión se fusionan con el perfil privado actualizado', async () => {
  const env = createFirebaseFixture();
  const original = stampRecordForWrite(null, { id: 'p', name: 'Ficticio', fatherPhone: 'teléfono anterior', minutes: 0, profileUpdatedAt: 10 }, 10);
  const save = (payload, at) => env.adapter.upsert(write('players', payload, at), { expectedContext: env.ownerContext });
  await save(original, 10);
  await save(stampRecordForWrite(original, { ...original, fatherPhone: 'teléfono nuevo', profileUpdatedAt: 20 }, 20), 20);
  await save(stampRecordForWrite(original, { ...original, minutes: 30 }, 30), 30);
  const snapshot = await env.adapter.getSnapshot('players', { expectedContext: env.ownerContext });
  assert.equal(snapshot.records[0].fatherPhone, 'teléfono nuevo');
  assert.equal(snapshot.records[0].minutes, 30);
  assert.ok(!Object.hasOwn(env.documents.get(env.root + '/players/p').payload, 'fatherPhone'));
});

test('el cambio de identidad durante una transacción impide enviar registros con la cuenta nueva', async () => {
  const env = createFirebaseFixture();
  const gate = holdRead(env.sdk, path => path === env.root + '/syncMeta/deleted');
  const saving = env.adapter.upsert(write(), { expectedContext: env.ownerContext });
  await gate.started;
  env.auth.currentUser = env.outsider;
  gate.release();
  await assert.rejects(saving, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
  assert.deepEqual(env.assertions.writes, []);
});

test('Realtime no reutiliza la escucha de una sesión anterior con el mismo UID', async () => {
  const env = createFirebaseFixture(), changes = [];
  await env.adapter.subscribeToChanges(change => changes.push(change));
  const path = env.root + '/matches';
  const first = env.assertions.targets.get(path);
  env.auth.currentUser = { ...env.owner };
  const result = await env.adapter.subscribeToChanges(change => changes.push(change));
  assert.equal(result.reused, false);
  assert.notEqual(env.assertions.targets.get(path), first);
  const event = { docChanges: () => [{ type: 'modified', doc: { id: 'm' } }] };
  first(event);
  assert.equal(changes.length, 0);
  env.assertions.targets.get(path)(event);
  assert.equal(changes[0].id, 'm');
});
