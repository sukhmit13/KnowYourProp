import { Check, Clock3, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { CALCULATOR_CHAT_FIELDS, type CalculatorChatProposal } from "@shared/calculatorChat";

interface CalculatorChatProposalCardProps {
  proposal: CalculatorChatProposal;
  status: "pending" | "applying" | "applied" | "declined" | "expired";
  error?: string | null;
  onApply: () => void;
  onDecline: () => void;
}

function formatValue(value: number | null, unit: string) {
  if (value === null) return "Unknown";
  const formatted = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);

  if (unit === "$") return `$${formatted}`;
  if (unit === "%") return `${formatted}%`;
  if (unit.startsWith("$/")) return `$${formatted}${unit.slice(1)}`;
  return `${formatted} ${unit}`;
}

const statusCopy = {
  applying: "Applying these assumptions…",
  applied: "Changes applied to your calculator.",
  declined: "Proposal declined. Your current values were kept.",
  expired: "This proposal is no longer available. Your values were not changed.",
} as const;

export function CalculatorChatProposalCard({
  proposal,
  status,
  error,
  onApply,
  onDecline,
}: CalculatorChatProposalCardProps) {
  const pending = status === "pending";

  return (
    <section
      aria-labelledby="calculator-proposal-title"
      aria-describedby="calculator-proposal-note"
      className="my-3 overflow-hidden rounded-xl border border-[#d7dfd7] bg-[#fbfcf8] text-[#24352f] shadow-[0_5px_18px_rgba(44,64,52,0.07)]"
      data-testid="calculator-chat-proposal"
    >
      <div className="border-b border-[#e3e9e1] bg-[#f2f6ef] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e1eadf] text-[#45634e]">
            <ShieldCheck aria-hidden="true" size={15} />
          </span>
          <div className="min-w-0">
            <h3 id="calculator-proposal-title" className="text-sm font-semibold tracking-[-0.01em]">
              Review these calculator changes
            </h3>
            <p id="calculator-proposal-note" className="mt-1 text-xs leading-relaxed text-[#64736a]">
              These are your assumptions, not county-record values. Nothing changes until you confirm.
            </p>
          </div>
        </div>
      </div>

      <div className="px-4 py-3">
        <div className="sr-only" id="calculator-change-heading">Proposed calculator value changes</div>
        <ul aria-labelledby="calculator-change-heading" className="divide-y divide-[#e9ede7]">
          {proposal.changes.map((change) => {
            const field = CALCULATOR_CHAT_FIELDS[change.field];
            return (
              <li key={change.field} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20px_minmax(0,1fr)] sm:items-center">
                <span className="col-span-2 text-xs font-medium text-[#43544a] sm:col-span-1">
                  {field.label}
                </span>
                <span className="text-xs tabular-nums text-[#78847c] sm:text-right">
                  {formatValue(change.before, field.unit)}
                </span>
                <span aria-hidden="true" className="hidden text-center text-[#96a198] sm:block">→</span>
                <span className="text-right text-xs font-semibold tabular-nums text-[#304d39] sm:text-left">
                  <span className="sm:hidden" aria-hidden="true">→ </span>
                  {formatValue(change.value, field.unit)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-[#e8ede6] px-4 py-3">
        {status !== "pending" && (
          <div
            role={status === "applying" ? "status" : "status"}
            aria-live="polite"
            className={`mb-3 flex items-start gap-2 text-xs leading-relaxed ${
              status === "applied" ? "text-[#3f6848]" :
              status === "declined" || status === "expired" ? "text-[#68736b]" :
              "text-[#526b59]"
            }`}
          >
            {status === "applying" ? (
              <LoaderCircle aria-hidden="true" size={14} className="mt-0.5 shrink-0 animate-spin" />
            ) : status === "applied" ? (
              <Check aria-hidden="true" size={14} className="mt-0.5 shrink-0" />
            ) : status === "expired" ? (
              <Clock3 aria-hidden="true" size={14} className="mt-0.5 shrink-0" />
            ) : (
              <X aria-hidden="true" size={14} className="mt-0.5 shrink-0" />
            )}
            <span>{statusCopy[status]}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="mb-3 rounded-md border border-[#ead3c9] bg-[#fbf2ed] px-2.5 py-2 text-xs leading-relaxed text-[#8b4937]">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onDecline}
            disabled={!pending}
            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#d5ded4] bg-transparent px-3 py-2 text-xs font-medium text-[#526157] transition-colors hover:bg-[#f0f4ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8b70] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="button-keep-calculator-values"
          >
            Keep current values
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={!pending}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#45684d] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#38583f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8b70] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="button-apply-calculator-changes"
          >
            {status === "applying" && <LoaderCircle aria-hidden="true" size={13} className="animate-spin" />}
            Apply changes
          </button>
        </div>
      </div>
    </section>
  );
}
