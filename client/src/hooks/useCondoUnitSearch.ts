import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { addressUnit, withAddressUnit } from "@shared/addressUnit";
import type { CondoUnitOption, CondoUnitPickerProps } from "@/components/CondoUnitPicker";
import { fetchCondoIdentity, normalizeCountyUnit, uniquelyVerifiedUnit } from "@/hooks/condoUnitVerification";

/** All search entry points await the same county-backed selection gate. */
export function useCondoUnitSearch() {
  const queryClient = useQueryClient();
  const [state, setState] = useState({
    open: false, address: "", options: [] as CondoUnitOption[], selectedPin: "",
    isLoading: false, error: undefined as string | undefined,
  });
  const pending = useRef<((value: string | null) => void) | null>(null);
  const requestVersion = useRef(0);
  const confirmed = useRef(new Set<string>());
  const activeAddress = useRef<string | null>(null);
  const activeSearch = useRef<Promise<string | null> | null>(null);

  useEffect(() => () => {
    requestVersion.current++;
    pending.current?.(null);
    pending.current = null;
  }, []);

  const load = async (address: string, version: number, force = false) => {
    try {
      const data = await fetchCondoIdentity(queryClient, address, force);
      if (version !== requestVersion.current) return;
      if (!data.applies) {
        confirmed.current.add(address);
        setState(previous => ({ ...previous, open: false, isLoading: false }));
        pending.current?.(address);
        pending.current = null;
        return;
      }
      const options = data.unitCandidates || [];
      const exact = uniquelyVerifiedUnit(options, addressUnit(address), data.pin);
      if (exact) {
        const verifiedAddress = withAddressUnit(address, exact.unit);
        confirmed.current.add(verifiedAddress);
        setState(previous => ({ ...previous, open: false, isLoading: false }));
        pending.current?.(verifiedAddress);
        pending.current = null;
        return;
      }
      const matching = options.filter(option => option.unit === addressUnit(address));
      setState({
        open: true, address, options,
        selectedPin: data.pin && matching.length === 1 && matching[0].pin === data.pin ? data.pin : "",
        isLoading: false,
        error: options.length ? undefined : data.error || "No county condo units could be verified. Retry or check the address.",
      });
    } catch (error) {
      if (version !== requestVersion.current) return;
      setState({ open: true, address, options: [], selectedPin: "", isLoading: false,
        error: error instanceof Error ? error.message : "County unit verification failed. Please retry." });
    }
  };

  const verifyAddress = (address: string): Promise<string | null> => {
    const unit = addressUnit(address);
    const input = unit ? withAddressUnit(address, unit) : address.trim();
    if (confirmed.current.has(input)) return Promise.resolve(input);
    if (activeAddress.current === input && activeSearch.current) return activeSearch.current;
    pending.current?.(null);
    const version = ++requestVersion.current;
    activeAddress.current = input;
    setState({ open: false, address: input, options: [], selectedPin: "", isLoading: true, error: undefined });
    const promise = new Promise<string | null>(resolve => { pending.current = resolve; });
    activeSearch.current = promise;
    // The location is asked for next, in these same words. Start it now, so it is ready when the unit check is.
    void fetch(api.geocoding.lookup.path, {
      method: api.geocoding.lookup.method, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: input }), credentials: "include",
    }).catch(() => {});
    void load(input, version);
    void promise.then(() => {
      if (activeSearch.current === promise) {
        activeAddress.current = null;
        activeSearch.current = null;
      }
    });
    return promise;
  };

  const pickerProps: CondoUnitPickerProps = {
    ...state, requestedUnit: addressUnit(state.address),
    onSelectionChange: selectedPin => setState(previous => ({ ...previous, selectedPin })),
    onConfirm: () => {
      const matchingPins = state.options.filter(candidate => candidate.pin === state.selectedPin);
      const option = matchingPins.length === 1 ? matchingPins[0] : undefined;
      if (!option || state.isLoading) return;
      if (state.options.filter(candidate => normalizeCountyUnit(candidate.unit) === normalizeCountyUnit(option.unit)).length !== 1) return;
      const address = withAddressUnit(state.address, option.unit);
      confirmed.current.add(address);
      setState(previous => ({ ...previous, open: false }));
      pending.current?.(address);
      pending.current = null;
    },
    onCancel: () => {
      ++requestVersion.current;
      activeAddress.current = null;
      activeSearch.current = null;
      setState(previous => ({ ...previous, open: false, isLoading: false }));
      pending.current?.(null);
      pending.current = null;
    },
    onRetry: () => {
      const version = ++requestVersion.current;
      setState(previous => ({ ...previous, isLoading: true, error: undefined }));
      void load(state.address, version, true);
    },
  };
  return { verifyAddress, pickerProps, isVerifying: state.isLoading || state.open };
}
