/** Same cadence the contacts page shows: 5★ daily, 4★ every 3 days, 3★ weekly, 2★ every 2 weeks. */
export const FOLLOWUP_DAYS: Record<number, number> = { 5: 1, 4: 3, 3: 7, 2: 14 };

const CLOSED = new Set(['lost', 'converted_buyer', 'converted_seller']);

export type FollowUp = { label: string; tone: 'now' | 'soon' | 'upcoming' };

export function followUpStatus(c: {
  lead_stars: number | null;
  last_contacted_at: string | null;
  contact_count: number;
  status: string | null;
  source?: string | null;
  working_with_agent?: number | boolean | null;
}): FollowUp | null {
  if (c.status && CLOSED.has(c.status)) return null;
  const unrepresented = c.source === 'Open House' && !c.working_with_agent;
  const never = !c.last_contacted_at || c.contact_count === 0;
  if (c.lead_stars == null || c.lead_stars < 2) {
    if (unrepresented && never) return { label: 'New — text today', tone: 'now' };
    return null;
  }
  const interval = FOLLOWUP_DAYS[c.lead_stars] ?? 14;
  if (never || !c.last_contacted_at) return { label: 'Never contacted — reach out now', tone: 'now' };
  const dueDate = new Date(new Date(c.last_contacted_at).getTime() + interval * 86400000);
  const daysUntil = Math.floor((dueDate.getTime() - Date.now()) / 86400000);
  if (daysUntil < 0) return { label: `Overdue ${Math.abs(daysUntil)}d`, tone: 'now' };
  if (daysUntil === 0) return { label: 'Follow up today', tone: 'soon' };
  if (daysUntil === 1) return { label: 'Follow up tomorrow', tone: 'soon' };
  if (daysUntil <= 5) return { label: `Follow up in ${daysUntil}d`, tone: 'upcoming' };
  return null;
}

export const TIMELINE_ORDER = ['ASAP / Under 3 months', '3–6 months', '6–12 months', 'Just browsing'];

export function timelineRank(value: string | null | undefined): number {
  const i = TIMELINE_ORDER.indexOf(value || '');
  return i === -1 ? TIMELINE_ORDER.length : i;
}
