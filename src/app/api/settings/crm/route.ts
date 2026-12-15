import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await ensureSchema();
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE user_id = ?',
    args: [userId],
  });
  if (!rows[0]) {
    return NextResponse.json({ crm_type: 'none', api_key_set: false, api_key_hint: null, location_id: null });
  }
  const key = rows[0].api_key ? String(rows[0].api_key) : '';
  return NextResponse.json({
    crm_type: rows[0].crm_type,
    api_key_set: key.length > 0,
    api_key_hint: key.length > 0 ? key.slice(-4) : null,
    location_id: rows[0].location_id,
  });
}

export async function PUT(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { crm_type, api_key, location_id } = await request.json();
  if (!crm_type) return NextResponse.json({ error: 'crm_type is required' }, { status: 400 });
  await ensureSchema();
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT api_key FROM user_crm_settings WHERE user_id = ?',
    args: [userId],
  });
  const existing = rows[0]?.api_key ? String(rows[0].api_key) : null;
  const submitted = typeof api_key === 'string' ? api_key.trim() : '';
  // A blank field keeps the saved token. "none" clears it. Never store a masked hint.
  const looksMasked = submitted.startsWith('•') || submitted.startsWith('*');
  const nextKey = crm_type === 'none' ? null : (submitted && !looksMasked ? submitted : existing);
  await db.execute({
    sql: `INSERT INTO user_crm_settings (user_id, crm_type, api_key, location_id, updated_at)
          VALUES (?, ?, ?, ?, datetime('now'))
          ON CONFLICT(user_id) DO UPDATE SET
            crm_type = excluded.crm_type,
            api_key = excluded.api_key,
            location_id = excluded.location_id,
            updated_at = excluded.updated_at`,
    args: [userId, crm_type, nextKey, location_id?.trim() || null],
  });
  return NextResponse.json({ success: true });
}
