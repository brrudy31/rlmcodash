import { NextRequest, NextResponse } from 'next/server';
import { getUserIdFromRequest } from '@/lib/auth';
import { getDb, ensureSchema } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await ensureSchema();
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT cold_lead_days FROM user_settings WHERE user_id = ?',
    args: [userId],
  });
  const row = rows[0] as unknown as { cold_lead_days: number; auto_followup?: number } | undefined;
  return NextResponse.json({ cold_lead_days: row?.cold_lead_days ?? 7, auto_followup: Number(row?.auto_followup ?? 0) === 1 });
}

export async function PUT(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json();
  const days = Math.max(1, Math.min(365, Number(body.cold_lead_days) || 7));
  const auto = body.auto_followup ? 1 : 0;
  await ensureSchema();
  const db = getDb();
  await db.execute({
    sql: `INSERT INTO user_settings (user_id, cold_lead_days, auto_followup) VALUES (?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            cold_lead_days = excluded.cold_lead_days,
            auto_followup = excluded.auto_followup,
            updated_at = datetime('now')`,
    args: [userId, days, auto],
  });
  return NextResponse.json({ cold_lead_days: days, auto_followup: auto === 1 });
}
