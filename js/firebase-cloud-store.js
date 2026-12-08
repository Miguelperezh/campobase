// Firestore adapter with the same surface db.js expects from
// createCampoBaseCloudStore(): prepare, shouldApplyMutation, getSnapshot,
// upsert, remove, subscribeToChanges, stopRealtimeChanges, uploadVideo and
// removeVideo. IndexedDB + syncQueue remain the offline source of truth in
// db.js; this adapter is only called when the app decides to sync.
//
// The Firebase SDK functions are injected. firebase-browser.js supplies the
// real modular SDK; tests supply an in-memory fake. No credentials live here.

import {
  STORES,
  allowedSettingRecordTypes,
  assertDocumentSize,
  assertStore,
  canReadStore,
  canWriteDelegateMutation,
  documentUpdatedAt,
  mergeMainSettings,
  mergePlayerRecord,
  mergeRecordFields,
  recordUpdatedAt,
  normalizePermissions,
  PLAYER_PROFILE_FIELDS,
  projectDelegateRecord,
  readableSettingRecord,
  recordEnvelope,
  splitMainSettings,
  splitPlayerRecord,
  unwrapRecordDocument,
  validateMutation,
} from './firebase-model.js';

const clone = value => value === undefined ? undefined : structuredClone(value);

function codedError(message, code, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

function snapshotData(snapshot) {
  if (!snapshot) return null;
  if (typeof snapshot.exists === 'function') return snapshot.exists() ? snapshot.data() : null;
  if (snapshot.exists === false) return null;
  return typeof snapshot.data === 'function' ? snapshot.data() : null;
}

function snapshotDocs(snapshot) {
  if (Array.isArray(snapshot?.docs)) return snapshot.docs;
  const docs = [];
  snapshot?.forEach?.(doc => docs.push(doc));
  return docs;
}

export function createFirebaseCloudStore({
  db,
  auth,
  sdk,
  teamId: configuredTeamId = null,
  legacyUserId = null,
  videoGateway = null,
  prepareCacheMs = 2000,
  now = () => Date.now(),
} = {}) {
  if (!db || !auth || !sdk) throw new TypeError('Faltan db, auth o sdk de Firebase.');
  for (const name of ['doc', 'collection', 'getDoc', 'getDocs', 'query', 'where', 'limit', 'onSnapshot', 'runTransaction']) {
    if (typeof sdk[name] !== 'function') throw new TypeError(`Falta sdk.${name} de Firestore.`);
  }

  let cachedAccess = null;
  let unsubscribers = [];
  let subscriptionKey = '';
  let changeHandler = null;
  let statusHandler = null;

  const currentUser = () => typeof auth.getCurrentUser === 'function' ? auth.getCurrentUser() : auth.currentUser;
  const teamRef = teamId => sdk.doc(db, 'teams', teamId);
  const userRef = uid => sdk.doc(db, 'users', uid);
  const storeCollection = (teamId, store) => sdk.collection(db, 'teams', teamId, store);
  const recordRef = (teamId, store, recordId) => sdk.doc(db, 'teams', teamId, store, String(recordId));
  const playerPrivateRef = (teamId, playerId) => sdk.doc(db, 'teams', teamId, 'players', String(playerId), 'privateProfile', 'profile');
  const playerPhotoRef = (teamId, playerId) => sdk.doc(db, 'teams', teamId, 'players', String(playerId), 'photo', 'photo');
  const teamPrivateRef = (teamId, name) => sdk.doc(db, 'teams', teamId, 'private', name);
  const deletedManifestRef = teamId => sdk.doc(db, 'teams', teamId, 'syncMeta', 'deleted');
  let deletedManifestCache = null;
  async function deletedManifest(access, tx = null) {
    if (!tx && deletedManifestCache?.teamId === access.teamId && now() - deletedManifestCache.cachedAt < prepareCacheMs) return deletedManifestCache.payload;
    const doc = snapshotData(await (tx ? tx.get(deletedManifestRef(access.teamId)) : sdk.getDoc(deletedManifestRef(access.teamId))));
    const payload = doc?.payload && typeof doc.payload === 'object' ? doc.payload : {};
    if (!tx) deletedManifestCache = { teamId: access.teamId, payload, cachedAt: now() };
    return payload;
  }

  function assertExpectedContext(access, expectedContext) {
    if (!expectedContext) return;
    const expectedUserId = expectedContext.userId;
    if (expectedUserId && expectedUserId !== access.userId && expectedUserId !== legacyUserId) {
      throw codedError('La cuenta ha cambiado. Los cambios pendientes permanecen en su cuenta original.', 'CAMPOBASE_AUTH_REQUIRED');
    }
    if (expectedContext.teamId && expectedContext.teamId !== access.teamId) {
      throw codedError('El equipo ha cambiado. Vuelve a entrar.', 'CAMPOBASE_AUTH_REQUIRED');
    }
    if (expectedContext.database) {
      const allowed = new Set([`campobase_${access.userId}`]);
      if (legacyUserId) allowed.add(`campobase_${legacyUserId}`);
      if (!allowed.has(expectedContext.database)) {
        throw codedError('La base local no corresponde a esta cuenta.', 'CAMPOBASE_AUTH_REQUIRED');
      }
    }
  }

  async function prepare(_unused, { expectedContext, force = false } = {}) {
    const user = currentUser();
    if (!user?.uid) throw codedError('Inicia sesión para sincronizar esta cuenta.', 'CAMPOBASE_AUTH_REQUIRED');
    if (!force && cachedAccess?.userId === user.uid && now() - cachedAccess.cachedAt < prepareCacheMs) {
      assertExpectedContext(cachedAccess, expectedContext);
      return publicAccess(cachedAccess);
    }

    let teamId = configuredTeamId;
    if (!teamId) {
      const profile = snapshotData(await sdk.getDoc(userRef(user.uid)));
      teamId = profile?.teamId || null;
    }
    if (!teamId) {
      throw codedError('Esta cuenta todavía no está vinculada a un equipo CampoBase.', 'CAMPOBASE_CONTEXT_UNAVAILABLE');
    }
    const team = snapshotData(await sdk.getDoc(teamRef(teamId)));
    const role = team?.memberRoles?.[user.uid];
    if (!team || !['owner', 'coach', 'delegate'].includes(role)) {
      throw codedError('No se pudo comprobar el equipo de esta cuenta. Tus datos locales se conservan.', 'CAMPOBASE_CONTEXT_UNAVAILABLE');
    }
    const accessState = team.accessState || 'pending';
    const accessUntilMs = team.accessUntilMs ?? null;
    if (!['active', 'trial', 'gift_free'].includes(accessState)
      || (accessUntilMs !== null && Number(accessUntilMs) <= now())) {
      throw codedError('El equipo no tiene acceso activo.', 'CAMPOBASE_PERMISSION_REVOKED');
    }
    cachedAccess = {
      userId: user.uid,
      teamId,
      ownerUserId: team.ownerUid,
      role,
      delegate: role === 'delegate',
      permissions: normalizePermissions(team.delegatePermissions),
      cachedAt: now(),
    };
    assertExpectedContext(cachedAccess, expectedContext);
    return publicAccess(cachedAccess);
  }

  function publicAccess(access) {
    return {
      userId: access.userId,
      delegate: access.delegate,
      ownerUserId: access.ownerUserId,
      teamId: access.teamId,
      role: access.role,
      permissions: [...access.permissions],
    };
  }

  async function requireAccess(expectedContext) {
    await prepare(undefined, { expectedContext });
    const user = currentUser();
    if (!cachedAccess || cachedAccess.userId !== user?.uid) {
      throw codedError('La cuenta ha cambiado.', 'CAMPOBASE_AUTH_REQUIRED');
    }
    assertExpectedContext(cachedAccess, expectedContext);
    return cachedAccess;
  }

  async function readPlayerParts(access, playerId, tx = null) {
    const get = ref => tx ? tx.get(ref) : sdk.getDoc(ref);
    const canProfile = !access.delegate || access.permissions.includes('plantilla');
    const [profileSnap, photoSnap] = await Promise.all([
      canProfile ? get(playerPrivateRef(access.teamId, playerId)) : null,
      get(playerPhotoRef(access.teamId, playerId)),
    ]);
    const profileDoc = snapshotData(profileSnap);
    const photoDoc = snapshotData(photoSnap);
    return {
      privateProfile: profileDoc?._cb?.deletedAt ? null : (profileDoc?.payload ?? null),
      photo: photoDoc?._cb?.deletedAt ? null : (photoDoc?.payload ?? null),
      profileDoc,
      photoDoc,
    };
  }

  async function remoteFullRecord(access, store, recordId, document, tx = null) {
    if (!document?.payload) return null;
    let record = unwrapRecordDocument(document);
    if (!record) return null;
    let updatedAt = documentUpdatedAt(document);
    if (store === 'players') {
      const parts = await readPlayerParts(access, recordId, tx);
      record = mergePlayerRecord(record, parts.privateProfile, parts.photo);
      updatedAt = Math.max(updatedAt, documentUpdatedAt(parts.profileDoc), documentUpdatedAt(parts.photoDoc));
    } else if (store === 'settings' && recordId === 'main' && !access.delegate) {
      const get = ref => tx ? tx.get(ref) : sdk.getDoc(ref);
      const ownerDoc = snapshotData(await get(teamPrivateRef(access.teamId, 'mainOwner')));
      record = mergeMainSettings(record, ownerDoc?._cb?.deletedAt ? null : ownerDoc?.payload);
      updatedAt = Math.max(updatedAt, documentUpdatedAt(ownerDoc));
    }
    record._recordUpdatedAt = Math.max(recordUpdatedAt(record), updatedAt);
    return record;
  }

  async function hydrateRecords(access, store, documents) {
    const records = [];
    const manifest = await deletedManifest(access);
    const deletedAtById = { ...(manifest?.[store] || {}) };
    const deletedIds = Object.keys(deletedAtById);
    for (const document of documents) {
      const recordId = document?._cb?.recordId ?? document?.payload?.id;
      if (document?._cb?.deletedAt) {
        if (recordId && !deletedIds.includes(String(recordId))) deletedIds.push(String(recordId));
        if (recordId) deletedAtById[String(recordId)] = Math.max(
          Number(deletedAtById[String(recordId)] || 0), Number(document._cb.deletedAt || 0));
        continue;
      }
      let record = await remoteFullRecord(access, store, recordId, document);
      if (!record) continue;
      if (access.delegate) {
        if (store === 'settings' && !readableSettingRecord(record, access.permissions)) continue;
        record = projectDelegateRecord(store, record, access.permissions);
      }
      records.push(record);
    }
    return { records, deletedIds, deletedAtById, rowCount: documents.length };
  }

  async function getSnapshot(store, { expectedContext } = {}) {
    assertStore(store);
    const access = await requireAccess(expectedContext);
    if (access.delegate && !canReadStore(store, access.permissions)) {
      return { records: [], deletedIds: [], rowCount: 0, restricted: true, permissions: [...access.permissions] };
    }

    let documents;
    if (access.delegate && store === 'settings') {
      const refs = [recordRef(access.teamId, 'settings', 'main')];
      if (access.permissions.includes('partido') || access.permissions.includes('delegado')) {
        refs.push(recordRef(access.teamId, 'settings', 'live'));
      }
      const snapshots = await Promise.all(refs.map(ref => sdk.getDoc(ref)));
      documents = snapshots.map(snapshotData).filter(Boolean);
      const types = allowedSettingRecordTypes(access.permissions);
      if (types.length) {
        const typed = await sdk.getDocs(sdk.query(
          storeCollection(access.teamId, 'settings'),
          sdk.where('_cb.recordType', 'in', types),
        ));
        documents.push(...snapshotDocs(typed).map(snapshotData).filter(Boolean));
      }
      // A typed query can also return main/live only if recordType was set on
      // them; de-duplicate by record id before hydrating.
      documents = [...new Map(documents.map(doc => [String(doc?._cb?.recordId ?? doc?.payload?.id), doc])).values()];
    } else {
      // Firestore does not reliably return explicit-null fields for == null
      // queries; read the collection and let hydrateRecords drop tombstones.
      const snapshot = await sdk.getDocs(storeCollection(access.teamId, store));
      documents = snapshotDocs(snapshot).map(snapshotData).filter(Boolean);
    }

    const result = await hydrateRecords(access, store, documents);
    if (access.delegate) {
      return { ...result, readOnlyMirror: true, permissions: [...access.permissions] };
    }
    return result;
  }

  function effectiveMutationPayload(payload, queuedAt) {
    const effective = clone(payload);
    effective._fieldUpdatedAt = { ...(effective._fieldUpdatedAt || {}) };
    for (const field of Object.keys(effective)) {
      if (field === '_fieldUpdatedAt' || field === '_recordUpdatedAt') continue;
      if (!effective._fieldUpdatedAt[field]) effective._fieldUpdatedAt[field] = recordUpdatedAt(payload) || Number(queuedAt || 0);
    }
    effective._recordUpdatedAt = Math.max(recordUpdatedAt(effective), Number(queuedAt || 0));
    return effective;
  }
  function mergeMutationPayload(store, effective, remoteFull) {
    if (!remoteFull) return effective;
    const merged = mergeRecordFields(effective, remoteFull);
    if (store === 'players'
      && Number(remoteFull.profileUpdatedAt || 0) > Number(effective.profileUpdatedAt || 0)) {
      for (const field of PLAYER_PROFILE_FIELDS) {
        const fieldTime = Number(effective._fieldUpdatedAt?.[field] || 0);
        if (fieldTime <= Number(remoteFull.profileUpdatedAt || 0)) {
          if (Object.hasOwn(remoteFull, field)) merged[field] = clone(remoteFull[field]);
          else delete merged[field];
        }
      }
    }
    return merged;
  }

  async function shouldApplyMutation(mutation, { expectedContext } = {}) {
    validateMutation(mutation);
    const access = await requireAccess(expectedContext);
    if (access.delegate && !canWriteDelegateMutation(mutation, access.permissions)) return false;
    const [remote, manifest] = await Promise.all([
      sdk.getDoc(recordRef(access.teamId, mutation.store, mutation.recordId)).then(snapshotData),
      deletedManifest(access),
    ]);
    const deletedAt = Number(manifest?.[mutation.store]?.[mutation.recordId] || 0);
    if (mutation.operation === 'delete') {
      return Number(mutation.queuedAt) >= Math.max(documentUpdatedAt(remote), deletedAt);
    }
    if (!remote?.payload) {
      return Math.max(Number(mutation.queuedAt || 0), recordUpdatedAt(mutation.payload)) >= deletedAt;
    }
    const remoteFull = await remoteFullRecord(access, mutation.store, mutation.recordId, remote);
    const effective = effectiveMutationPayload(mutation.payload, mutation.queuedAt);
    const merged = mergeMutationPayload(mutation.store, effective, remoteFull);
    return JSON.stringify(merged) !== JSON.stringify(remoteFull);
  }

  function privateEnvelope(store, recordId, payload, updatedAt) {
    return recordEnvelope({ store, recordId, payload, updatedAt });
  }

  async function upsert(mutation, { expectedContext } = {}) {
    validateMutation(mutation);
    if (mutation.operation !== 'upsert') throw new TypeError('upsert necesita una mutación de escritura.');
    const access = await requireAccess(expectedContext);
    if (access.delegate && !canWriteDelegateMutation(mutation, access.permissions)) {
      throw codedError('Esta operación no está permitida al delegado.', 'CAMPOBASE_PERMISSION_REVOKED');
    }

    const ref = recordRef(access.teamId, mutation.store, mutation.recordId);
    let applied = false;
    await sdk.runTransaction(db, async tx => {
      const remote = snapshotData(await tx.get(ref));
      const manifest = await deletedManifest(access, tx);
      const manifestDeletedAt = Number(manifest?.[mutation.store]?.[mutation.recordId] || 0);
      const mutationUpdatedAt = Math.max(Number(mutation.queuedAt || 0), recordUpdatedAt(mutation.payload));
      if (!remote?.payload && manifestDeletedAt && mutationUpdatedAt < manifestDeletedAt) {
        applied = false;
        return;
      }
      const remoteFull = await remoteFullRecord(access, mutation.store, mutation.recordId, remote, tx);
      // Field-level merge inside the transaction: fields edited on this
      // device win by their timestamps; newer fields from the other device
      // already in Firestore are preserved.
      const effective = effectiveMutationPayload(mutation.payload, mutation.queuedAt);
      let payload = mergeMutationPayload(mutation.store, effective, remoteFull);
      if (remoteFull && JSON.stringify(payload) === JSON.stringify(remoteFull)) {
        applied = false;
        return;
      }
      const writeUpdatedAt = Math.max(mutationUpdatedAt, recordUpdatedAt(payload), documentUpdatedAt(remote));
      payload._recordUpdatedAt = writeUpdatedAt;

      if (access.delegate && mutation.store === 'settings' && mutation.recordId === 'live') {
        const remoteMatchId = remote?.payload?.timer?.matchId;
        const localMatchId = payload?.timer?.matchId;
        if (!remote || !localMatchId || remoteMatchId !== localMatchId) {
          throw codedError('El entrenador debe activar este partido.', 'CAMPOBASE_PERMISSION_REVOKED');
        }
      }

      if (mutation.store === 'players') {
        const split = splitPlayerRecord(payload);
        const publicDoc = recordEnvelope({
          store: 'players', recordId: mutation.recordId, payload: split.publicRecord, updatedAt: writeUpdatedAt,
        });
        const profileDoc = privateEnvelope('players', mutation.recordId, split.privateProfile, mutation.queuedAt);
        const photoDoc = privateEnvelope('players', mutation.recordId, split.photo, mutation.queuedAt);
        assertDocumentSize(publicDoc, `Jugador ${mutation.recordId}`);
        assertDocumentSize(profileDoc, `Datos privados del jugador ${mutation.recordId}`);
        assertDocumentSize(photoDoc, `Foto del jugador ${mutation.recordId}`);
        tx.set(ref, publicDoc);
        tx.set(playerPrivateRef(access.teamId, mutation.recordId), profileDoc);
        tx.set(playerPhotoRef(access.teamId, mutation.recordId), photoDoc);
      } else if (mutation.store === 'settings' && mutation.recordId === 'main' && !access.delegate) {
        const split = splitMainSettings(payload, payload.delegatePermissions ?? access.permissions);
        const publicDoc = recordEnvelope({
          store: 'settings', recordId: 'main', payload: split.publicRecord, updatedAt: writeUpdatedAt,
        });
        assertDocumentSize(publicDoc, 'Ajustes principales');
        tx.set(ref, publicDoc);
        if (Object.keys(split.security).length) {
          const securityDoc = privateEnvelope('settings', 'security', split.security, mutation.queuedAt);
          assertDocumentSize(securityDoc, 'Seguridad del equipo');
          tx.set(teamPrivateRef(access.teamId, 'security'), securityDoc);
        }
        if (Object.keys(split.owner).length) {
          const ownerDoc = privateEnvelope('settings', 'mainOwner', split.owner, mutation.queuedAt);
          assertDocumentSize(ownerDoc, 'Datos privados de ajustes');
          tx.set(teamPrivateRef(access.teamId, 'mainOwner'), ownerDoc);
        }
        if (Array.isArray(payload.delegatePermissions)
          && JSON.stringify(payload.delegatePermissions) === JSON.stringify(mutation.payload.delegatePermissions)) {
          // Permissions live on the team document because Security Rules can
          // authorize from there without trusting a client-writable settings
          // projection. tx.update is part of the injected SDK surface in the
          // browser bootstrap; fall back to a merge set in fakes/older SDKs.
          const permissions = normalizePermissions(payload.delegatePermissions);
          if (typeof tx.update === 'function') tx.update(teamRef(access.teamId), { delegatePermissions: permissions });
          else tx.set(teamRef(access.teamId), { delegatePermissions: permissions }, { merge: true });
          access.permissions = permissions;
        }
      } else {
        const document = recordEnvelope({
          store: mutation.store, recordId: mutation.recordId, payload, updatedAt: writeUpdatedAt,
        });
        assertDocumentSize(document, `Registro ${mutation.store}/${mutation.recordId}`);
        tx.set(ref, document);
      }
      if (manifestDeletedAt) {
        const nextManifest = clone(manifest);
        delete nextManifest[mutation.store][mutation.recordId];
        tx.set(deletedManifestRef(access.teamId), {
          payload: nextManifest,
          _cb: { schemaVersion: 1, store: 'settings', recordId: 'deleted', recordType: 'deletedManifest', updatedAt: writeUpdatedAt, deletedAt: null },
        });
        deletedManifestCache = null;
      }
      applied = true;
    });
    return { applied };
  }

  async function remove(mutation, { expectedContext } = {}) {
    validateMutation(mutation);
    if (mutation.operation !== 'delete') throw new TypeError('remove necesita una mutación de borrado.');
    const access = await requireAccess(expectedContext);
    if (access.delegate) {
      throw codedError('El delegado no puede borrar registros.', 'CAMPOBASE_PERMISSION_REVOKED');
    }
    const ref = recordRef(access.teamId, mutation.store, mutation.recordId);
    let applied = false;
    await sdk.runTransaction(db, async tx => {
      const remote = snapshotData(await tx.get(ref));
      if (remote && Number(mutation.queuedAt) < documentUpdatedAt(remote)) return;
      tx.set(ref, recordEnvelope({
        store: mutation.store,
        recordId: mutation.recordId,
        payload: null,
        updatedAt: mutation.queuedAt,
        deletedAt: mutation.queuedAt,
      }));
      if (mutation.store === 'players') {
        for (const privateRef of [
          playerPrivateRef(access.teamId, mutation.recordId),
          playerPhotoRef(access.teamId, mutation.recordId),
        ]) {
          tx.set(privateRef, recordEnvelope({
            store: 'players', recordId: mutation.recordId, payload: null,
            updatedAt: mutation.queuedAt, deletedAt: mutation.queuedAt,
          }));
        }
      }
      const manifest = await deletedManifest(access, tx);
      const nextManifest = clone(manifest);
      nextManifest[mutation.store] ??= {};
      nextManifest[mutation.store][mutation.recordId] = Number(mutation.queuedAt);
      tx.set(deletedManifestRef(access.teamId), {
        payload: nextManifest,
        _cb: { schemaVersion: 1, store: 'settings', recordId: 'deleted', recordType: 'deletedManifest', updatedAt: Number(mutation.queuedAt), deletedAt: null },
      });
      deletedManifestCache = null;
      applied = true;
    });
    return { applied };
  }

  async function stopRealtimeChanges() {
    const current = unsubscribers;
    unsubscribers = [];
    subscriptionKey = '';
    changeHandler = null;
    statusHandler = null;
    for (const unsubscribe of current) {
      try { unsubscribe?.(); } catch { /* already closed */ }
    }
  }

  async function subscribeToChanges(onChange, onStatus) {
    if (typeof onChange !== 'function') throw new TypeError('La sincronización en tiempo real necesita un manejador de cambios.');
    const access = await requireAccess();
    const key = JSON.stringify([access.userId, access.teamId, access.role, access.permissions]);
    if (unsubscribers.length && subscriptionKey === key) {
      changeHandler = onChange;
      statusHandler = typeof onStatus === 'function' ? onStatus : null;
      return { ownerUserId: access.ownerUserId, reused: true };
    }
    await stopRealtimeChanges();
    changeHandler = onChange;
    statusHandler = typeof onStatus === 'function' ? onStatus : null;
    subscriptionKey = key;

    const emit = (store, change) => {
      if (subscriptionKey !== key) return;
      const doc = change?.doc;
      changeHandler?.({
        table: store,
        eventType: change?.type ?? '',
        id: doc?.id ?? snapshotData(doc)?._cb?.recordId ?? null,
      });
    };
    const onError = error => {
      if (subscriptionKey !== key) return;
      statusHandler?.('CHANNEL_ERROR', error);
    };
    const listen = (store, target) => {
      const unsubscribe = sdk.onSnapshot(target, snapshot => {
        statusHandler?.('SUBSCRIBED', null);
        const changes = typeof snapshot.docChanges === 'function' ? snapshot.docChanges() : [];
        if (!changes.length) {
          // Initial snapshot: db.js performs its own snapshot reconciliation;
          // still notify once so a foreground resume can schedule a sync.
          changeHandler?.({ table: store, eventType: 'INITIAL', id: null });
          return;
        }
        for (const change of changes) emit(store, change);
      }, onError);
      unsubscribers.push(unsubscribe);
    };

    for (const store of STORES) {
      if (access.delegate && !canReadStore(store, access.permissions)) continue;
      if (access.delegate && store === 'settings') {
        listen(store, recordRef(access.teamId, 'settings', 'main'));
        if (access.permissions.includes('partido') || access.permissions.includes('delegado')) {
          listen(store, recordRef(access.teamId, 'settings', 'live'));
        }
        const types = allowedSettingRecordTypes(access.permissions);
        if (types.length) {
          listen(store, sdk.query(
            storeCollection(access.teamId, 'settings'),
            sdk.where('_cb.recordType', 'in', types),
          ));
        }
      } else {
        listen(store, storeCollection(access.teamId, store));
      }
    }
    return { ownerUserId: access.ownerUserId, reused: false };
  }

  async function uploadVideo(path, file, { expectedContext } = {}) {
    const access = await requireAccess(expectedContext);
    if (access.delegate) throw new Error('Solo el entrenador puede cambiar los vídeos.');
    if (!videoGateway?.upload) {
      throw codedError(
        'Firebase Spark no incluye Cloud Storage. Los vídeos subidos necesitan el gateway gratuito de Cloudflare Worker + R2; el catálogo de GitHub Releases no se ve afectado.',
        'CAMPOBASE_VIDEO_BACKEND_REQUIRED',
      );
    }
    return videoGateway.upload(path, file, { access: publicAccess(access) });
  }

  async function removeVideo(path, { expectedContext } = {}) {
    const access = await requireAccess(expectedContext);
    if (access.delegate) throw new Error('Solo el entrenador puede cambiar los vídeos.');
    if (!videoGateway?.remove) {
      throw codedError(
        'Firebase Spark no incluye Cloud Storage. Los vídeos subidos necesitan el gateway gratuito de Cloudflare Worker + R2.',
        'CAMPOBASE_VIDEO_BACKEND_REQUIRED',
      );
    }
    return videoGateway.remove(path, { access: publicAccess(access) });
  }

  return {
    prepare,
    shouldApplyMutation,
    getSnapshot,
    upsert,
    remove,
    subscribeToChanges,
    stopRealtimeChanges,
    uploadVideo,
    removeVideo,
  };
}
