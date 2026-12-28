import React from "react";
import { mapsSearch } from "@shared/mapLink";

/** Every address and business in the report opens on Google Maps. `at` is the name, the address or both. */
export const MapLink = ({ at, children }: { at: Array<string | null | undefined>; children: React.ReactNode }) =>
  <a className="kyp-maplk" href={mapsSearch(...at)} target="_blank" rel="noopener noreferrer">{children}</a>;
