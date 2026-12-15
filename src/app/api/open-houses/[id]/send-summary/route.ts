import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { sendEmail } from '@/lib/email';
import { buildSummaryEmail, formatClock } from '@/lib/open-house-summary';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  // Need at least one email provider configured
  const hasGmail = !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  const hasResend = !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
  if (!hasGmail && !hasResend) {
    return NextResponse.json({ error: 'Email not configured' }, { status: 500 });
  }

  const toEmail = process.env.GMAIL_USER || process.env.SUMMARY_EMAIL_TO || process.env.RESEND_FROM_EMAIL!;

  await ensureSchema();
  const db = getDb();

  const { rows: houseRows } = await db.execute({
    sql: 'SELECT * FROM open_houses WHERE id = ? AND user_id = ?',
    args: [id, userId],
  });

  if (!houseRows[0]) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const house = houseRows[0];

  const { rows: signins } = await db.execute({
    sql: 'SELECT * FROM open_house_signins WHERE open_house_id = ? ORDER BY created_at ASC',
    args: [id],
  });

  try {
    await sendEmail({
      to: toEmail,
      subject: `Open House Summary — ${house.address}${house.end_time ? ` (${formatClock(String(house.end_time))})` : ''}`,
      html: buildSummaryEmail(house, signins),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }

  await db.execute({
    sql: "UPDATE open_houses SET summary_sent_at = datetime('now') WHERE id = ?",
    args: [id],
  });

  return NextResponse.json({ sent: true });
}
