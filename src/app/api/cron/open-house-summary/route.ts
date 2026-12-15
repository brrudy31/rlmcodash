import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { sendEmail } from '@/lib/email';
import { unauthorizedCron } from '@/lib/cron-auth';
import { buildSummaryEmail, easternNow, formatClock } from '@/lib/open-house-summary';
import { runAutoFollowUps } from '@/lib/auto-follow-up';

export const runtime = 'nodejs';

const BATCH = 25;

export async function GET(request: NextRequest) {
  const denied = unauthorizedCron(request);
  if (denied) return denied;

  const toEmail = process.env.SUMMARY_EMAIL_TO || process.env.GMAIL_USER || process.env.RESEND_FROM_EMAIL;
  const hasGmail = !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  const hasResend = !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
  if (!toEmail || (!hasGmail && !hasResend)) {
    return NextResponse.json({ skipped: 'email not configured' });
  }

  await ensureSchema();
  const db = getDb();
  const { date, time } = easternNow();

  // Any house that has already ended and never got a summary. Past days are included
  // even without an end time. Today's house waits until its end time (Eastern).
  const { rows: houses } = await db.execute({
    sql: `SELECT * FROM open_houses
          WHERE summary_sent_at IS NULL
            AND date <= ?
            AND (date < ? OR (end_time IS NOT NULL AND end_time <= ?))
          ORDER BY date ASC, end_time ASC
          LIMIT ?`,
    args: [date, date, time, BATCH],
  });

  let sent = 0;
  let skippedEmpty = 0;

  for (const house of houses) {
    const { rows: signins } = await db.execute({
      sql: 'SELECT * FROM open_house_signins WHERE open_house_id = ? ORDER BY created_at ASC',
      args: [house.id],
    });

    if (signins.length === 0) {
      await db.execute({
        sql: "UPDATE open_houses SET summary_sent_at = datetime('now') WHERE id = ?",
        args: [house.id],
      });
      skippedEmpty++;
      continue;
    }

    try {
      await sendEmail({
        to: toEmail,
        subject: `Open House Summary — ${house.address}${house.end_time ? ` (${formatClock(String(house.end_time))})` : ''}`,
        html: buildSummaryEmail(house, signins),
      });
    } catch (err) {
      console.error('Open house summary failed', house.id, err);
      continue;
    }

    await db.execute({
      sql: "UPDATE open_houses SET summary_sent_at = datetime('now') WHERE id = ?",
      args: [house.id],
    });
    sent++;
  }

  let followUp = { sent: 0, skipped: 0 };
  try {
    followUp = await runAutoFollowUps(date);
  } catch (err) {
    console.error('Automatic follow-up failed', err);
  }

  return NextResponse.json({ checked: true, candidates: houses.length, sent, skippedEmpty, followUp });
}
