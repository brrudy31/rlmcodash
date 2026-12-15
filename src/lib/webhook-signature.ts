import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Verify a Resend (Svix) webhook signature.
 * RESEND_WEBHOOK_SECRET is the signing secret from the Resend webhook endpoint (whsec_...).
 * Returns 'skipped' when that env var is unset so open tracking still works.
 */
export function verifyResendWebhook(
  payload: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null }
): 'ok' | 'skipped' | 'invalid' {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return 'skipped';
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return 'invalid';

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return 'invalid';
  const ageSec = Math.abs(Date.now() / 1000 - ts);
  if (ageSec > 5 * 60) return 'invalid';

  const keyPart = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  let key: Buffer;
  try {
    key = Buffer.from(keyPart, 'base64');
  } catch {
    return 'invalid';
  }
  if (key.length === 0) return 'invalid';

  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest('base64');
  const expectedBuf = Buffer.from(expected);
  const candidates = signature.split(' ').map((part) => part.split(',')[1]).filter((s): s is string => !!s);
  for (const candidate of candidates) {
    const got = Buffer.from(candidate);
    if (got.length === expectedBuf.length && timingSafeEqual(got, expectedBuf)) return 'ok';
  }
  return 'invalid';
}
