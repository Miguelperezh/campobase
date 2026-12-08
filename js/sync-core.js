import { mergeRecordFields, recordUpdatedAt, stampRecordForWrite } from './firebase-model.js';

export { recordUpdatedAt, stampRecordForWrite };

export const CLOUD_TABLES = Object.freeze({
  players: 'jugadores',
  callups: 'convocatorias',
  matches: 'partidos',
  trainings: 'asistencias',
  settings: 'configuracion',
});

function assertStore(store) {
  if (!Object.hasOwn(CLOUD_TABLES, store)) {
    throw new TypeError('El almacén no es sincronizable.');
  }
}

export function sanitizeRecordForCloud(store, record) {
  assertStore(store);
  return structuredClone(record);
}

export function mergeLocalRecordForWrite(store, currentRecord, incomingRecord) {
  assertStore(store);
  if (!currentRecord || store !== 'players') return structuredClone(incomingRecord);
  // Una escritura parcial de una ficha nunca debe borrar campos ya guardados.
  // Los campos enviados explícitamente (incluidos '', [] o null) sí prevalecen,
  // para que una edición intencionada siga pudiendo vaciarlos.
  return { ...structuredClone(currentRecord), ...structuredClone(incomingRecord) };
}

export function mergeCloudRecord(store, localRecord, cloudRecord) {
  assertStore(store);
  if (!localRecord) return structuredClone(cloudRecord);
  // Per-field merge: a newer local field (e.g. staff photo changed on the
  // computer) survives a snapshot that is newer in other fields (mobile).
  let merged = mergeRecordFields(localRecord, cloudRecord);
  if (store === 'settings' && cloudRecord.id === 'main') {
    // PIN secrets are local-only projections; never let a snapshot erase them.
    for (const field of ['pinSalt', 'ownerPinHash', 'delegatePinHash', 'demoPinSalt', 'demoPinHash', 'delegatePin']) {
      if (localRecord[field] !== undefined) merged[field] = structuredClone(localRecord[field]);
    }
    // Permissions from a downloaded snapshot are authoritative. Pending owner
    // changes are flushed before this merge; do not resurrect revocations.
    if (Array.isArray(cloudRecord.delegatePermissions)) {
      merged.delegatePermissions = structuredClone(cloudRecord.delegatePermissions);
    } else if (Array.isArray(localRecord.delegatePermissions)) {
      merged.delegatePermissions = structuredClone(localRecord.delegatePermissions);
    }
    for (const field of ['theme', 'sem', 'presets', 'matchPreset']) {
      if (Object.hasOwn(cloudRecord, field)) merged[field] = structuredClone(cloudRecord[field]);
    }
    if (!cloudRecord.setPieces && localRecord.setPieces) merged.setPieces = structuredClone(localRecord.setPieces);
    if (localRecord.saasUserId && !merged.saasUserId) merged.saasUserId = localRecord.saasUserId;
  }
  return merged;
}

export function reconcileCloudSnapshot(store, localRecords, cloudRecords, pendingMutations = [], deletedIds = [], deletedAtById = {}) {
  assertStore(store);
  const remoteDeleteIds = new Set(deletedIds);
  const localById = new Map(localRecords.map((record) => [record.id, record]));
  const reconciled = new Map(cloudRecords.map((record) => [
    record.id,
    mergeCloudRecord(store, localById.get(record.id), record),
  ]));
  const pendingForStore = pendingMutations.filter((mutation) => mutation.store === store);

  for (const mutation of pendingForStore) {
    const current = reconciled.get(mutation.recordId);
    if (mutation.operation === 'delete') {
      // A delete older than a newer cloud edit must not erase that edit.
      if (!current || Number(mutation.queuedAt || 0) >= recordUpdatedAt(current)) {
        reconciled.delete(mutation.recordId);
      }
    } else {
      if (!current) {
        const deletedAt = Number(deletedAtById?.[mutation.recordId] || 0);
        if (remoteDeleteIds.has(mutation.recordId) && deletedAt && Number(mutation.queuedAt || 0) <= deletedAt) continue;
        reconciled.set(mutation.recordId, structuredClone(mutation.payload));
      } else {
        const pending = structuredClone(mutation.payload);
        pending._fieldUpdatedAt = { ...(pending._fieldUpdatedAt || {}) };
        for (const field of Object.keys(pending)) {
          if (field === '_fieldUpdatedAt' || field === '_recordUpdatedAt') continue;
          if (!pending._fieldUpdatedAt[field]) {
            pending._fieldUpdatedAt[field] = recordUpdatedAt(pending) || Number(mutation.queuedAt || 0);
          }
        }
        pending._recordUpdatedAt = Math.max(recordUpdatedAt(pending), Number(mutation.queuedAt || 0));
        const mergedPending = mergeCloudRecord(store, current, pending);
        if (!mutation.payload._fieldUpdatedAt && !current._fieldUpdatedAt
          && !mutation.payload._recordUpdatedAt && !current._recordUpdatedAt) {
          delete mergedPending._fieldUpdatedAt;
          delete mergedPending._recordUpdatedAt;
        }
        reconciled.set(mutation.recordId, mergedPending);
      }
    }
  }

  const pendingDeleteIds = new Set(
    pendingForStore.filter((m) => m.operation === 'delete').map((m) => m.recordId)
  );

  for (const [id, localRecord] of localById.entries()) {
    if (reconciled.has(id) || pendingDeleteIds.has(id)) continue;
    // A record with no pending upsert cannot override a remote deletion.
    if (!remoteDeleteIds.has(id)) {
      reconciled.set(id, structuredClone(localRecord));
    }
  }

  const mainDeletePending = pendingDeleteIds.has('main');
  const localMain = localById.get('main');
  if (store === 'settings' && localMain && !reconciled.has('main') && !mainDeletePending && !remoteDeleteIds.has('main')) {
    reconciled.set('main', structuredClone(localMain));
  }
  return [...reconciled.values()];
}

export function buildMutation(store, operation, recordOrId, queuedAt = Date.now()) {
  assertStore(store);
  if (!['upsert', 'delete'].includes(operation)) throw new TypeError('La operación de sincronización no es válida.');
  const recordId = operation === 'delete' ? recordOrId : recordOrId?.id;
  if (!recordId) throw new TypeError('La mutación necesita un identificador.');
  return {
    id: `${store}:${recordId}`,
    store,
    operation,
    recordId,
    payload: operation === 'upsert' ? sanitizeRecordForCloud(store, recordOrId) : null,
    queuedAt,
  };
}
