import { MapLink } from "./MapLink";
import React, { useState } from "react";
import { asPin, formatPin, type NoParcel } from "@shared/parcelSuggestion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ID = "parcel-notice";
export const showParcelNotice = () => document.getElementById(ID)?.scrollIntoView({ behavior: "smooth", block: "center" });

export function PinEntry({ saving, onConfirm, label = "Use this PIN" }: { saving?: boolean; onConfirm: (pin: string) => void; label?: string }) {
  const [typed, setTyped] = useState("");
  const pin = asPin(typed);
  return (
    <form className="kyp-pinentry no-print" onSubmit={event => { event.preventDefault(); if (pin) onConfirm(pin); }}>
      <Input type="text" inputMode="numeric" aria-label="14-digit PIN" placeholder="14-digit PIN, e.g. 17-16-123-456-0000" value={typed}
        onChange={event => setTyped(event.target.value)} data-testid="input-property-pin" />
      <Button type="submit" className="btn-indigo" disabled={!pin || saving} data-testid="button-lookup-tax">{saving ? "Checking…" : label}</Button>
    </form>
  );
}

/** Being closest is not proof, so only a suggestion a City record backs stands out. */
const stands = (option: NoParcel["suggestions"][number], index: number) => index === 0 && option.basis !== "nearest";

/** Shown once near the top of the report. Without onConfirm (a shared report) it only explains. */
export function ParcelNotice({ address, pin, noParcel, alsoHere, saving, onConfirm }: {
  address: string;
  pin?: string | null;
  noParcel?: NoParcel;
  alsoHere?: { pin: string; address: string }[];
  saving?: boolean;
  onConfirm?: (pin: string) => void;
}) {
  if (pin && alsoHere?.length) return (
    <aside id={ID} className="kyp-parcelnote quiet" data-testid="parcel-notice-several">
      <h3>The county has {alsoHere.length + 1} parcels at this address</h3>
      <p>Each parcel has its own PIN, taxes and recorded documents. A house and its side lot can be filed this way. This report reads PIN <b>{formatPin(pin)}</b>.</p>
      <ul>{alsoHere.slice(0, 5).map(other => (
        <li key={other.pin}>
          <span><b><MapLink at={[other.address]}>{other.address}</MapLink></b><span className="pin">PIN {formatPin(other.pin)}</span></span>
          {onConfirm && <Button type="button" variant="outline" size="sm" className="no-print" disabled={saving} onClick={() => onConfirm(other.pin)} data-testid={`button-use-parcel-${other.pin}`}>Read this one instead</Button>}
        </li>
      ))}</ul>
    </aside>
  );
  if (pin || !noParcel) return null;
  const { suggestions, why } = noParcel;
  return (
    <aside id={ID} className="kyp-parcelnote" role="status" data-testid="parcel-notice">
      <h3>No parcel found at this address</h3>
      <p>The county has no parcel filed under {address.split(",")[0]}. Taxes, owner, liens and building details stay blank until a parcel is confirmed.</p>
      <div className="why"><span className="l">Why</span>{why.map(reason => <p key={reason}>{reason}</p>)}</div>
      {suggestions.length > 0 && <>
        <p className="ask">{suggestions.length > 1 ? "It looks like it could be one of these parcels." : "It looks like it could be this parcel."}{onConfirm && " Please confirm yours."}</p>
        <ul>{suggestions.map((option, index) => (
          <li key={`${option.pin}-${index}`}>
            <span>
              <b>{option.address ? <MapLink at={[option.address]}>{option.address}</MapLink> : "No address on file"}</b>
              <span className="pin">{option.pin ? `PIN ${formatPin(option.pin)}` : "Condo building: every unit has its own PIN"}</span>
              <span className="how">{option.basis === "permit" ? `${option.permits} City building permit${option.permits === 1 ? "" : "s"} at this address name${option.permits === 1 ? "s" : ""} this PIN.` : option.basis === "building" ? "The City’s building map puts this address on this lot." : `${index === 0 ? "Closest lot" : "Also close"}: about ${option.feet} ft from where the City places this address.`}</span>
            </span>
            {onConfirm && option.pin && <Button type="button" size="sm" className={`no-print${stands(option, index) ? " btn-indigo" : ""}`} variant={stands(option, index) ? "default" : "outline"} disabled={saving}
              onClick={() => onConfirm(option.pin!)} data-testid={`button-confirm-parcel-${index}`}>Yes, this is it</Button>}
          </li>
        ))}</ul>
      </>}
      {onConfirm && <div className="entry">
        <p>{suggestions.length ? "None of these? Enter your PIN." : "If you know the PIN, enter it."} It is the 14-digit number on the property tax bill and the deed.</p>
        <PinEntry saving={saving} onConfirm={onConfirm} />
      </div>}
    </aside>
  );
}
