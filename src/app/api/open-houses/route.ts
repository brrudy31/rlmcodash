import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { getValidAccessToken, createOpenHouseCalendarEvent } from '@/lib/google-calendar';
import { OPEN_HOUSE_COUNT_SELECT, applyOpenHouseCounts } from '@/lib/open-house-counts';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await ensureSchema();
  const db = getDb();
  const { rows } = await db.execute({
    sql: `SELECT ${OPEN_HOUSE_COUNT_SELECT}
          FROM open_houses oh
          WHERE oh.user_id = ?
          ORDER BY oh.date DESC, oh.created_at DESC`,
    args: [userId],
  });
  return NextResponse.json(rows.map((row) => applyOpenHouseCounts(row as Record<string, unknown>)));
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json();
  const { date, address, neighborhood, city, start_time, end_time, neighbors, walkin_represented, walkin_unrepresented, notes, price, beds, baths, sqft, description, list_date } = body;
  if (!date || !address?.trim() || !city?.trim()) {
    return NextResponse.json({ error: 'Date, address, and city are required' }, { status: 400 });
  }
  await ensureSchema();
  const db = getDb();
  const result = await db.execute({
    sql: `INSERT INTO open_houses (date, address, neighborhood, city, start_time, end_time, neighbors, walkin_represented, walkin_unrepresented, notes, price, beds, baths, sqft, description, list_date, user_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [date, address.trim(), neighborhood?.trim() || null, city.trim(), start_time || null, end_time || null, Number(neighbors) || 0, Number(walkin_represented) || 0, Number(walkin_unrepresented) || 0, notes?.trim() || null, price || null, beds || null, baths || null, sqft || null, description?.trim() || null, list_date || null, userId],
  });
  const newId = Number(result.lastInsertRowid);

  // Attempt to create a Google Calendar event if the user has connected
  try {
    const accessToken = await getValidAccessToken(userId);
    if (accessToken) {
      const eventId = await createOpenHouseCalendarEvent(accessToken, {
        address: address.trim(),
        city: city.trim(),
        date,
        start_time: start_time || null,
        end_time: end_time || null,
      });
      if (eventId) {
        await db.execute({ sql: 'UPDATE open_houses SET google_event_id = ? WHERE id = ?', args: [eventId, newId] });
      }
    }
  } catch { /* non-fatal — open house was still saved */ }

  const { rows } = await db.execute({ sql: 'SELECT * FROM open_houses WHERE id = ?', args: [newId] });
  return NextResponse.json(rows[0], { status: 201 });
}
