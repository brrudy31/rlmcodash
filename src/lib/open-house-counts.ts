export const OPEN_HOUSE_COUNT_SELECT = `
  oh.*,
  (SELECT COUNT(*) FROM open_house_signins s WHERE s.open_house_id = oh.id AND s.working_with_agent = 1) AS signin_represented,
  (SELECT COUNT(*) FROM open_house_signins s WHERE s.open_house_id = oh.id AND s.working_with_agent = 0) AS signin_unrepresented
`;

type CountRow = Record<string, unknown>;

/** Digital sign-ins plus the walk-in numbers Ben typed. Those walk-ins are stored on their own columns so a later sign-in cannot wipe them. */
export function applyOpenHouseCounts<T extends CountRow>(row: T): T {
  const signinRep = Number(row.signin_represented ?? 0);
  const signinUnrep = Number(row.signin_unrepresented ?? 0);
  const walkRep = Number(row.walkin_represented ?? 0);
  const walkUnrep = Number(row.walkin_unrepresented ?? 0);
  const neighbors = Number(row.neighbors ?? 0);
  return {
    ...row,
    represented_buyers: signinRep + walkRep,
    unrepresented_buyers: signinUnrep + walkUnrep,
    total_attendees: neighbors + signinRep + signinUnrep + walkRep + walkUnrep,
  };
}
