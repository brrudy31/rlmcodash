import { NextRequest, NextResponse } from 'next/server';
import { getUserIdFromRequest } from '@/lib/auth';
import { ensureSchema } from '@/lib/db';
import { sendFollowUp } from '@/lib/send-follow-up';
import type { FollowStep } from '@/lib/follow-up-copy';

export const runtime = 'nodejs';

const STEPS = new Set<FollowStep>(['manual', 'same_day', 'day_2', 'day_7']);

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json();
  const channel = body.channel === 'email' ? 'email' : body.channel === 'sms' ? 'sms' : null;
  const step: FollowStep = STEPS.has(body.step) ? body.step : 'manual';
  if (!channel) return NextResponse.json({ error: 'Choose text or email' }, { status: 400 });

  await ensureSchema();
  const result = await sendFollowUp({
    userId,
    signinId: body.signinId ? Number(body.signinId) : undefined,
    clientId: body.clientId ? Number(body.clientId) : undefined,
    channel,
    step,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ success: true, preview: result.preview });
}
