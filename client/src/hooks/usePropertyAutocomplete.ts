import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { buildingAddressKey, withAddressUnit, withoutAddressUnit } from "@shared/addressUnit";
import { useGeocodeAutocomplete } from "@/hooks/use-runs";
import { formatPin } from "@shared/parcelSuggestion";
import { forgetPin, rememberPin } from "@/lib/pinSearch";
import { condoUnitQueryKey, normalizeCountyUnit, type CondoIdentityResponse } from "@/hooks/condoUnitVerification";

export interface PropertySuggestion {
  address: string;
  kind: "building" | "unit";
  selectable: boolean;
  identity?: string;
  pinIdentity?: string;
  /** The exact parcel this row stands for, when the address alone does not say. */
  pin?: string;
  detail?: string;
}

/** Call when a row is picked, so the new report reads that parcel. */
export const keepParcel = (row: PropertySuggestion) => row.pin ? rememberPin(row.address, row.pin) : forgetPin();

const MAX_CANDIDATE_BUILDINGS = 5;
const DEBOUNCE_MS = 220;

export function usePropertyAutocomplete(query: string, enabled = true) {
  const [debouncedQuery, setDebouncedQuery] = useState(query.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const geocoder = useGeocodeAutocomplete(enabled ? debouncedQuery : "");
  const buildings = useMemo(() => {
    const seen = new Set<string>();
    return (geocoder.data || [])
      .filter(item => typeof item.address === "string" && item.address.trim())
      .filter(item => {
        const key = buildingAddressKey(item.address);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, MAX_CANDIDATE_BUILDINGS);
  }, [geocoder.data]);

  const verification = useQueries({
    queries: buildings.map(building => ({
      queryKey: condoUnitQueryKey(building.address),
      enabled: enabled && !building.pin && debouncedQuery.length >= 3,
      staleTime: 5 * 60 * 1000,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const address = withoutAddressUnit(building.address).trim();
        const response = await fetch("/api/condo-units", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ address }),
          signal,
        });
        if (!response.ok) throw new Error("County unit verification unavailable");
        return await response.json() as CondoIdentityResponse;
      },
    })),
  });

  const suggestions = useMemo(() => {
    const rows: PropertySuggestion[] = [];
    buildings.forEach((building, index) => {
      // A PIN is already one exact parcel, unit included.
      if (building.pin) {
        rows.push({ address: building.address, kind: "unit", selectable: true, pin: building.pin, detail: `PIN ${formatPin(building.pin)}` });
        return;
      }
      const identity = verification[index]?.data;
      if (identity?.parcels?.length) {
        const address = withoutAddressUnit(building.address);
        for (const { pin, unit, vacant } of identity.parcels) rows.push({
          address, kind: "unit", selectable: true, pin,
          detail: [unit && (unit === "HSE" ? "House (HSE)" : `Unit ${unit}`), vacant && "Vacant lot", `PIN ${formatPin(pin)}`].filter(Boolean).join(" · "),
        });
        return;
      }
      if (!identity?.applies || !identity.unitCandidates?.length) {
        rows.push({
          address: building.address, kind: "building",
          selectable: !verification[index]?.isLoading,
        });
        return;
      }
      const base = withoutAddressUnit(building.address);
      for (const option of identity.unitCandidates.filter(candidate => Boolean(candidate.pin))) {
        rows.push({
          address: withAddressUnit(base, option.unit),
          kind: "unit",
          selectable: true,
          identity: `${buildingAddressKey(building.address)}:${normalizeCountyUnit(option.unit)}`,
          pinIdentity: `${buildingAddressKey(building.address)}:${option.pin}`,
        });
      }
    });
    const unitCounts = new Map<string, number>();
    const pinCounts = new Map<string, number>();
    rows.forEach(row => {
      if (!row.identity) return;
      unitCounts.set(row.identity, (unitCounts.get(row.identity) || 0) + 1);
      if (row.pinIdentity) pinCounts.set(row.pinIdentity, (pinCounts.get(row.pinIdentity) || 0) + 1);
    });
    const labelCounts = new Map<string, number>();
    rows.forEach(row => {
      if (row.pin) return;
      const label = row.address.trim().toUpperCase().replace(/\s+/g, " ");
      labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
    });
    return rows.map(row => ({
      ...row,
      selectable: row.selectable && (!!row.pin || ((!row.identity || unitCounts.get(row.identity) === 1)
        && (!row.pinIdentity || pinCounts.get(row.pinIdentity) === 1)
        && labelCounts.get(row.address.trim().toUpperCase().replace(/\s+/g, " ")) === 1)),
    }));
  }, [buildings, verification]);

  const isLoadingUnits = verification.some(query => query.isLoading);
  const hasVerificationError = verification.some(query => query.isError);
  return {
    suggestions: query.trim() === debouncedQuery && enabled ? suggestions : [],
    isLoading: geocoder.isLoading || isLoadingUnits,
    isLoadingGeocoder: geocoder.isLoading,
    hasVerificationError,
    refetch: geocoder.refetch,
  };
}
