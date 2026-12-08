// Local-only PIN lock. This never authenticates against Firebase and never
// leaves the device: it only re-locks an already signed-in session on this
// browser. Remote PIN login on a new device requires the trusted Worker.
//
// Storage: PBKDF2-HMAC-SHA-256 (210k iterations, random 16-byte salt) in
// localStorage, keyed by Firebase uid. Failed attempts back off locally.

const PREFIX = 'campobase.localPin.v1.';
const ITERATIONS = 210_000;

function storage() {
  try { return globalThis.localStorage; } catch { return null; }
}
function key(uid) { return `${PREFIX}${uid}`; }
function toBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
function fromBase64(text) {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}
async function derive(pin, salt, iterations = ITERATIONS) {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256,
  );
  return new Uint8Array(bits);
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
export function assertPinFormat(pin) {
  if (!/^\d{4,8}$/.test(String(pin || '').trim())) {
    throw new Error('El PIN debe tener entre 4 y 8 cifras.');
  }
  return String(pin).trim();
}
export function hasLocalPin(uid) {
  return Boolean(uid && storage()?.getItem(key(uid)));
}
export async function setLocalPin(uid, pin) {
  if (!uid) throw new TypeError('Falta el usuario para guardar el PIN local.');
  const clean = assertPinFormat(pin);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(clean, salt);
  storage()?.setItem(key(uid), JSON.stringify({
    v: 1, iterations: ITERATIONS, salt: toBase64(salt), hash: toBase64(hash),
    failures: 0, lockedUntil: 0,
  }));
  return true;
}
export function clearLocalPin(uid) {
  storage()?.removeItem(key(uid));
}
export async function verifyLocalPin(uid, pin, now = Date.now()) {
  const clean = assertPinFormat(pin);
  const store = storage();
  const raw = store?.getItem(key(uid));
  if (!raw) {
    const error = new Error('Este dispositivo no tiene PIN local. Entra con correo y contraseña.');
    error.code = 'CAMPOBASE_LOCAL_PIN_NOT_SET';
    throw error;
  }
  const record = JSON.parse(raw);
  if (record.lockedUntil && record.lockedUntil > now) {
    const seconds = Math.ceil((record.lockedUntil - now) / 1000);
    const error = new Error(`Demasiados intentos. Espera ${seconds} s.`);
    error.code = 'CAMPOBASE_LOCAL_PIN_LOCKED';
    throw error;
  }
  const candidate = await derive(clean, fromBase64(record.salt), record.iterations || ITERATIONS);
  const ok = constantTimeEqual(candidate, fromBase64(record.hash));
  if (!ok) {
    record.failures = Number(record.failures || 0) + 1;
    // 30s, 60s, 120s... capped at 15 minutes, from the 3rd failure.
    if (record.failures >= 3) {
      record.lockedUntil = now + Math.min(900, 30 * 2 ** (record.failures - 3)) * 1000;
    }
    store?.setItem(key(uid), JSON.stringify(record));
    const error = new Error('PIN incorrecto.');
    error.code = 'CAMPOBASE_LOCAL_PIN_INVALID';
    throw error;
  }
  record.failures = 0;
  record.lockedUntil = 0;
  store?.setItem(key(uid), JSON.stringify(record));
  return true;
}
