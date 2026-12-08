import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirebaseFixture } from './helpers/firebase-sync-fixture.js';
import { recordEnvelope, stampRecordForWrite } from '../js/firebase-model.js';

test('el PIN del titular usa su base original y el delegado tiene una base exclusiva', async () => {
  const env = createFirebaseFixture();
  const { adapter, auth, delegate, ownerContext, delegateContext } = env;
  assert.equal((await adapter.prepare(null, { expectedContext: ownerContext })).role, 'owner');
  await assert.rejects(adapter.prepare(null, { expectedContext: delegateContext }), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  auth.currentUser = delegate;
  await assert.rejects(adapter.prepare(null, { expectedContext: ownerContext }), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  assert.equal((await adapter.prepare(null, { expectedContext: delegateContext })).role, 'delegate');
});

test('la cuenta técnica sin vínculo con el propietario no puede leer su equipo', async () => {
  const { adapter, documents, ownerContext } = createFirebaseFixture();
  documents.set('users/pin-titular', { teamId: 'test', pinOwnerUid: 'otra-cuenta' });
  await assert.rejects(adapter.getSnapshot('players', { expectedContext: ownerContext }), { code: 'CAMPOBASE_CONTEXT_UNAVAILABLE' });
});

test('cambiar de identidad durante la lectura rechaza el snapshot anterior', async () => {
  const { adapter, auth, delegate, ownerContext, sdk } = createFirebaseFixture();
  await adapter.prepare(null, { expectedContext: ownerContext });
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  sdk.getDocs = () => blocked;
  const result = adapter.getSnapshot('players', { expectedContext: ownerContext });
  await Promise.resolve();
  auth.currentUser = delegate;
  release({ docs: [] });
  await assert.rejects(result, { code: 'CAMPOBASE_CONTEXT_CHANGED' });
});

test('crear y modificar registros en los dos dispositivos conserva sus cambios de campos distintos', async () => {
  const { adapter, documents, root, ownerContext } = createFirebaseFixture();
  const input = { id: 'm', opponent: 'Equipo ficticio', notes: 'Inicial', location: 'Campo inicial' };
  const first = stampRecordForWrite(null, input, 10);
  const write = payload => adapter.upsert({
    store: 'matches', recordId: 'm', operation: 'upsert', queuedAt: payload._recordUpdatedAt, payload,
  }, { expectedContext: ownerContext });
  await write(first);
  await write(stampRecordForWrite(first, { ...first, notes: 'Móvil' }, 20));
  await write(stampRecordForWrite(first, { ...first, location: 'Ordenador' }, 30));
  const result = documents.get(root + '/matches/m').payload;
  assert.equal(result.notes, 'Móvil');
  assert.equal(result.location, 'Ordenador');
});

test('borrar es atómico y una copia obsoleta no resucita un partido eliminado', async () => {
  const { adapter, documents, root, ownerContext } = createFirebaseFixture();
  documents.set(root + '/matches/m', recordEnvelope({
    store: 'matches', recordId: 'm', updatedAt: 10, payload: { id: 'm', opponent: 'Equipo ficticio' },
  }));
  const options = { expectedContext: ownerContext };
  assert.deepEqual(await adapter.remove({ store: 'matches', recordId: 'm', operation: 'delete', queuedAt: 20 }, options), { applied: true });
  assert.equal(documents.get(root + '/matches/m')._cb.deletedAt, 20);
  assert.equal(documents.get(root + '/syncMeta/deleted').payload.matches.m, 20);
  assert.deepEqual(await adapter.upsert({
    store: 'matches', recordId: 'm', operation: 'upsert', queuedAt: 10, payload: { id: 'm', opponent: 'Copia antigua' },
  }, options), { applied: false });
  assert.deepEqual((await adapter.getSnapshot('matches', options)).deletedIds, ['m']);
});

test('el delegado obtiene permisos actuales y nunca recibe teléfonos ni personal privado sin permiso', async () => {
  const { adapter, auth, delegate, documents, root, delegateContext } = createFirebaseFixture();
  auth.currentUser = delegate;
  documents.set(root + '/players/p', recordEnvelope({ store: 'players', recordId: 'p', updatedAt: 10, payload: { id: 'p', name: 'Jugador ficticio', fatherPhone: 'teléfono de prueba' } }));
  documents.set(root + '/settings/main', recordEnvelope({ store: 'settings', recordId: 'main', updatedAt: 10, payload: { id: 'main', staff: { test: true } } }));
  const options = { expectedContext: delegateContext };
  assert.equal((await adapter.getSnapshot('players', options)).records[0].fatherPhone, undefined);
  assert.equal((await adapter.getSnapshot('settings', options)).records[0].staff, undefined);
  documents.get(root).delegatePermissions = [];
  await adapter.prepare(null, { ...options, force: true });
  const restricted = await adapter.getSnapshot('players', options);
  assert.equal(restricted.restricted, true);
  assert.equal(restricted.readOnlyMirror, true);
  assert.deepEqual(restricted.records, []);
});
