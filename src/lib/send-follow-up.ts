import { getDb } from '@/lib/db';
import { followUpCopy, type FollowStep } from '@/lib/follow-up-copy';
import { sendHighLevelMessage } from '@/lib/ghl-message';
import { phoneKey } from '@/lib/phone';

const CLOSED = new Set(['lost', 'converted_buyer', 'converted_seller']);

type SignInRow = {
  id: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  working_with_agent: number;
  ghl_contact_id: string | null;
  buy_timeline: string | null;
  address: string;
  city: string;
  user_id: number;
};

export async function sendFollowUp(input: {
  userId: number;
  signinId?: number;
  clientId?: number;
  channel: 'sms' | 'email';
  step: FollowStep;
}): Promise<{ ok: true; preview: string } | { ok: false; status: number; error: string }> {
  if (input.channel !== 'sms' && input.channel !== 'email') {
    return { ok: false, status: 400, error: 'channel must be sms or email' };
  }
  const db = getDb();
  const signin = await loadSignin(input.userId, input.signinId, input.clientId);
  if (!signin) return { ok: false, status: 404, error: 'Sign-in not found' };
  if (signin.working_with_agent) {
    return { ok: false, status: 400, error: 'This visitor is working with an agent, so no follow-up is sent.' };
  }
  if (!signin.ghl_contact_id) {
    return { ok: false, status: 400, error: 'This visitor is not in HighLevel yet. Sync the open house to your CRM first.' };
  }

  const client = await findClient(input.userId, signin);
  if (client && (CLOSED.has(String(client.status || '')) || client.working_with_agent)) {
    return { ok: false, status: 400, error: 'This lead is represented, lost, or already converted.' };
  }

  const { rows: crmRows } = await db.execute({
    sql: 'SELECT api_key, location_id, crm_type FROM user_crm_settings WHERE user_id = ?',
    args: [input.userId],
  });
  const crm = crmRows[0] as { api_key?: string; crm_type?: string } | undefined;
  if (!crm?.api_key || crm.crm_type !== 'ghl') {
    return { ok: false, status: 400, error: 'HighLevel is not connected in Settings.' };
  }

  const copy = followUpCopy({
    firstName: String(signin.first_name),
    address: String(signin.address),
    city: String(signin.city || ''),
    timeline: signin.buy_timeline,
    step: input.step,
  });

  await sendHighLevelMessage(String(crm.api_key), {
    contactId: String(signin.ghl_contact_id),
    channel: input.channel,
    message: copy.sms,
    subject: copy.subject,
    html: copy.html,
  });

  if (client) {
    const note = `followup:${input.step}`;
    await db.execute({
      sql: `INSERT INTO contact_log (client_id, user_id, type, outcome, notes) VALUES (?, ?, ?, 'sent', ?)`,
      args: [client.id, input.userId, input.channel === 'sms' ? 'text' : 'email', note],
    });
    await db.execute({
      sql: `UPDATE clients SET contact_count = contact_count + 1, last_contacted_at = datetime('now') WHERE id = ? AND user_id = ?`,
      args: [client.id, input.userId],
    });
  }

  return { ok: true, preview: copy.sms };
}

async function loadSignin(userId: number, signinId?: number, clientId?: number): Promise<SignInRow | null> {
  const db = getDb();
  if (signinId) {
    const { rows } = await db.execute({
      sql: `SELECT s.id, s.first_name, s.last_name, s.phone, s.email, s.working_with_agent, s.ghl_contact_id, s.buy_timeline,
                   oh.address, oh.city, oh.user_id
            FROM open_house_signins s
            JOIN open_houses oh ON oh.id = s.open_house_id
            WHERE s.id = ? AND oh.user_id = ?`,
      args: [signinId, userId],
    });
    return (rows[0] as unknown as SignInRow) || null;
  }
  if (!clientId) return null;
  const { rows: clients } = await db.execute({
    sql: 'SELECT email, phone FROM clients WHERE id = ? AND user_id = ?',
    args: [clientId, userId],
  });
  const client = clients[0] as { email?: string | null; phone?: string | null } | undefined;
  if (!client) return null;
  const { rows } = await db.execute({
    sql: `SELECT s.id, s.first_name, s.last_name, s.phone, s.email, s.working_with_agent, s.ghl_contact_id, s.buy_timeline,
                 oh.address, oh.city, oh.user_id
          FROM open_house_signins s
          JOIN open_houses oh ON oh.id = s.open_house_id
          WHERE oh.user_id = ? AND s.ghl_contact_id IS NOT NULL
          ORDER BY s.created_at DESC`,
    args: [userId],
  });
  const key = phoneKey(client.phone);
  const match = (rows as unknown as SignInRow[]).find((row) => {
    if (client.email && row.email && row.email.toLowerCase() === client.email.toLowerCase()) return true;
    return !!key && phoneKey(row.phone) === key;
  });
  return match || null;
}

async function findClient(userId: number, signin: SignInRow): Promise<{ id: number; status: string | null; working_with_agent: number | null } | null> {
  const db = getDb();
  const { rows } = await db.execute({
    sql: 'SELECT id, email, phone, status, working_with_agent FROM clients WHERE user_id = ?',
    args: [userId],
  });
  const key = phoneKey(signin.phone);
  const match = (rows as unknown as { id: number; email: string | null; phone: string | null; status: string | null; working_with_agent: number | null }[]).find((row) => {
    if (signin.email && row.email && row.email.toLowerCase() === signin.email.toLowerCase()) return true;
    return !!key && phoneKey(row.phone) === key;
  });
  return match || null;
}

export async function alreadySent(userId: number, clientId: number, step: FollowStep): Promise<boolean> {
  const db = getDb();
  const { rows } = await db.execute({
    sql: `SELECT id FROM contact_log WHERE user_id = ? AND client_id = ? AND notes = ? LIMIT 1`,
    args: [userId, clientId, `followup:${step}`],
  });
  return rows.length > 0;
}
