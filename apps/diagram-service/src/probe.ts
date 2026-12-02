export interface Identity { database: string; role: string }

/** One lightweight readiness query that also proves which database and role the live connection really uses. */
export function identityProbe(query: () => Promise<{ db: string; role: string }[]>, expected: Identity) {
  return async (): Promise<void> => {
    const [row] = await query();
    if (!row || row.db !== expected.database || row.role !== expected.role) throw new Error('Unexpected database identity');
  };
}
