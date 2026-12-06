export type RecordSortField = 'created_at' | 'pull_quote' | 'verification_tier';

export function escapePostgresLikeLiteral(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function matchesLiteralSubstring(text: string | null | undefined, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (text ?? '').toLowerCase().includes(needle);
}
