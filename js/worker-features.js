// Safe stubs for features that need the trusted free Worker. They throw a
// coded, user-readable error instead of calling Supabase Edge Functions or
// pretending to succeed. Main team/sync flows never import these paths.

import { CAMPOBASE_FEATURES, workerRequiredError } from './firebase-config.js';

export { CAMPOBASE_FEATURES };

export async function startStripeCheckout() { throw workerRequiredError('pagar con Stripe'); }
export async function cancelSubscriptionAtPeriodEnd() { throw workerRequiredError('cancelar la suscripción'); }
export async function redeemPromoCode() { throw workerRequiredError('canjear un código promocional'); }
export async function createPromoCode() { throw workerRequiredError('crear códigos promocionales'); }
export async function inviteDelegateByEmail() { throw workerRequiredError('invitar al delegado'); }
export async function uploadExerciseVideo() { throw workerRequiredError('subir vídeos'); }

// Access state comes from the team document (importer/Worker-written).
export function isAccessActive(context, now = Date.now()) {
  if (!context) return false;
  if (!['active', 'trial', 'gift_free'].includes(context.accessState)) return false;
  return context.accessUntilMs === null || context.accessUntilMs === undefined
    || Number(context.accessUntilMs) > now;
}
