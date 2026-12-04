/**
 * Pure labels for the command center. Client-safe: no node imports, so client
 * components import from here rather than from state.ts (which reads files).
 */
export const STUCK_LABEL: Record<string, string> = {
  client: 'on client',
  customer: 'on customer',
  us: 'on us',
  decision: 'on decision',
  capacity: 'on eng capacity',
  vendor: 'on vendor / IT',
  unowned: 'unowned',
};

export function stuckLabel(where: string | undefined): string {
  if (!where) return STUCK_LABEL.us;
  return STUCK_LABEL[where] ?? `on ${where}`;
}
