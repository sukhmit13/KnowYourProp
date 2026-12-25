export const DEBT_RECONCILIATION_VERSION = 5;

export function isCurrentDebtSnapshot(snap: { schema_version?: number; reconciliation_version?: number } | null | undefined) {
  return snap?.schema_version === 4 && snap.reconciliation_version === DEBT_RECONCILIATION_VERSION;
}
