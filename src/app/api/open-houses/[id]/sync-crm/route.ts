import { NextRequest, NextResponse } from 'next/server';
import { getDb, ensureSchema } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { syncVisitor } from '@/lib/crm-sync';
import { leadTier } from '@/lib/lead-score';

export const runtime = 'nodejs';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  await ensureSchema();
  const db = getDb();

  // Verify open house belongs to user (or is legacy unassigned)
  const { rows: houseRows } = await db.execute({
    sql: 'SELECT * FROM open_houses WHERE id = ? AND (user_id = ? OR user_id IS NULL)',
    args: [id, userId],
  });
  if (!houseRows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const house = houseRows[0];

  // Get CRM settings for this user
  const { rows: crmRows } = await db.execute({
    sql: 'SELECT crm_type, api_key, location_id FROM user_crm_settings WHERE user_id = ?',
    args: [userId],
  });
  const crm = crmRows[0];
  if (!crm || crm.crm_type === 'none' || !crm.api_key) {
    return NextResponse.json({ error: 'No CRM configured. Go to Settings to set one up.' }, { status: 400 });
  }

  // Get all sign-ins for this open house that haven't been synced yet
  const { rows: signins } = await db.execute({
    sql: 'SELECT * FROM open_house_signins WHERE open_house_id = ? AND ghl_contact_id IS NULL ORDER BY created_at ASC',
    args: [id],
  });

  if (signins.length === 0) {
    return NextResponse.json({ synced: 0, failed: 0, message: 'All contacts already synced.' });
  }

  let synced = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const s of signins) {
    try {
      const contactId = await syncVisitor(crm as unknown as { crm_type: unknown; api_key: unknown; location_id: unknown }, {
        firstName: String(s.first_name),
        lastName: String(s.last_name),
        phone: s.phone ? String(s.phone) : null,
        email: s.email ? String(s.email) : null,
        hasHomeToBuy: !!s.has_home_to_buy,
        hasHomeToSell: !!s.has_home_to_sell,
        isPreApproved: !!s.is_pre_approved,
        workingWithAgent: !!s.working_with_agent,
        agentName: s.agent_name ? String(s.agent_name) : null,
        agentPhone: s.agent_phone ? String(s.agent_phone) : null,
        agentEmail: s.agent_email ? String(s.agent_email) : null,
        agentBrokerage: s.agent_brokerage ? String(s.agent_brokerage) : null,
        leadSource: s.lead_source ? String(s.lead_source) : null,
        buyTimeline: s.buy_timeline ? String(s.buy_timeline) : null,
        budgetRange: s.budget_range ? String(s.budget_range) : null,
        leadTier: leadTier(Number(s.lead_score ?? 0)),
        propertyAddress: String(house.address),
      });
      if (contactId) {
        await db.execute({ sql: 'UPDATE open_house_signins SET ghl_contact_id = ? WHERE id = ?', args: [contactId, Number(s.id)] });
        synced++;
      }
    } catch (err) {
      errors.push(`${s.first_name} ${s.last_name}: ${String(err)}`);
      failed++;
    }
  }

  return NextResponse.json({ synced, failed, total: signins.length, errors });
}
