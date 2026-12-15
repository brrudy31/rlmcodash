import { cleanEmail, cleanPhone, isValidEmail } from '@/lib/contact-value';

type CrmRow = { crm_type: unknown; api_key: unknown; location_id: unknown };

export type VisitorSync = {
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  hasHomeToBuy: boolean;
  hasHomeToSell: boolean;
  isPreApproved: boolean;
  workingWithAgent: boolean;
  agentName?: string | null;
  agentPhone?: string | null;
  agentEmail?: string | null;
  agentBrokerage?: string | null;
  leadSource?: string | null;
  buyTimeline?: string | null;
  budgetRange?: string | null;
  leadTier: string;
  propertyAddress: string;
};

function noteFor(v: VisitorSync): string | null {
  const lines = [
    v.leadSource && `Heard via: ${v.leadSource}`,
    v.buyTimeline && `Timeline: ${v.buyTimeline}`,
    v.budgetRange && `Budget: ${v.budgetRange}`,
    v.workingWithAgent ? "--- Buyer's agent ---" : null,
    v.agentName && `Agent: ${v.agentName}`,
    v.agentBrokerage && `Brokerage: ${v.agentBrokerage}`,
    v.agentPhone && `Agent phone: ${v.agentPhone}`,
    v.agentEmail && `Agent email: ${v.agentEmail}`,
  ].filter(Boolean);
  return lines.length ? lines.join('\n') : null;
}

function tagsFor(v: VisitorSync): string[] {
  const tags = ['Open House', `Property: ${v.propertyAddress}`, 'Just Signed In', v.leadTier];
  if (v.hasHomeToBuy) tags.push('Looking To Buy');
  if (v.hasHomeToSell) tags.push('Has Home To Sell');
  tags.push(v.isPreApproved ? 'Pre-Approved' : 'Not Pre-Approved');
  if (v.workingWithAgent) tags.push('Working With Agent', 'Represented Buyer');
  if (v.leadSource) tags.push(`Source: ${v.leadSource}`);
  if (v.buyTimeline) tags.push(`Timeline: ${v.buyTimeline}`);
  if (v.budgetRange) tags.push(`Budget: ${v.budgetRange}`);
  return tags;
}

/** Create or update the HighLevel contact by phone or email, then attach a note. Returns the contact id. */
export async function upsertHighLevel(apiKey: string, locationId: string, visitor: VisitorSync): Promise<string | null> {
  const phone = cleanPhone(visitor.phone) || undefined;
  const emailRaw = cleanEmail(visitor.email);
  const email = emailRaw && isValidEmail(emailRaw) ? emailRaw : undefined;
  const res = await fetch('https://services.leadconnectorhq.com/contacts/upsert', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Version: '2021-07-28' },
    body: JSON.stringify({
      firstName: visitor.firstName,
      lastName: visitor.lastName,
      locationId,
      ...(phone && { phone }),
      ...(email && { email }),
      tags: tagsFor(visitor),
      source: 'Open House Sign-In',
    }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(`GHL ${res.status}: ${JSON.stringify(errBody)}`);
  }
  const data = await res.json();
  const contactId = data?.contact?.id ?? null;
  const note = noteFor(visitor);
  if (contactId && note) {
    await fetch(`https://services.leadconnectorhq.com/contacts/${contactId}/notes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Version: '2021-07-28' },
      body: JSON.stringify({ body: note }),
    }).catch((err) => console.error('GHL note failed', err));
  }
  return contactId;
}

export async function syncVisitor(crm: CrmRow, visitor: VisitorSync): Promise<string | null> {
  const apiKey = String(crm.api_key || '');
  if (!apiKey || crm.crm_type === 'none') return null;
  const phone = cleanPhone(visitor.phone) || undefined;
  const emailRaw = cleanEmail(visitor.email);
  const email = emailRaw && isValidEmail(emailRaw) ? emailRaw : undefined;
  const tags = tagsFor(visitor);
  const note = noteFor(visitor);

  if (crm.crm_type === 'ghl' && crm.location_id) {
    return upsertHighLevel(apiKey, String(crm.location_id), visitor);
  }

  if (crm.crm_type === 'followupboss') {
    const res = await fetch('https://api.followupboss.com/v1/events', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        'Content-Type': 'application/json',
        'X-System': 'RLM&CO Dashboard',
        'X-System-Key': apiKey,
      },
      body: JSON.stringify({
        source: 'Open House',
        type: 'Registration',
        people: [{ firstName: visitor.firstName, lastName: visitor.lastName, emails: email ? [{ value: email }] : [], phones: phone ? [{ value: phone }] : [], tags }],
        ...(note && { description: note }),
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(`FUB ${res.status}: ${JSON.stringify(errBody)}`);
    }
    const data = await res.json();
    return data?.id?.toString() ?? null;
  }

  if (crm.crm_type === 'hubspot') {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: {
          firstname: visitor.firstName,
          lastname: visitor.lastName,
          ...(email && { email }),
          ...(phone && { phone }),
          hs_lead_status: 'NEW',
          lead_source: 'Open House',
          ...(note && { notes_last_activity: note }),
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(`HubSpot ${res.status}: ${JSON.stringify(errBody)}`);
    }
    const data = await res.json();
    return data?.id?.toString() ?? null;
  }

  return null;
}
