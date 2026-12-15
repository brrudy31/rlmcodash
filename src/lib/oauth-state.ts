import { signPayload, verifyPayload } from '@/lib/auth';

export const OAUTH_NONCE_COOKIE = 'gcal_oauth_nonce';
const MAX_AGE_MS = 10 * 60 * 1000;

function toBase64url(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function fromBase64url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? 0 : 4 - (padded.length % 4);
  return atob(padded + '='.repeat(pad));
}

/** Signed state plus the nonce that must come back in the browser cookie. */
export async function createOAuthState(userId: number): Promise<{ state: string; nonce: string }> {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const exp = Date.now() + MAX_AGE_MS;
  const payload = `${userId}.${nonce}.${exp}`;
  const sig = await signPayload(payload);
  return { state: toBase64url(`${payload}.${sig}`), nonce };
}

/** Returns the user id only when the signature, expiry, and cookie nonce all match. */
export async function readOAuthState(state: string, nonceCookie: string | undefined): Promise<number | null> {
  try {
    const decoded = fromBase64url(state);
    const dot = decoded.lastIndexOf('.');
    if (dot === -1) return null;
    const payload = decoded.slice(0, dot);
    const sig = decoded.slice(dot + 1);
    if (!(await verifyPayload(payload, sig))) return null;
    const [userIdStr, nonce, expStr] = payload.split('.');
    if (!userIdStr || !nonce || !expStr) return null;
    if (!nonceCookie || nonceCookie !== nonce) return null;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;
    const userId = Number(userIdStr);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    return userId;
  } catch {
    return null;
  }
}
