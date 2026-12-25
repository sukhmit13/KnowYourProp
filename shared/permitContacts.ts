/** The City's permit file has room for this many people on each permit. */
export const PERMIT_CONTACTS = 15;

export type ContactKind = "contractors" | "design" | "expediters";
const TRADES: Array<[RegExp, string]> = [
  [/GENERAL/, "General Contractor"], [/ELECTRIC/, "Electrical Contractor"], [/PLUMB/, "Plumbing Contractor"],
  [/MASON/, "Masonry Contractor"], [/VENTILATION/, "Ventilation Contractor"], [/REFRIGERATION/, "Refrigeration Contractor"],
  [/^HEAT|HEATING/, "Heating Contractor"], [/ELEVATOR/, "Elevator Contractor"], [/WRECKING/, "Wrecking Contractor"],
  [/ALARM/, "Alarm Contractor"], [/SIGN/, "Sign Contractor"], [/TENT/, "Tent Contractor"], [/CONTRACTOR/, "Other Contractor"],
];

/** On a permit that names nobody else, the applicant is the only lead there is. */
export const ONLY_APPLICANT = "ONLY APPLICANT";
/** Contacts who own, pay for or occupy the building and are not listed as doing anything to it. */
const NOT_WORK = /^((BUILDING |PARTY WALL |PRIOR |REGISTERED |VACANT BUILDING )?OWNER|OWNER OCCUPIED|06OWN|(WEB )?APPLICANT|TENANT|PRIMARY|NOTICE|CONSCNT|MANAGENT|RESP|AEX|.*PAYER|RESIDENT\w+ REAL ESTATE DEV\w*)$/;

/**
 * What the City's contact type says the person did. Everyone listed as working on the building counts,
 * so a label not known here is kept in the City's own words. Null only for owners, applicants, tenants and payers.
 */
export function permitRole(raw: string | null | undefined): { kind: ContactKind; role: string } | null {
  const type = String(raw ?? "").toUpperCase().trim();
  if (!type || NOT_WORK.test(type)) return null;
  if (type === ONLY_APPLICANT) return { kind: "contractors", role: "Permit Applicant, trade not recorded" };
  // Owners who drew the plans or did the work themselves.
  if (/^OWNER AS GENERAL/.test(type)) return { kind: "contractors", role: "Owner as General Contractor" };
  if (/^OWNER AS ARCHITECT & CONTR/.test(type)) return { kind: "contractors", role: "Owner as Architect and Contractor" };
  if (/^OWNER AS ARCHITECT/.test(type)) return { kind: "design", role: "Owner as Architect" };
  if (/^OWNER/.test(type)) return { kind: "contractors", role: /PLUMB/.test(type) ? "Owner Doing Plumbing Work" : /MASON/.test(type) ? "Owner Doing Masonry Work" : "Owner Responsible for Work" };
  if (/ARCHITECT/.test(type)) return { kind: "design", role: /SELF/.test(type) ? "Self-Certified Architect" : "Architect" };
  if (/STRUCTURAL ENGINEER/.test(type)) return { kind: "design", role: "Structural Engineer" };
  if (/ENGINEER/.test(type)) return { kind: "design", role: "Engineer" };
  if (/DESIGN PROFESSIONAL/.test(type)) return { kind: "design", role: "Registered Design Professional" };
  if (/REVIEW FIRM/.test(type)) return { kind: "design", role: "Plan Review Consultant" };
  if (/EXPEDIT/.test(type)) return { kind: "expediters", role: "Permit Expediter" };
  if (/REPRESENTATIVE/.test(type)) return { kind: "expediters", role: "Applicant's Representative" };
  return { kind: "contractors", role: TRADES.find(([word]) => word.test(type))?.[1] ?? type.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) };
}

/** The City types its records in capitals. Only the capitals change. */
export function sentenceCase(raw: string | null | undefined): string {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  return text !== text.toUpperCase() ? text : text.toLowerCase().replace(/(^[a-z])|([.!?]\s+[a-z])/g, c => c.toUpperCase());
}
