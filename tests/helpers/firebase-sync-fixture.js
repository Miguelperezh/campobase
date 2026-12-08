import assert from 'node:assert/strict';
import { createFirebaseCloudStore } from '../../js/firebase-cloud-store.js';

export function createFirebaseFixture() {
  const owner = { uid: 'pin-titular' };
  const delegate = { uid: 'pin-delegado' };
  const outsider = { uid: 'titular-otro' };
  const auth = { currentUser: owner };
  const root = 'teams/test';
  const documents = new Map([
    ['users/pin-titular', { teamId: 'test', pinOwnerUid: 'titular-original' }],
    ['users/pin-delegado', { teamId: 'test', pinOwnerUid: 'titular-original' }],
    ['users/titular-otro', { teamId: 'otro' }],
    ['teams/otro', { ownerUid: 'titular-otro', memberRoles: { 'titular-otro': 'owner' }, delegatePermissions: [], accessState: 'gift_free' }],

    [root, { ownerUid: 'titular-original', memberRoles: { 'pin-titular': 'owner', 'pin-delegado': 'delegate' }, delegatePermissions: ['calendario'], accessState: 'gift_free' }],
  ]);
  const snap = path => ({ exists: () => documents.has(path), data: () => structuredClone(documents.get(path)) });
  const assertions = { transactions: 0, writes: [], reads: [], targets: new Map() };
  const sdk = {
    doc: (_, ...parts) => parts.join('/'),
    collection: (_, ...parts) => parts.join('/'),
    getDoc: async path => { assertions.reads.push(path); return snap(path); },
    getDocs: async parent => ({ docs: [...documents.keys()]
      .filter(path => path.startsWith(parent + '/') && !path.slice(parent.length + 1).includes('/')).map(snap) }),
    query: parent => parent,
    where() {},
    limit() {},
    onSnapshot(path, next) { assertions.targets.set(path, next); return () => assertions.targets.delete(path); },
    async runTransaction(_db, operation) {
      assertions.transactions++;
      const queued = new Map();
      const result = await operation({
        get(path) {
          assert.equal(queued.size, 0, 'Firestore exige completar todas las lecturas antes de escribir');
          return sdk.getDoc(path);
        },
        set(path, data) { queued.set(path, data); },
      });
      for (const [path, data] of queued) {
        assertions.writes.push(path);
        documents.set(path, structuredClone(data));
      }
      return result;
    },
  };
  return {
    adapter: createFirebaseCloudStore({ db: {}, auth, sdk }), auth, owner, delegate, outsider, documents, root, sdk, assertions,
    ownerContext: { userId: 'titular-original', database: 'campobase_titular-original', teamId: 'test' },
    delegateContext: { userId: 'pin-delegado', database: 'campobase_pin-delegado', teamId: 'test' },
  };
}
