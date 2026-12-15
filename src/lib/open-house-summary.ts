import { cleanEmail, cleanPhone } from '@/lib/contact-value';

export function formatClock(hhmm: string): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m || 0).padStart(2, '0')} ${ampm}`;
}

export function easternNow(now = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  let hour = get('hour');
  if (hour === '24') hour = '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour.padStart(2, '0')}:${get('minute').padStart(2, '0')}` };
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function contactLine(phone: unknown, email: unknown): string {
  const p = cleanPhone(phone);
  const e = cleanEmail(email);
  if (p && e) return `${esc(p)} · ${esc(e)}`;
  if (p) return esc(p);
  if (e) return esc(e);
  return 'No phone or email';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildSummaryEmail(house: any, signins: any[]): string {
  const represented = signins.filter((s) => s.working_with_agent);
  const unrepresented = signins.filter((s) => !s.working_with_agent);

  const agentSection = represented.length > 0 ? `
    <h2 style="margin:28px 0 12px;color:#1a1a2e;font-size:16px;border-bottom:2px solid #c9a84c;padding-bottom:6px;">
      Represented buyers — their agent (${represented.length})
    </h2>
    ${represented.map((s) => `
      <div style="background:#fffbf0;border:1px solid #e8d9a0;border-radius:8px;padding:14px 16px;margin-bottom:10px;">
        <p style="margin:0 0 4px;font-weight:700;color:#1a1a2e;font-size:15px;">${esc(s.first_name)} ${esc(s.last_name)}</p>
        <p style="margin:0 0 8px;color:#555;font-size:13px;">${contactLine(s.phone, s.email)}</p>
        ${s.lead_source ? `<p style="margin:0 0 6px;color:#555;font-size:12px;">Heard via ${esc(s.lead_source)}</p>` : ''}
        ${s.agent_name || s.agent_brokerage || s.agent_phone || s.agent_email ? `
          <div style="border-left:3px solid #c9a84c;padding-left:10px;margin-top:8px;">
            <p style="margin:0 0 2px;font-size:12px;font-weight:600;color:#888;text-transform:uppercase;letter-spacing:1px;">Their agent</p>
            ${s.agent_name ? `<p style="margin:2px 0;color:#333;font-size:13px;font-weight:600;">${esc(s.agent_name)}${s.agent_brokerage ? ` · ${esc(s.agent_brokerage)}` : ''}</p>` : ''}
            ${cleanPhone(s.agent_phone) ? `<p style="margin:2px 0;color:#555;font-size:13px;">${esc(cleanPhone(s.agent_phone))}</p>` : ''}
            ${cleanEmail(s.agent_email) ? `<p style="margin:2px 0;color:#555;font-size:13px;">${esc(cleanEmail(s.agent_email))}</p>` : ''}
          </div>` : '<p style="margin:4px 0 0;color:#999;font-size:12px;font-style:italic;">No agent details provided</p>'}
      </div>`).join('')}` : '';

  const unrepresentedSection = unrepresented.length > 0 ? `
    <h2 style="margin:28px 0 12px;color:#1a1a2e;font-size:16px;border-bottom:2px solid #1e3d70;padding-bottom:6px;">
      Unrepresented buyers — follow up (${unrepresented.length})
    </h2>
    ${unrepresented.map((s) => `
      <div style="background:#f8f9fb;border:1px solid #e0e0e0;border-radius:8px;padding:14px 16px;margin-bottom:10px;">
        <p style="margin:0 0 4px;font-weight:700;color:#1a1a2e;font-size:15px;">${esc(s.first_name)} ${esc(s.last_name)}</p>
        <p style="margin:0 0 4px;color:#333;font-size:13px;">${contactLine(s.phone, s.email)}</p>
        <p style="margin:4px 0 0;font-size:13px;color:#333;">
          ${s.lead_source ? `Heard via <strong>${esc(s.lead_source)}</strong><br>` : ''}
          ${s.buy_timeline ? `Timeline: <strong>${esc(s.buy_timeline)}</strong><br>` : ''}
          ${s.budget_range ? `Budget: <strong>${esc(s.budget_range)}</strong><br>` : ''}
          ${s.has_home_to_buy ? 'Looking to buy · ' : ''}${s.has_home_to_sell ? 'Has a home to sell · ' : ''}${s.is_pre_approved ? 'Pre-approved' : ''}
        </p>
      </div>`).join('')}` : '';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:30px 0;">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;overflow:hidden;">
      <tr>
        <td style="background:#0a1628;padding:28px 36px;">
          <h1 style="margin:0;color:#c9a84c;font-size:22px;letter-spacing:4px;">RLM&amp;CO</h1>
          <p style="margin:6px 0 0;color:#8ba3c0;font-size:13px;">Open House Summary</p>
        </td>
      </tr>
      <tr>
        <td style="padding:28px 36px;">
          <h2 style="margin:0 0 4px;color:#1a1a2e;font-size:18px;">${esc(house.address)}</h2>
          <p style="margin:0 0 20px;color:#555;font-size:13px;">
            ${new Date(String(house.date) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
            ${house.start_time ? ` · ${formatClock(String(house.start_time))}` : ''}
            ${house.end_time ? ` – ${formatClock(String(house.end_time))}` : ''}
          </p>
          <table cellpadding="0" cellspacing="0" style="margin-bottom:8px;"><tr>
            <td style="background:#f0f4ff;border-radius:8px;padding:12px 20px;text-align:center;">
              <p style="margin:0;font-size:24px;font-weight:700;color:#1e3d70;">${signins.length}</p>
              <p style="margin:2px 0 0;font-size:11px;color:#555;text-transform:uppercase;">Sign-ins</p>
            </td>
            <td width="12"></td>
            <td style="background:#fffbf0;border-radius:8px;padding:12px 20px;text-align:center;">
              <p style="margin:0;font-size:24px;font-weight:700;color:#8a6d1b;">${represented.length}</p>
              <p style="margin:2px 0 0;font-size:11px;color:#555;text-transform:uppercase;">Represented</p>
            </td>
            <td width="12"></td>
            <td style="background:#f0fff4;border-radius:8px;padding:12px 20px;text-align:center;">
              <p style="margin:0;font-size:24px;font-weight:700;color:#1f7a45;">${unrepresented.length}</p>
              <p style="margin:2px 0 0;font-size:11px;color:#555;text-transform:uppercase;">Unrepresented</p>
            </td>
          </tr></table>
          ${unrepresentedSection}
          ${agentSection}
          ${signins.length === 0 ? '<p style="color:#555;font-size:13px;text-align:center;margin:20px 0;">No digital sign-ins recorded for this open house.</p>' : ''}
          <p style="margin:28px 0 0;color:#888;font-size:12px;text-align:center;">Sent from your RLM&amp;CO dashboard.</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
