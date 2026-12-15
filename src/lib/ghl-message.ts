export async function sendHighLevelMessage(apiKey: string, input: {
  contactId: string;
  channel: 'sms' | 'email';
  message: string;
  subject?: string;
  html?: string;
}): Promise<void> {
  const body = input.channel === 'sms'
    ? { type: 'SMS', contactId: input.contactId, message: input.message }
    : {
        type: 'Email',
        contactId: input.contactId,
        subject: input.subject || 'Following up',
        html: input.html || `<p>${input.message}</p>`,
        message: input.message,
      };
  const res = await fetch('https://services.leadconnectorhq.com/conversations/messages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Version: '2021-04-15',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HighLevel ${res.status}: ${text.slice(0, 240)}`);
  }
}
