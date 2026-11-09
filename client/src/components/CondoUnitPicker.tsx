import { useId } from "react";
import { AlertCircle, BadgeCheck, Building2, RotateCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface CondoUnitOption {
  unit: string;
  pin: string;
  address: string;
}

export interface CondoUnitPickerProps {
  open: boolean;
  address: string;
  requestedUnit?: string | null;
  options: CondoUnitOption[];
  selectedPin: string;
  isLoading: boolean;
  error?: string;
  onSelectionChange: (pin: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRetry: () => void;
}

function formatPin(pin: string) {
  const digits = pin.replace(/\D/g, "");
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 7)}-${digits.slice(7, 10)}-${digits.slice(10)}`;
  }
  return pin;
}

function normalizeUnit(unit: string) {
  return unit.trim().toUpperCase().replace(/^UNIT\s*/, "").replace(/^#\s*/, "").replace(/\s+/g, "");
}

export function CondoUnitPicker({
  open,
  address,
  requestedUnit,
  options,
  selectedPin,
  isLoading,
  error,
  onSelectionChange,
  onConfirm,
  onCancel,
  onRetry,
}: CondoUnitPickerProps) {
  const selectId = useId();
  const requested = requestedUnit?.trim();
  const requestedFound = requested
    ? options.some((option) => normalizeUnit(option.unit) === normalizeUnit(requested))
    : true;
  const hasSelectedOption = options.some((option) => option.pin === selectedPin);
  const selectedOption = options.find(option => option.pin === selectedPin);
  const uniquelyIdentified = selectedOption && options.filter(option => normalizeUnit(option.unit) === normalizeUnit(selectedOption.unit)).length === 1;
  const uniquelyPinned = selectedOption && options.filter(option => option.pin === selectedOption.pin).length === 1;
  const canConfirm = !isLoading && Boolean(selectedPin) && hasSelectedOption && Boolean(uniquelyIdentified) && Boolean(uniquelyPinned);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[510px] gap-0 overflow-y-auto border-[#eae8e2] bg-[#fffefa] p-0 text-[#292923]"
        data-testid="condo-unit-picker"
      >
        <div className="px-5 pb-5 pt-6 sm:px-7 sm:pb-6 sm:pt-7">
          <DialogHeader className="space-y-3 pr-7 text-left">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#dfe4f2] bg-[#f1f3fa] text-[#2b3a9e]">
              <Building2 aria-hidden="true" className="h-[18px] w-[18px]" />
            </div>
            <div className="space-y-2">
              <p className="font-jbmono text-[10px] font-bold uppercase tracking-[0.14em] text-[#70716b]">
                Property match
              </p>
              <DialogTitle className="font-serif text-[25px] font-normal leading-tight tracking-[-0.025em] text-[#252720] sm:text-[28px]">
                {options.length ? "Which condo unit?" : "Verify property unit"}
              </DialogTitle>
              <DialogDescription className="max-w-[410px] text-[13px] leading-[1.65] text-[#686a64]">
                {options.length
                  ? "County records identify separately assessed condo units at this address. Confirm the unit that matches the property you want to review."
                  : "We couldn't verify the unit list for this address. Retry the lookup or check the address before continuing."}
              </DialogDescription>
            </div>
          </DialogHeader>

          <div className="mt-5 rounded-lg border border-[#eae8e2] bg-[#f8f7f3] px-3.5 py-3">
            <div className="flex items-start gap-2.5">
              <Building2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#777970]" />
              <div className="min-w-0">
                <p className="font-jbmono text-[9px] font-bold uppercase tracking-[0.12em] text-[#898a83]">
                  Search address
                </p>
                <p className="mt-1 break-words text-[13px] font-medium leading-snug text-[#363831]">{address}</p>
              </div>
            </div>
          </div>

          <div className="mt-5">
            <label
              htmlFor={selectId}
              className="mb-2 block font-jbmono text-[10px] font-bold uppercase tracking-[0.12em] text-[#55574f]"
            >
              County-listed unit
            </label>
            <select
              id={selectId}
              value={hasSelectedOption ? selectedPin : ""}
              onChange={(event) => onSelectionChange(event.target.value)}
              disabled={isLoading || options.length === 0}
              className="min-h-12 w-full appearance-auto rounded-lg border border-[#d9d8d1] bg-white px-3.5 py-3 text-[13px] text-[#292923] outline-none transition-colors focus:border-[#2b3a9e] focus:ring-2 focus:ring-[#2b3a9e]/15 disabled:cursor-not-allowed disabled:bg-[#f3f2ee] disabled:text-[#85867f]"
              data-testid="select-condo-unit"
              aria-describedby={`${selectId}-help`}
            >
              <option value="">Choose a unit</option>
              {options.map((option) => (
                <option
                  key={`${option.pin}-${option.unit}`}
                  value={option.pin}
                  disabled={options.filter(candidate => normalizeUnit(candidate.unit) === normalizeUnit(option.unit)).length !== 1
                    || options.filter(candidate => candidate.pin === option.pin).length !== 1}
                >
                  Unit {option.unit} · PIN {formatPin(option.pin)}
                  {option.address.trim() && option.address.trim() !== address.trim()
                    ? ` · ${option.address}`
                    : ""}
                </option>
              ))}
            </select>
            <p id={`${selectId}-help`} className="mt-2 text-[11px] leading-relaxed text-[#777970]">
              Match the unit shown in your listing or purchase documents.
            </p>
          </div>

          {requested && !requestedFound && options.length > 0 && !error && !isLoading && (
            <div className="mt-4 flex gap-2.5 rounded-lg border border-[#ead9b6] bg-[#fbf6ea] px-3.5 py-3 text-[#625338]" role="status">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#9b7735]" />
              <div>
                <p className="text-[12px] font-semibold">Unit “{requested}” was not found in county records.</p>
                <p className="mt-1 text-[11px] leading-relaxed">
                  Choosing a different county-listed unit does not verify that it is an alias for the unit in your listing.
                </p>
              </div>
            </div>
          )}

          {isLoading && (
            <div className="mt-4 space-y-2" aria-live="polite" aria-label="Loading county unit records">
              <div className="h-3 w-2/3 animate-pulse rounded bg-[#e9e7e0]" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-[#efede7]" />
            </div>
          )}

          {!isLoading && error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#ead2cd] bg-[#fbf2ef] px-3.5 py-3" role="alert">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#a84436]" />
              <p className="text-[12px] leading-relaxed text-[#7c382e]">{error}</p>
            </div>
          )}

          {!isLoading && !error && options.length === 0 && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#eae8e2] bg-[#f8f7f3] px-3.5 py-3">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#777970]" />
              <p className="text-[12px] leading-relaxed text-[#686a64]">
                No county unit records are available for this address yet. Try the lookup again before continuing.
              </p>
            </div>
          )}
        </div>

        <div className="border-t border-[#eae8e2] bg-[#fbfaf7] px-5 py-4 sm:px-7">
          <div className="mb-4 flex items-start gap-2 border-l-2 border-[#2b3a9e]/45 pl-3">
            <BadgeCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#2b3a9e]" />
            <p className="text-[11px] leading-relaxed text-[#686a64]">
              <span className="font-semibold text-[#41433d]">County source: Cook County property records.</span>{" "}
              The PIN identifies the county record; it does not independently confirm a listing’s unit alias.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            {(error || options.length === 0) && (
              <Button
                type="button"
                variant="outline"
                onClick={onRetry}
                disabled={isLoading}
                className="min-h-10 flex-1 border-[#d9d8d1] bg-white text-[#454740] hover:bg-[#f4f3ef] sm:flex-none"
                data-testid="retry-condo-units"
              >
                <RotateCw aria-hidden="true" className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
                Retry lookup
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              className="min-h-10 flex-1 border-[#d9d8d1] bg-white text-[#454740] hover:bg-[#f4f3ef] sm:flex-none"
              data-testid="cancel-condo-unit"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={onConfirm}
              disabled={!canConfirm}
              className="min-h-10 flex-1 border-[#2b3a9e] bg-[#2b3a9e] text-white hover:bg-[#3446bd] sm:flex-none"
              data-testid="confirm-condo-unit"
            >
              Confirm unit
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
