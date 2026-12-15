import { getDb } from '@/lib/db';
import { alreadySent, sendFollowUp } from '@/lib/send-follow-up';
import type { FollowStep } from '@/lib/follow-up-copy';
import { phoneKey } from '@/lib/phone';

function easternDate(sqliteTs: string): string {
  const iso = sqliteTs.includes('T') ? sqliteTs : `${sqliteTs.replace(' ', 'T')}Z`;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function shiftDate(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Sends due HighLevel texts only for users who turned automatic follow-up on. */
export async function runAutoFollowUps(todayEastern: string): Promise<{ sent: number; skipped: number }> {
  const db = getDb();
  const { rows: settings } = await db.execute(
    `SELECT user_id FROM user_settings WHERE auto_followup = 1`
  );
  if (settings.length === 0) return { sent: 0, skipped: 0 };

  const enabled = new Set(settings.map((row) => Number(row.user_id)));
  const { rows } = await db.execute({
    sql: `SELECT s.id, s.first_name, s.phone, s.email, s.working_with_agent, s.ghl_contact_id, s.created_at, oh.user_id
          FROM open_house_signins s
          JOIN open_houses oh ON oh.id = s.open_house_id
          WHERE s.working_with_agent = 0
            AND s.ghl_contact_id IS NOT NULL
            AND oh.user_id IS NOT NULL
            AND s.created_at >= datetime('now', '-8 days')`,
    args: [],
  });

  let sent = 0;
  let skipped = 0;
  for (const row of rows as unknown as { id: number; phone: string | null; email: string | null; created_at: string; user_id: number }[]) {
    if (!enabled.has(Number(row.user_id))) continue;
    const signed = easternDate(String(row.created_at));
    let step: FollowStep | null = null;
    if (signed === todayEastern) step = 'same_day';
    else if (signed === shiftDate(todayEastern, -2)) step = 'day_2';
    else if (signed === shiftDate(todayEastern, -7)) step = 'day_7';
    if (!step) continue;

    const client = await matchClient(Number(row.user_id), row.email, row.phone);
    if (!client) { skipped++; continue; }
    if (client.working_with_agent || ['lost', 'converted_buyer', 'converted_seller'].includes(String(client.status || ''))) {
      skipped++;
      continue;
    }
    if (await alreadySent(Number(row.user_id), client.id, step)) { skipped++; continue; }

    const result = await sendFollowUp({
      userId: Number(row.user_id),
      signinId: Number(row.id),
      channel: 'sms',
      step,
    });
    if (result.ok) sent++;
    else skipped++;
  }
  return { sent, skipped };
}

async function matchClient(userId: number, email: string | null, phone: string | null) {
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT id, email, phone, status, working_with_agent FROM clients WHERE user_id = ?',
    args: [userId],
  });
  const key = phoneKey(phone);
  return (rows as unknown as { id: number; email: string | null; phone: string | null; status: string | null; working_with_agent: number | null }[]).find((row) => {
    if (email && row.email && row.email.toLowerCase() === email.toLowerCase()) return true;
    return !!key && phoneKey(row.phone) === key;
  }) || null;
}
