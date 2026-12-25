/** Opens whatever hides these records, scrolls to the first and highlights them all. */
export const revealRecord = (...ids: string[]) =>
  window.dispatchEvent(new CustomEvent("kyp-reveal-anchor", { detail: ids }));

/** Turns any record number into something that can be an element's id. */
export const targetToken = (value: unknown): string =>
  String(value || "record").replace(/[^A-Za-z0-9_-]/g, "-");
export const violationTarget = (id: unknown) => `violation-${targetToken(id)}`;
export const hearingTarget = (id: unknown) => `hearing-${targetToken(id)}`;
export const claimTarget = (documentNumber: unknown) => `ownership-claim-${targetToken(documentNumber)}`;
