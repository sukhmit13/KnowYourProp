import React from "react";

export type CondoUnitCandidate = {
  unit: string;
  pin: string;
  address: string;
};

type CondoUnitNoticeProps = {
  address: string;
  matchedUnit?: string;
  pin?: string;
  error?: string;
  unitCandidates?: CondoUnitCandidate[];
  isLoading?: boolean;
};

const formatPin = (value: string): string => {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 14) return value;

  const base = `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 7)}-${digits.slice(7, 10)}`;
  return digits.slice(10) === "0000" ? base : `${base}-${digits.slice(10)}`;
};

export function CondoUnitNotice({
  address,
  matchedUnit,
  pin,
  error,
  unitCandidates = [],
  isLoading = false,
}: CondoUnitNoticeProps) {
  if (isLoading || (!error && !matchedUnit)) return null;

  if (error) {
    return (
      <aside
        role="alert"
        aria-label="Condo unit identification notice"
        className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
      >
        <p className="font-semibold">County unit identification needs confirmation</p>
        <p className="mt-1">{error}</p>
        <p className="mt-2">
          No unit-specific records should be treated as verified until the PIN is confirmed.
        </p>

        {unitCandidates.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer font-medium underline underline-offset-2">
              Available county units ({unitCandidates.length})
            </summary>
            <ul className="mt-2 space-y-2 pl-5">
              {unitCandidates.map((candidate, index) => (
                <li key={`${candidate.pin}-${candidate.unit}-${index}`}>
                  <span className="font-medium">Unit {candidate.unit}</span>
                  {candidate.pin && (
                    <span className="ml-2">PIN {formatPin(candidate.pin)}</span>
                  )}
                  {candidate.address && (
                    <span className="block text-amber-900/80">{candidate.address}</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-label="Verified county property unit"
      className="rounded-md border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950"
    >
      <p className="font-semibold">Verified county property unit</p>
      <p className="mt-1">
        {address} · Unit {matchedUnit}
      </p>
      {pin && <p className="mt-1">PIN {formatPin(pin)}</p>}
    </aside>
  );
}
