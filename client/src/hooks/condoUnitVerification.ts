import type { QueryClient } from "@tanstack/react-query";
import { addressUnit, buildingAddressKey, withoutAddressUnit } from "@shared/addressUnit";
import type { CondoUnitOption } from "@/components/CondoUnitPicker";

export interface CondoIdentityResponse {
  applies: boolean;
  pin?: string;
  matchedUnit?: string;
  unitCandidates?: CondoUnitOption[];
  error?: string;
  parcels?: { pin: string; unit: string | null; vacant: boolean }[];
}

export function condoUnitQueryKey(address: string) {
  return ["/api/condo-units", buildingAddressKey(address)] as const;
}

export async function fetchCondoIdentity(
  queryClient: QueryClient,
  address: string,
  force = false,
): Promise<CondoIdentityResponse> {
  const buildingAddress = withoutAddressUnit(address).trim();
  if (!buildingAddress || !buildingAddressKey(buildingAddress)) {
    throw new Error("Enter a complete property address.");
  }
  if (force) {
    await queryClient.invalidateQueries({ queryKey: condoUnitQueryKey(buildingAddress), exact: true });
  }
  const identity = await queryClient.fetchQuery({
    queryKey: condoUnitQueryKey(buildingAddress),
    staleTime: force ? 0 : 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/condo-units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ address: buildingAddress }),
        signal,
      });
      if (!response.ok) throw new Error("County unit verification could not be completed. Please retry.");
      return await response.json() as CondoIdentityResponse;
    },
  });
  // A building-only response cannot authorize ignoring a typed apartment:
  // the server checks its single-PIN classification only when given the unit.
  if (!identity.applies && (addressUnit(address) || /(?:\b(?:UNIT|APT|APARTMENT|STE|SUITE)\b|#)/i.test(address))) {
    const response = await fetch("/api/condo-units", {
      method: "POST", headers: { "Content-Type": "application/json" },
      credentials: "include", body: JSON.stringify({ address }),
    });
    if (!response.ok) throw new Error("County unit verification could not be completed. Please retry.");
    return await response.json() as CondoIdentityResponse;
  }
  return identity;
}

export function normalizeCountyUnit(unit: string) {
  return unit.trim().toUpperCase();
}

export function uniquelyVerifiedUnit(
  options: CondoUnitOption[],
  requestedUnit: string | null,
  responsePin?: string,
): CondoUnitOption | null {
  if (!requestedUnit) return null;
  const normalized = normalizeCountyUnit(requestedUnit);
  const matching = options.filter(option => normalizeCountyUnit(option.unit) === normalized);
  if (matching.length !== 1 || !matching[0].pin) return null;
  if (options.filter(option => option.pin === matching[0].pin).length !== 1) return null;
  if (responsePin && responsePin !== matching[0].pin) return null;
  return matching[0];
}

