import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { OPEN_HOUSE_COUNT_SELECT, applyOpenHouseCounts } from '@/lib/open-house-counts';

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await request.json();
  const { date, address, neighborhood, city, start_time, end_time, neighbors, walkin_represented, walkin_unrepresented, notes, price, beds, baths, sqft, description, list_date } = body;
  if (!date || !address?.trim() || !city?.trim()) {
    return NextResponse.json({ error: 'Date, address, and city are required' }, { status: 400 });
  }
  await ensureSchema();
  const db = getDb();
  await db.execute({
    sql: `UPDATE open_houses SET date = ?, address = ?, neighborhood = ?, city = ?, start_time = ?, end_time = ?,
          neighbors = ?, walkin_represented = ?, walkin_unrepresented = ?, notes = ?,
          price = ?, beds = ?, baths = ?, sqft = ?, description = ?, list_date = ?
          WHERE id = ? AND user_id = ?`,
    args: [date, address.trim(), neighborhood?.trim() || null, city.trim(), start_time || null, end_time || null, Number(neighbors) || 0, Number(walkin_represented) || 0, Number(walkin_unrepresented) || 0, notes?.trim() || null, price || null, beds || null, baths || null, sqft || null, description?.trim() || null, list_date || null, id, userId],
  });
  const { rows } = await db.execute({
    sql: `SELECT ${OPEN_HOUSE_COUNT_SELECT} FROM open_houses oh WHERE oh.id = ? AND oh.user_id = ?`,
    args: [id, userId],
  });
  if (!rows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(applyOpenHouseCounts(rows[0] as Record<string, unknown>));
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  await ensureSchema();
  const db = getDb();
  await db.execute({ sql: 'DELETE FROM open_houses WHERE id = ? AND user_id = ?', args: [id, userId] });
  return NextResponse.json({ success: true });
}
