import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export const runtime = 'nodejs';

/** Fold dropId into keepId. The kept row gains any blank fields, the contact log moves over, and the duplicate is deleted. */
export async function POST(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { keepId, dropId } = await request.json();
  if (!keepId || !dropId || Number(keepId) === Number(dropId)) {
    return NextResponse.json({ error: 'keepId and dropId are required' }, { status: 400 });
  }

  await ensureSchema();
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM clients WHERE user_id = ? AND id IN (?, ?)',
    args: [userId, keepId, dropId],
  });
  const keep = rows.find((r) => Number(r.id) === Number(keepId));
  const drop = rows.find((r) => Number(r.id) === Number(dropId));
  if (!keep || !drop) return NextResponse.json({ error: 'Contact not found' }, { status: 404 });

  const fill = (field: string) => (keep[field] == null || keep[field] === '' ? drop[field] ?? null : keep[field]);
  const email = fill('email');
  if (email && email !== keep.email) {
    const { rows: clash } = await db.execute({
      sql: 'SELECT id FROM clients WHERE email = ? AND id != ?',
      args: [email, keepId],
    });
    if (clash.length > 0 && Number(clash[0].id) !== Number(dropId)) {
      return NextResponse.json({ error: 'That email belongs to another contact' }, { status: 409 });
    }
  }

  if (email && email !== keep.email) {
    await db.execute({ sql: 'UPDATE clients SET email = NULL WHERE id = ? AND user_id = ?', args: [dropId, userId] });
  }

  const contactCount = Number(keep.contact_count ?? 0) + Number(drop.contact_count ?? 0);
  const last = [keep.last_contacted_at, drop.last_contacted_at].filter(Boolean).sort().at(-1) ?? null;
  const stars = keep.lead_stars == null ? drop.lead_stars : keep.lead_stars;
  const notes = [keep.notes, drop.notes].filter(Boolean).join('\n') || null;

  await db.execute({
    sql: `UPDATE clients SET
            email = ?, phone = ?, notes = ?, lead_stars = ?,
            contact_count = ?, last_contacted_at = ?,
            buy_timeline = ?, budget_range = ?, signin_source = ?,
            agent_name = ?, agent_phone = ?, agent_email = ?, agent_brokerage = ?,
            open_house_id = COALESCE(open_house_id, ?)
          WHERE id = ? AND user_id = ?`,
    args: [
      email ?? null,
      fill('phone'),
      notes,
      stars ?? null,
      contactCount,
      last,
      fill('buy_timeline'),
      fill('budget_range'),
      fill('signin_source'),
      fill('agent_name'),
      fill('agent_phone'),
      fill('agent_email'),
      fill('agent_brokerage'),
      drop.open_house_id ?? null,
      keepId,
      userId,
    ],
  });

  await db.execute({
    sql: 'UPDATE contact_log SET client_id = ? WHERE client_id = ? AND user_id = ?',
    args: [keepId, dropId, userId],
  });
  await db.execute({
    sql: 'UPDATE email_sends SET client_id = ? WHERE client_id = ?',
    args: [keepId, dropId],
  });
  await db.execute({
    sql: 'UPDATE vault_documents SET client_id = ? WHERE client_id = ? AND user_id = ?',
    args: [keepId, dropId, userId],
  });
  await db.execute({ sql: 'DELETE FROM clients WHERE id = ? AND user_id = ?', args: [dropId, userId] });

  return NextResponse.json({ success: true, keepId: Number(keepId) });
}
