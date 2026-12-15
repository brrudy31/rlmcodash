export const LEAD_SCORE_MAX = 8;

/** ASAP and pre-approval outrank a browser who only checked "looking to buy". */
export function scoreLead(input: {
  isPreApproved: boolean;
  workingWithAgent: boolean;
  hasHomeToBuy: boolean;
  hasHomeToSell: boolean;
  buyTimeline?: string | null;
}): number {
  let score = 0;
  if (input.isPreApproved) score += 2;
  if (!input.workingWithAgent) score += 2;
  if (input.hasHomeToBuy) score += 1;
  if (input.hasHomeToSell) score += 1;
  const timeline = input.buyTimeline || '';
  if (timeline.startsWith('ASAP')) score += 2;
  else if (timeline.startsWith('3')) score += 1;
  return score;
}

export function leadTier(score: number): string {
  if (score >= 4) return 'Hot Lead';
  if (score >= 2) return 'Warm Lead';
  return 'Cold Lead';
}
