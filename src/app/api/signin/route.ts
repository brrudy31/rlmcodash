import { NextRequest, NextResponse, after } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { cleanEmail, cleanPhone, isValidEmail } from '@/lib/contact-value';
import { allowRequest, clientIp } from '@/lib/rate-limit';
import { leadTier, scoreLead } from '@/lib/lead-score';
import { phoneKey } from '@/lib/phone';
import { syncVisitor } from '@/lib/crm-sync';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!allowRequest(`signin:${clientIp(req)}`)) {
    return NextResponse.json({ error: 'Too many sign-ins from this network. Wait a few minutes and try again.' }, { status: 429 });
  }

  const body = await req.json();
  const { openHouseId, firstName, lastName, phone, email, hasHomeToBuy, hasHomeToSell, isPreApproved, workingWithAgent, agentName, agentPhone, agentEmail, agentBrokerage, leadSource, buyTimeline, budgetRange } = body;

  if (!openHouseId || !firstName?.trim() || !lastName?.trim()) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }
  const signinPhone = cleanPhone(phone);
  const signinEmail = cleanEmail(email);
  if (typeof email === 'string' && email.trim() && !signinEmail) {
    return NextResponse.json({ error: 'Please enter a valid email or leave it blank.' }, { status: 400 });
  }
  if (signinEmail && !isValidEmail(signinEmail)) {
    return NextResponse.json({ error: 'Please enter a valid email or leave it blank.' }, { status: 400 });
  }
  if (!workingWithAgent && !signinPhone) {
    return NextResponse.json({ error: 'Phone number is required' }, { status: 400 });
  }

  await ensureSchema();
  const db = getDb();
  const { rows: houseRows } = await db.execute({ sql: 'SELECT * FROM open_houses WHERE id = ?', args: [openHouseId] });
  if (!houseRows[0]) {
    return NextResponse.json({ error: 'Open house not found' }, { status: 404 });
  }
  const house = houseRows[0];

  const leadScore = scoreLead({
    isPreApproved: !!isPreApproved,
    workingWithAgent: !!workingWithAgent,
    hasHomeToBuy: !!hasHomeToBuy,
    hasHomeToSell: !!hasHomeToSell,
    buyTimeline: typeof buyTimeline === 'string' ? buyTimeline : null,
  });
  const tier = leadTier(leadScore);

  const result = await db.execute({
    sql: `INSERT INTO open_house_signins
            (open_house_id, first_name, last_name, phone, email,
             has_home_to_buy, has_home_to_sell, is_pre_approved, working_with_agent,
             agent_name, agent_phone, agent_email, agent_brokerage, lead_score, lead_source,
             buy_timeline, budget_range)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [openHouseId, firstName.trim(), lastName.trim(), signinPhone, signinEmail, hasHomeToBuy ? 1 : 0, hasHomeToSell ? 1 : 0, isPreApproved ? 1 : 0, workingWithAgent ? 1 : 0, agentName?.trim() || null, agentPhone?.trim() || null, agentEmail?.trim() || null, agentBrokerage?.trim() || null, leadScore, leadSource?.trim() || null, buyTimeline?.trim() || null, budgetRange?.trim() || null],
  });

  const ownerUserId = house.user_id ?? null;
  const fullName = `${firstName.trim()} ${lastName.trim()}`;
  const source = leadSource?.trim() || null;
  const timeline = buyTimeline?.trim() || null;
  const budget = budgetRange?.trim() || null;
  const agent = {
    name: agentName?.trim() || null,
    phone: agentPhone?.trim() || null,
    email: agentEmail?.trim() || null,
    brokerage: agentBrokerage?.trim() || null,
  };

  if (ownerUserId != null) {
    const { rows: existingRows } = await db.execute({
      sql: 'SELECT id, email, phone FROM clients WHERE user_id = ?',
      args: [ownerUserId],
    });
    const key = phoneKey(signinPhone);
    const match = (existingRows as unknown as { id: number; email: string | null; phone: string | null }[]).find((row) => {
      if (signinEmail && row.email && row.email.toLowerCase() === signinEmail) return true;
      return !!key && phoneKey(row.phone) === key;
    });
    if (match) {
      const emailTaken = signinEmail
        ? (existingRows as unknown as { id: number; email: string | null }[]).some((row) => Number(row.id) !== Number(match.id) && row.email?.toLowerCase() === signinEmail)
        : false;
      await db.execute({
        sql: `UPDATE clients SET
                phone = COALESCE(?, phone),
                email = CASE WHEN email IS NULL AND ? IS NOT NULL THEN ? ELSE email END,
                open_house_id = ?,
                source = COALESCE(source, 'Open House'),
                signin_source = COALESCE(?, signin_source),
                buy_timeline = COALESCE(?, buy_timeline),
                budget_range = COALESCE(?, budget_range),
                working_with_agent = ?,
                agent_name = COALESCE(?, agent_name),
                agent_phone = COALESCE(?, agent_phone),
                agent_email = COALESCE(?, agent_email),
                agent_brokerage = COALESCE(?, agent_brokerage)
              WHERE id = ? AND user_id = ?`,
        args: [
          signinPhone,
          emailTaken ? null : signinEmail, emailTaken ? null : signinEmail,
          openHouseId,
          source, timeline, budget,
          workingWithAgent ? 1 : 0,
          agent.name, agent.phone, agent.email, agent.brokerage,
          match.id, ownerUserId,
        ],
      });
    } else {
      await db.execute({
        sql: `INSERT INTO clients (name, email, phone, source, open_house_id, agent_name, agent_phone, agent_email, agent_brokerage, working_with_agent, user_id, signin_source, buy_timeline, budget_range)
              VALUES (?, ?, ?, 'Open House', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(email) DO UPDATE SET
                phone = COALESCE(excluded.phone, phone),
                source = COALESCE(source, 'Open House'),
                open_house_id = excluded.open_house_id,
                agent_name = COALESCE(excluded.agent_name, agent_name),
                agent_phone = COALESCE(excluded.agent_phone, agent_phone),
                agent_email = COALESCE(excluded.agent_email, agent_email),
                agent_brokerage = COALESCE(excluded.agent_brokerage, agent_brokerage),
                working_with_agent = excluded.working_with_agent,
                signin_source = COALESCE(excluded.signin_source, signin_source),
                buy_timeline = COALESCE(excluded.buy_timeline, buy_timeline),
                budget_range = COALESCE(excluded.budget_range, budget_range)`,
        args: [fullName, signinEmail, signinPhone, openHouseId, agent.name, agent.phone, agent.email, agent.brokerage, workingWithAgent ? 1 : 0, ownerUserId, source, timeline, budget],
      });
    }
  }

  const signinId = Number(result.lastInsertRowid);
  const visitor = {
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    phone: signinPhone,
    email: signinEmail,
    hasHomeToBuy: !!hasHomeToBuy,
    hasHomeToSell: !!hasHomeToSell,
    isPreApproved: !!isPreApproved,
    workingWithAgent: !!workingWithAgent,
    agentName: agent.name,
    agentPhone: agent.phone,
    agentEmail: agent.email,
    agentBrokerage: agent.brokerage,
    leadSource: source,
    buyTimeline: timeline,
    budgetRange: budget,
    leadTier: tier,
    propertyAddress: String(house.address),
  };

  after(async () => {
    try {
      const dbLater = getDb();
      const { rows: crmRows } = await dbLater.execute({
        sql: house.user_id
          ? 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE user_id = ?'
          : 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE crm_type != ? LIMIT 1',
        args: house.user_id ? [house.user_id] : ['none'],
      });
      const crm = crmRows[0];
      if (!crm || crm.crm_type === 'none' || !crm.api_key) return;
      const contactId = await syncVisitor(crm as unknown as { crm_type: unknown; api_key: unknown; location_id: unknown }, visitor);
      if (contactId) {
        await dbLater.execute({ sql: 'UPDATE open_house_signins SET ghl_contact_id = ? WHERE id = ?', args: [contactId, signinId] });
      }
    } catch (err) {
      console.error('Sign-in CRM sync failed', err);
    }
  });

  return NextResponse.json({ success: true });
}
