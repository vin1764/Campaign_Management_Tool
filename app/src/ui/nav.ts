import type { AppState } from '../state/useApp';

export type Page = 'overview' | 'channels' | 'diagnose' | 'manage' | 'settings';
export const PAGES: { id: Page; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'channels', label: 'Channels' }, { id: 'diagnose', label: 'Diagnose' }, { id: 'manage', label: 'Manage' }, { id: 'settings', label: 'Settings' },
];

/** names offered for owners / "You": campaign owners in the data, task owners, plus generic roles */
export function peopleNames(st: AppState): string[] {
  const set = new Set<string>([st.me, 'Growth lead', 'Volunteer', ...st.plan.owners, ...st.plan.bets.map(b => b.owner).filter((x): x is string => !!x)]);
  for (const c of st.ds.tables.campaigns) if (c.owner_name) set.add(String(c.owner_name));
  for (const t of st.ws.tasks) if (t.owner) set.add(t.owner);
  return [...set].sort((a, b) => a.localeCompare(b));
}
