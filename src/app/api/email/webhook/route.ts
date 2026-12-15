import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { verifyResendWebhook } from '@/lib/webhook-signature';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const payload = await request.text();
  const verdict = verifyResendWebhook(payload, {
    id: request.headers.get('svix-id'),
    timestamp: request.headers.get('svix-timestamp'),
    signature: request.headers.get('svix-signature'),
  });
  if (verdict === 'invalid') {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  try {
    const body = JSON.parse(payload) as { type?: string; data?: { email_id?: string } };
    if (body.type === 'email.opened' && body.data?.email_id) {
      await ensureSchema();
      const db = getDb();
      await db.execute({
        sql: "UPDATE email_sends SET opened_at = datetime('now') WHERE resend_message_id = ? AND opened_at IS NULL",
        args: [body.data.email_id],
      });
    }
    return NextResponse.json({ received: true, verified: verdict === 'ok' });
  } catch (err) {
    console.error('email webhook handler failed', err);
    return NextResponse.json({ received: true });
  }
}
