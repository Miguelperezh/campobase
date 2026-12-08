// Pure CampoBase -> Firestore model. No Firebase SDK, network, or credentials.
// Firestore documents keep the original record under `payload` so unknown
// fields survive migration. Sensitive fields are projected to private docs.

export const STORES = Object.freeze(['players', 'callups', 'matches', 'trainings', 'settings']);
export const SUPABASE_TABLE_TO_STORE = Object.freeze({
  jugadores: 'players',
  convocatorias: 'callups',
  partidos: 'matches',
  asistencias: 'trainings',
  configuracion: 'settings',
});
export const STORE_TO_SUPABASE_TABLE = Object.freeze(Object.fromEntries(
  Object.entries(SUPABASE_TABLE_TO_STORE).map(([table, store]) => [store, table]),
));

export const PLAYER_PRIVATE_FIELDS = Object.freeze([
  'fatherName', 'fatherPhone', 'motherName', 'motherPhone', 'notes',
]);
export const PLAYER_PROFILE_FIELDS = Object.freeze([
  'name', 'number', 'positions', 'foot', 'notes',
  'fatherName', 'fatherPhone', 'motherName', 'motherPhone',
  'photo', 'createdAt', 'profileUpdatedAt',
]);
export const MAIN_SECRET_FIELDS = Object.freeze([
  'pinSalt', 'ownerPinHash', 'delegatePinHash', 'demoPinSalt', 'demoPinHash',
]);
export const MAIN_OWNER_FIELDS = Object.freeze(['staff', 'staffPins']);
export const MAIN_NEVER_STORE_FIELDS = Object.freeze(['delegatePin', 'saasUserId']);
export const FIRESTORE_DOCUMENT_LIMIT_BYTES = 1_048_576;
// Leave room for Firestore field/index overhead; the importer reports exact
// JSON size and this adapter refuses writes that are predictably too large.
export const SAFE_DOCUMENT_BYTES = 950_000;

const MATCH_VIEWS = Object.freeze(['partido', 'delegado', 'convocatorias', 'preparacion', 'calendario', 'hoy', 'modo-campo']);
const TRAINING_VIEWS = Object.freeze(['sesiones', 'asistencia', 'hoy', 'modo-campo']);
const clone = value => value === undefined ? undefined : structuredClone(value);
const has = (object, key) => Object.hasOwn(object ?? {}, key);

// The Firebase Auth UID authorizes requests. Only a proven owner PIN
// identity can use the original owner's IndexedDB namespace.
export function firebaseTeamPrincipal(user, profile, teamId, team) {
  const role = team?.memberRoles?.[user?.uid];
  const ownerUserId = team?.ownerUid;
  if (!user?.uid || !teamId || !ownerUserId || !['owner', 'coach', 'delegate'].includes(role)) return null;
  if (role === 'owner' && user.uid !== ownerUserId && profile?.pinOwnerUid !== ownerUserId) return null;
  return { authUid: user.uid, userId: role === 'owner' ? ownerUserId : user.uid, teamId, ownerUserId, role };
}

export function assertStore(store) {
  if (!STORES.includes(store)) throw new TypeError(`Almacén no sincronizable: ${store}`);
  return store;
}

export function normalizePermissions(permissions) {
  return [...new Set((Array.isArray(permissions) ? permissions : [])
    .filter(value => typeof value === 'string' && value.trim())
    .map(value => value.trim()))];
}

export function canReadStore(store, permissions = []) {
  const perms = normalizePermissions(permissions);
  const any = views => views.some(view => perms.includes(view));
  if (store === 'settings') return true;
  if (store === 'players') return any(['plantilla', 'asistencia', ...MATCH_VIEWS]);
  if (store === 'matches' || store === 'callups') return any(MATCH_VIEWS);
  if (store === 'trainings') return any(TRAINING_VIEWS);
  return false;
}

export function readableSettingRecord(record, permissions = []) {
  const perms = normalizePermissions(permissions);
  const any = views => views.some(view => perms.includes(view));
  if (!record || typeof record !== 'object') return false;
  if (record.id === 'main') return true;
  if (record.id === 'live') return any(['partido', 'delegado']);
  if (record.recordType === 'calendarRest') return perms.includes('calendario');
  if (record.recordType === 'preparacion') return any(['preparacion', 'partido', 'delegado', 'convocatorias']);
  if (['exercise', 'exerciseVideo'].includes(record.recordType)) return any(['ejercicios', 'sesiones', 'modo-campo']);
  if (record.recordType === 'trainingSession') return any(TRAINING_VIEWS);
  if (record.recordType === 'staffMember') return perms.includes('cuerpo-tecnico');
  if (record.recordType === 'tactic') return any(['tacticas', 'preparacion', 'partido', 'delegado']);
  return false;
}

export function allowedSettingRecordTypes(permissions = []) {
  const candidates = ['calendarRest', 'preparacion', 'exercise', 'exerciseVideo', 'trainingSession', 'staffMember', 'tactic'];
  return candidates.filter(recordType => readableSettingRecord({ id: '__probe__', recordType }, permissions));
}

export function canWriteDelegateMutation(mutation, permissions = []) {
  const perms = normalizePermissions(permissions);
  if (!mutation || mutation.operation !== 'upsert') return false;
  if (mutation.store === 'settings') {
    return mutation.recordId === 'live' && mutation.payload?.id === 'live'
      && (perms.includes('partido') || perms.includes('delegado'));
  }
  return mutation.store === 'trainings' && perms.includes('asistencia')
    && mutation.payload?.id === mutation.recordId;
}

export function estimateJsonBytes(value) {
  return new TextEncoder().encode(JSON.stringify(value) ?? 'null').byteLength;
}

export function assertDocumentSize(document, label = 'documento') {
  const bytes = estimateJsonBytes(document);
  if (bytes > SAFE_DOCUMENT_BYTES) {
    const error = new Error(`${label} ocupa ${bytes} bytes y no cabe con seguridad en un documento Firestore de 1 MiB. El cambio queda en la cola local.`);
    error.code = 'CAMPOBASE_DOCUMENT_TOO_LARGE';
    error.bytes = bytes;
    throw error;
  }
  return bytes;
}

function pick(record, fields) {
  const result = {};
  for (const field of fields) if (has(record, field)) result[field] = clone(record[field]);
  return result;
}

function omit(record, fields) {
  const result = clone(record ?? {});
  for (const field of fields) delete result[field];
  return result;
}

export function splitPlayerRecord(record) {
  const source = clone(record ?? {});
  const privateProfile = pick(source, PLAYER_PRIVATE_FIELDS);
  const photo = has(source, 'photo') ? { photo: clone(source.photo) } : {};
  const publicRecord = omit(source, [...PLAYER_PRIVATE_FIELDS, 'photo']);
  return { publicRecord, privateProfile, photo };
}

export function mergePlayerRecord(publicRecord, privateProfile = null, photo = null) {
  if (!publicRecord) return null;
  return {
    ...clone(publicRecord),
    ...(privateProfile ? clone(privateProfile) : {}),
    ...(photo ? clone(photo) : {}),
  };
}

export function splitMainSettings(record, permissions = null) {
  const source = clone(record ?? {});
  const security = pick(source, MAIN_SECRET_FIELDS);
  const owner = pick(source, MAIN_OWNER_FIELDS);
  const publicRecord = omit(source, [
    ...MAIN_SECRET_FIELDS,
    ...MAIN_OWNER_FIELDS,
    ...MAIN_NEVER_STORE_FIELDS,
  ]);
  if (permissions !== null) publicRecord.delegatePermissions = normalizePermissions(permissions);
  return {
    publicRecord,
    security,
    owner,
    droppedPlaintextPin: has(source, 'delegatePin'),
  };
}

export function mergeMainSettings(publicRecord, owner = null) {
  if (!publicRecord) return null;
  // Secrets are deliberately not returned to the client. sync-core preserves
  // locally known PIN hashes when merging this public projection.
  return { ...clone(publicRecord), ...(owner ? clone(owner) : {}) };
}

export function recordEnvelope({ store, recordId, payload, updatedAt, deletedAt = null, contentHash = null }) {
  assertStore(store);
  const deleted = deletedAt !== null && deletedAt !== undefined;
  return {
    payload: deleted ? null : clone(payload),
    _cb: {
      schemaVersion: 1,
      store,
      recordId: String(recordId),
      recordType: deleted ? null : (payload?.recordType ?? null),
      updatedAt: Number(updatedAt || 0),
      deletedAt: deleted ? Number(deletedAt) : null,
      ...(contentHash ? { contentHash } : {}),
    },
  };
}

export function unwrapRecordDocument(document) {
  if (!document || typeof document !== 'object') return null;
  if (!has(document, 'payload') || !document._cb) return clone(document); // tolerate hand-seeded docs in tests/tools
  if (document._cb.deletedAt) return null;
  return clone(document.payload);
}

export function documentUpdatedAt(document) {
  return Number(document?._cb?.updatedAt || document?._cb?.deletedAt || 0);
}

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Node fallback without making this browser module depend on node:crypto at
  // parse time. Importers running in Node normally pass their own hash too.
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}

export function validateMutation(mutation) {
  if (!mutation || typeof mutation !== 'object') throw new TypeError('Mutación no válida.');
  assertStore(mutation.store);
  if (!['upsert', 'delete'].includes(mutation.operation)) throw new TypeError('Operación no válida.');
  if (typeof mutation.recordId !== 'string' || !mutation.recordId || mutation.recordId.includes('/')) {
    throw new TypeError('Identificador de registro no válido para Firestore.');
  }
  if (!Number.isSafeInteger(Number(mutation.queuedAt)) || Number(mutation.queuedAt) < 0) {
    throw new TypeError('Marca temporal de mutación no válida.');
  }
  if (mutation.operation === 'upsert' && mutation.payload?.id !== mutation.recordId) {
    throw new TypeError('El payload no coincide con el identificador de la mutación.');
  }
  return mutation;
}

export function projectDelegateRecord(store, record, permissions = []) {
  if (!record) return null;
  if (store === 'players' && !normalizePermissions(permissions).includes('plantilla')) {
    return omit(record, PLAYER_PRIVATE_FIELDS);
  }
  if (store === 'settings' && record.id === 'main') {
    return splitMainSettings(record, permissions).publicRecord;
  }
  return clone(record);
}

// --- Divergence merge (mobile vs computer) ---
// Records carry _recordUpdatedAt and _fieldUpdatedAt inside the payload so
// two devices that edited different fields of the same record merge instead
// of the last snapshot overwriting the other device. A field present in
// _fieldUpdatedAt but absent from the record is a field deletion tombstone.
const MERGE_META_FIELDS = new Set(['_recordUpdatedAt', '_fieldUpdatedAt']);
const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function recordUpdatedAt(record) {
  return Math.max(
    Number(record?._recordUpdatedAt || 0),
    Number(record?.updatedAt || 0),
    Number(record?.profileUpdatedAt || 0),
  );
}
function fieldUpdatedAt(record, field) {
  const stamped = Number(record?._fieldUpdatedAt?.[field] || 0);
  return stamped || recordUpdatedAt(record);
}

export function stampRecordForWrite(currentRecord, incomingRecord, at = Date.now()) {
  const current = currentRecord && typeof currentRecord === 'object' ? currentRecord : null;
  const incoming = clone(incomingRecord ?? {});
  const existingStamp = Math.max(recordUpdatedAt(current), recordUpdatedAt(incoming));
  let stamp = Math.max(Number(at || 0), existingStamp);
  const fieldTimes = { ...(current?._fieldUpdatedAt || {}), ...(incoming._fieldUpdatedAt || {}) };
  const fields = new Set([
    ...Object.keys(current || {}),
    ...Object.keys(incoming),
  ].filter(field => !MERGE_META_FIELDS.has(field)));
  const anyChange = !current || [...fields].some(field => {
    const had = Object.hasOwn(current, field);
    const has = Object.hasOwn(incoming, field);
    return had !== has || (has && !sameValue(current[field], incoming[field]));
  });
  if (anyChange && stamp <= existingStamp) stamp = existingStamp + 1;
  for (const field of fields) {
    const had = current ? Object.hasOwn(current, field) : false;
    const has = Object.hasOwn(incoming, field);
    if (!current || had !== has || (has && !sameValue(current[field], incoming[field]))) {
      fieldTimes[field] = stamp;
    } else if (!fieldTimes[field]) {
      fieldTimes[field] = fieldUpdatedAt(current, field) || stamp;
    }
  }
  incoming._fieldUpdatedAt = fieldTimes;
  incoming._recordUpdatedAt = stamp;
  if (Object.hasOwn(incoming, 'updatedAt')) incoming.updatedAt = Math.max(Number(incoming.updatedAt || 0), stamp);
  return incoming;
}

export function mergeRecordFields(localRecord, cloudRecord) {
  if (!localRecord) return clone(cloudRecord);
  if (!cloudRecord) return clone(localRecord);
  const merged = {};
  const fieldTimes = {};
  const fields = new Set([
    ...Object.keys(localRecord),
    ...Object.keys(cloudRecord),
    ...Object.keys(localRecord._fieldUpdatedAt || {}),
    ...Object.keys(cloudRecord._fieldUpdatedAt || {}),
  ].filter(field => !MERGE_META_FIELDS.has(field)));
  for (const field of fields) {
    const localHas = Object.hasOwn(localRecord, field);
    const cloudHas = Object.hasOwn(cloudRecord, field);
    const localTime = fieldUpdatedAt(localRecord, field);
    const cloudTime = fieldUpdatedAt(cloudRecord, field);
    fieldTimes[field] = Math.max(localTime, cloudTime);
    if (localHas && cloudHas) {
      // Tie: cloud is authoritative (same edit seen from both sides).
      merged[field] = clone(localTime > cloudTime ? localRecord[field] : cloudRecord[field]);
    } else if (localHas) {
      // Preserve a local-only field unless the cloud side deleted it later.
      if (!(cloudTime > localTime && cloudRecord._fieldUpdatedAt?.[field])) {
        merged[field] = clone(localRecord[field]);
      }
    } else if (cloudHas) {
      if (!(localTime > cloudTime && localRecord._fieldUpdatedAt?.[field])) {
        merged[field] = clone(cloudRecord[field]);
      }
    }
  }
  merged._fieldUpdatedAt = fieldTimes;
  merged._recordUpdatedAt = Math.max(recordUpdatedAt(localRecord), recordUpdatedAt(cloudRecord));
  if (Object.hasOwn(merged, 'updatedAt')) {
    merged.updatedAt = Math.max(Number(localRecord.updatedAt || 0), Number(cloudRecord.updatedAt || 0), merged._recordUpdatedAt);
  }
  if (Object.hasOwn(merged, 'profileUpdatedAt')) {
    merged.profileUpdatedAt = Math.max(Number(localRecord.profileUpdatedAt || 0), Number(cloudRecord.profileUpdatedAt || 0));
  }
  if (!localRecord._fieldUpdatedAt && !cloudRecord._fieldUpdatedAt
    && !localRecord._recordUpdatedAt && !cloudRecord._recordUpdatedAt) {
    delete merged._fieldUpdatedAt;
    delete merged._recordUpdatedAt;
  }
  return merged;
}
