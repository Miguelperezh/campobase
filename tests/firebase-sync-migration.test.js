import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirebaseCloudStore } from '../js/firebase-cloud-store.js';
import { recordEnvelope, stampRecordForWrite } from '../js/firebase-model.js';

function setup() {
  const owner = { uid: 'pin-titular' };
  const delegate = { uid: 'pin-delegado' };
  const auth = { currentUser: owner };
  const root = 'teams/test';
  const documents = new Map([
    ['users/pin-titular', { teamId: 'test', pinOwnerUid: 'titular-original' }],
    ['users/pin-delegado', { teamId: 'test', pinOwnerUid: 'titular-original' }],
    [root, { ownerUid: 'titular-original', memberRoles: { 'pin-titular': 'owner', 'pin-delegado': 'delegate' }, delegatePermissions: ['calendario'], accessState: 'gift_free' }],
  ]);
  const snap = path => ({ exists: () => documents.has(path), data: () => structuredClone(documents.get(path)) });
  const sdk = {
    doc: (_, ...parts) => parts.join('/'),
    collection: (_, ...parts) => parts.join('/'),
    getDoc: async path => snap(path),
    getDocs: async parent => ({ docs: [...documents.keys()]
      .filter(path => path.startsWith(parent + '/') && !path.slice(parent.length + 1).includes('/')).map(snap) }),
    query: parent => parent,
    where() {},
    limit() {},
    onSnapshot() { return () => {}; },
    async runTransaction(_db, operation) {
      const queued = new Map();
      const result = await operation({
        get(path) {
          assert.equal(queued.size, 0, 'Firestore exige completar todas las lecturas antes de escribir');
          return sdk.getDoc(path);
        },
        set(path, data) { queued.set(path, data); },
      });
      for (const [path, data] of queued) documents.set(path, structuredClone(data));
      return result;
    },
  };
  return {
    adapter: createFirebaseCloudStore({ db: {}, auth, sdk }), auth, owner, delegate, documents, root, sdk,
    ownerContext: { userId: 'titular-original', database: 'campobase_titular-original', teamId: 'test' },
    delegateContext: { userId: 'pin-delegado', database: 'campobase_pin-delegado', teamId: 'test' },
  };
}

test('el PIN del titular usa su base original y el delegado tiene una base exclusiva', async () => {
  const env = setup();
  const { adapter, auth, delegate, ownerContext, delegateContext } = env;
  assert.equal((await adapter.prepare(null, { expectedContext: ownerContext })).role, 'owner');
  await assert.rejects(adapter.prepare(null, { expectedContext: delegateContext }), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  auth.currentUser = delegate;
  await assert.rejects(adapter.prepare(null, { expectedContext: ownerContext }), { code: 'CAMPOBASE_AUTH_REQUIRED' });
  assert.equal((await adapter.prepare(null, { expectedContext: delegateContext })).role, 'delegate');
});

test('la cuenta técnica sin vínculo con el propietario no puede leer su equipo', async () => {
  const { adapter, documents, ownerContext } = setup();
  documents.set('users/pin-titular', { teamId: 'test', pinOwnerUid: 'otra-cuenta' });
  await assert.rejects(adapter.getSnapshot('players', { expectedContext: ownerContext }), { code: 'CAMPOBASE_CONTEXT_UNAVAILABLE' });
});

test('cambiar de identidad durante la lectura rechaza el snapshot anterior', async () => {
  const { adapter, auth, delegate, ownerContext, sdk } = setup();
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
  const { adapter, documents, root, ownerContext } = setup();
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
  const { adapter, documents, root, ownerContext } = setup();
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
  const { adapter, auth, delegate, documents, root, delegateContext } = setup();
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
