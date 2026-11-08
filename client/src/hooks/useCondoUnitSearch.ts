import { useEffect, useRef, useState } from "react";
import { addressUnit, withAddressUnit } from "@shared/addressUnit";
import type { CondoUnitOption, CondoUnitPickerProps } from "@/components/CondoUnitPicker";

interface IdentityResponse {
  applies: boolean;
  pin?: string;
  matchedUnit?: string;
  unitCandidates?: CondoUnitOption[];
  error?: string;
}

/** All search entry points await the same county-backed selection gate. */
export function useCondoUnitSearch() {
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

  const load = async (address: string, version: number) => {
    try {
      const response = await fetch("/api/condo-units", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "include", body: JSON.stringify({ address }),
      });
      if (!response.ok) throw new Error("County unit verification could not be completed. Please retry.");
      const data = await response.json() as IdentityResponse;
      if (version !== requestVersion.current) return;
      if (!data.applies) {
        confirmed.current.add(address);
        setState(previous => ({ ...previous, open: false, isLoading: false }));
        pending.current?.(address);
        pending.current = null;
        return;
      }
      const options = data.unitCandidates || [];
      const exact = options.filter(option => option.unit === addressUnit(address));
      setState({
        open: true, address, options,
        selectedPin: data.pin && exact.length === 1 && exact[0].pin === data.pin ? data.pin : "",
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
      const option = state.options.find(candidate => candidate.pin === state.selectedPin);
      if (!option || state.isLoading) return;
      if (state.options.filter(candidate => candidate.unit === option.unit).length !== 1) return;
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
      void load(state.address, version);
    },
  };
  return { verifyAddress, pickerProps, isVerifying: state.isLoading || state.open };
}
