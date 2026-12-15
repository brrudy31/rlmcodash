import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { cleanEmail, cleanPhone, isValidEmail } from '@/lib/contact-value';
import { allowRequest, clientIp } from '@/lib/rate-limit';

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

  // Calculate lead score
  let leadScore = 0;
  if (isPreApproved) leadScore += 2;
  if (!workingWithAgent) leadScore += 2;
  if (hasHomeToBuy) leadScore += 1;
  if (hasHomeToSell) leadScore += 1;
  const leadTier = leadScore >= 4 ? 'Hot Lead' : leadScore >= 2 ? 'Warm Lead' : 'Cold Lead';

  const result = await db.execute({
    sql: `INSERT INTO open_house_signins
            (open_house_id, first_name, last_name, phone, email,
             has_home_to_buy, has_home_to_sell, is_pre_approved, working_with_agent,
             agent_name, agent_phone, agent_email, agent_brokerage, lead_score, lead_source,
             buy_timeline, budget_range)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [openHouseId, firstName.trim(), lastName.trim(), signinPhone, signinEmail, hasHomeToBuy ? 1 : 0, hasHomeToSell ? 1 : 0, isPreApproved ? 1 : 0, workingWithAgent ? 1 : 0, agentName?.trim() || null, agentPhone?.trim() || null, agentEmail?.trim() || null, agentBrokerage?.trim() || null, leadScore, leadSource?.trim() || null, buyTimeline?.trim() || null, budgetRange?.trim() || null],
  });

  // Upsert into contacts scoped to the open house owner
  const ownerUserId = house.user_id ?? null;

  await db.execute({
    sql: `INSERT INTO clients (name, email, phone, source, open_house_id, agent_name, agent_phone, agent_email, agent_brokerage, working_with_agent, user_id, signin_source, buy_timeline, budget_range)
          VALUES (?, ?, ?, 'Open House', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(email) DO UPDATE SET
            phone = COALESCE(excluded.phone, phone),
            source = COALESCE(source, 'Open House'),
            open_house_id = COALESCE(excluded.open_house_id, open_house_id),
            agent_name = COALESCE(excluded.agent_name, agent_name),
            agent_phone = COALESCE(excluded.agent_phone, agent_phone),
            agent_email = COALESCE(excluded.agent_email, agent_email),
            agent_brokerage = COALESCE(excluded.agent_brokerage, agent_brokerage),
            working_with_agent = COALESCE(excluded.working_with_agent, working_with_agent),
            signin_source = COALESCE(excluded.signin_source, signin_source),
            buy_timeline = COALESCE(excluded.buy_timeline, buy_timeline),
            budget_range = COALESCE(excluded.budget_range, budget_range)`,
    args: [
      `${firstName.trim()} ${lastName.trim()}`,
      signinEmail,
      signinPhone,
      openHouseId,
      agentName?.trim() || null,
      agentPhone?.trim() || null,
      agentEmail?.trim() || null,
      agentBrokerage?.trim() || null,
      workingWithAgent ? 1 : 0,
      ownerUserId,
      leadSource?.trim() || null,
      buyTimeline?.trim() || null,
      budgetRange?.trim() || null,
    ],
  });

  // Push to CRM — look up settings by house owner, or fall back to first configured user
  let crmContactId: string | null = null;
  let crmError: string | null = null;
  const { rows: crmRows } = await db.execute({
    sql: house.user_id
      ? 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE user_id = ?'
      : 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE crm_type != ? LIMIT 1',
    args: house.user_id ? [house.user_id] : ['none'],
  });
  const crm = crmRows[0];
  if (crm && crm.crm_type !== 'none' && crm.api_key) {
    const tags = ['Open House', `Property: ${house.address}`, 'Just Signed In', leadTier];
    if (hasHomeToBuy) tags.push('Looking To Buy');
    if (hasHomeToSell) tags.push('Has Home To Sell');
    if (isPreApproved) tags.push('Pre-Approved');
    if (!isPreApproved) tags.push('Not Pre-Approved');
    if (workingWithAgent) { tags.push('Working With Agent'); tags.push('Represented Buyer'); }

    const agentNote = workingWithAgent
      ? ["--- Buyer's Agent ---", agentName && `Name: ${agentName}`, agentBrokerage && `Brokerage: ${agentBrokerage}`, agentPhone && `Phone: ${agentPhone}`, agentEmail && `Email: ${agentEmail}`].filter(Boolean).join('\n')
      : null;

    const realEmail = signinEmail && isValidEmail(signinEmail) ? signinEmail : undefined;
    const realPhone = signinPhone || undefined;

    try {
      if (crm.crm_type === 'ghl' && crm.location_id) {
        const res = await fetch('https://services.leadconnectorhq.com/contacts/', {
          method: 'POST',
          headers: { Authorization: `Bearer ${crm.api_key}`, 'Content-Type': 'application/json', Version: '2021-07-28' },
          body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), ...(realPhone && { phone: realPhone }), ...(realEmail && { email: realEmail }), locationId: crm.location_id, tags, source: 'Open House Sign-In', ...(agentNote && { notes: agentNote }) }),
        });
        if (res.ok) {
          crmContactId = (await res.json())?.contact?.id ?? null;
        } else {
          const errBody = await res.json().catch(() => ({}));
          crmError = `GHL ${res.status}: ${JSON.stringify(errBody)}`;
        }

      } else if (crm.crm_type === 'followupboss') {
        const res = await fetch('https://api.followupboss.com/v1/events', {
          method: 'POST',
          headers: { Authorization: `Basic ${Buffer.from(`${crm.api_key}:`).toString('base64')}`, 'Content-Type': 'application/json', 'X-System': 'RLM&CO Dashboard', 'X-System-Key': crm.api_key as string },
          body: JSON.stringify({
            source: 'Open House', type: 'Registration',
            people: [{ firstName: firstName.trim(), lastName: lastName.trim(), emails: realEmail ? [{ value: realEmail }] : [], phones: realPhone ? [{ value: realPhone }] : [], tags }],
            ...(agentNote && { description: agentNote }),
          }),
        });
        if (res.ok) crmContactId = (await res.json())?.id?.toString() ?? null;
        else { const e = await res.json().catch(() => ({})); crmError = `FUB ${res.status}: ${JSON.stringify(e)}`; }

      } else if (crm.crm_type === 'hubspot') {
        const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
          method: 'POST',
          headers: { Authorization: `Bearer ${crm.api_key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ properties: { firstname: firstName.trim(), lastname: lastName.trim(), ...(realEmail && { email: realEmail }), ...(realPhone && { phone: realPhone }), hs_lead_status: 'NEW', lead_source: 'Open House', ...(agentNote && { notes_last_activity: agentNote }) } }),
        });
        if (res.ok) crmContactId = (await res.json())?.id?.toString() ?? null;
        else { const e = await res.json().catch(() => ({})); crmError = `HubSpot ${res.status}: ${JSON.stringify(e)}`; }
      }

      if (crmContactId) {
        await db.execute({ sql: 'UPDATE open_house_signins SET ghl_contact_id = ? WHERE id = ?', args: [crmContactId, Number(result.lastInsertRowid)] });
      }
    } catch (err) {
      crmError = String(err);
    }
    if (crmError) console.error('Sign-in CRM sync failed', crmError);
  }

  return NextResponse.json({ success: true });
}
