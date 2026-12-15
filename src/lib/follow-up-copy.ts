export type FollowStep = 'manual' | 'same_day' | 'day_2' | 'day_7';

export function followUpCopy(input: {
  firstName: string;
  address: string;
  city: string;
  timeline: string | null;
  step: FollowStep;
}): { sms: string; subject: string; html: string } {
  const name = input.firstName.trim() || 'there';
  const place = input.address || input.city || 'the open house';
  const asap = (input.timeline || '').startsWith('ASAP');
  const browsing = (input.timeline || '') === 'Just browsing';

  const smsByStep: Record<FollowStep, string> = {
    manual: asap
      ? `Hi ${name}, this is Ben with RLM&CO. Thanks for coming by ${place}. If you want to see a couple more like it this week, text me back.`
      : browsing
        ? `Hi ${name}, this is Ben with RLM&CO. Thanks for stopping by ${place}. No rush at all. If you want the local picture when you're ready, I'm here.`
        : `Hi ${name}, this is Ben with RLM&CO. Thanks for coming by ${place}. Happy to send a few similar homes whenever you want them.`,
    same_day: asap
      ? `Hi ${name}, this is Ben with RLM&CO. Thanks for coming by ${place} today. If you want to see more this week, text me a time.`
      : `Hi ${name}, this is Ben with RLM&CO. Thanks for coming by ${place} today. Text me if you want similar homes in ${input.city || 'the area'}.`,
    day_2: `Hi ${name}, Ben again. Still thinking about ${place}? I can pull two or three similar listings in ${input.city || 'the area'}.`,
    day_7: `Hi ${name}, Ben with RLM&CO checking in once more about your search${input.city ? ` around ${input.city}` : ''}. If the timing is off, no need to reply.`,
  };

  const sms = smsByStep[input.step];
  const subject = input.step === 'day_7'
    ? `Checking in, ${name}`
    : `Thanks for visiting ${place}`;
  const html = `<p>${sms.replace(/\n/g, '<br>')}</p><p>Ben<br>RLM&amp;CO</p>`;
  return { sms, subject, html };
}
