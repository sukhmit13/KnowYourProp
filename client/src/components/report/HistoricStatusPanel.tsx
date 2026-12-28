import { MapLink } from "./MapLink";
import {
  HISTORIC_SOURCES, anyListed, anyUnchecked, demolitionDelay, historicFacts, isDesignated, surveyColor,
  type HistoricStatus, type Listed,
} from "@shared/historicStatus";

const day = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null;
const ANSWER: Record<Listed, string> = { yes: "Yes", no: "No", unknown: "Not checked" };
/** What the City's survey page says the two highest colors mean. */
const COLOR_MEANS: Record<string, string> = {
  Red: "Potentially significant to the city, the state or the nation.",
  Orange: "Potentially significant to the surrounding community.",
};
const SHOWN = 6;

function Fact({ label, value, note }: { label: string; value: string | number | null | undefined; note?: string | null }) {
  if (!value) return null;
  return <div className="kyp-fact"><div className="kyp-fl">{label}</div><div className="kyp-fv">{value}</div>{note && <div className="kyp-fs">{note}</div>}</div>;
}
const Source = ({ of }: { of: { label: string; url: string } }) => <a href={of.url} target="_blank" rel="noopener noreferrer">{of.label}</a>;

/** The City's four historic lists for this property: data only, with each list kept separate. */
export function HistoricStatusPanel({ status, countyYear }: { status: HistoricStatus; countyYear?: number | string | null }) {
  const { landmark, district, register, survey } = status;
  // Every list was checked and none has it: one line is enough, and it says what was checked.
  if (!anyListed(status) && !anyUnchecked(status) && !survey.items.length && !status.otherParcels?.length) return (
    <div data-testid="historic-none">
      <p className="kyp-note"><b>Checked, not listed.</b> Not a Chicago Landmark, not in a Chicago Landmark district, not on the National Register, and no rating in the City's historic survey.</p>
      <div className="kyp-src">Sources: <Source of={HISTORIC_SOURCES.landmark} /> · <Source of={HISTORIC_SOURCES.register} /> · <Source of={HISTORIC_SOURCES.survey} /></div>
    </div>
  );
  const color = surveyColor(status);
  const delay = demolitionDelay(status);
  const listed = register.items.find((r) => !r.district) ?? register.items[0];
  const rest = survey.items.length - SHOWN;
  const blocks = [
    { key: "landmark", label: "Chicago Landmark", list: landmark.status, value: ANSWER[landmark.status], detail: landmark.items[0]?.name },
    { key: "district", label: "Chicago Landmark district", list: district.status, value: ANSWER[district.status], detail: district.items.map((d) => d.name).join(", ") },
    { key: "register", label: "National Register", list: register.status, value: ANSWER[register.status], detail: listed && [listed.district ? `District: ${listed.name}` : listed.name, listed.nationalLandmark && "National Historic Landmark"].filter(Boolean).join(" · ") },
    { key: "survey", label: "City historic survey", list: survey.status, value: color ?? (survey.items.length ? "Demolished" : survey.status === "no" ? "No rating" : ANSWER[survey.status]),
      detail: color ? COLOR_MEANS[color] : undefined },
  ];
  return (
    <div className="seccard space-y-3" data-testid="landmark-section-body">
      {anyUnchecked(status) && (
        <div className="kyp-caveat" data-testid="historic-unchecked">
          <b>Not every list could be checked.</b> The City's map did not answer, or did not tie this address to one lot. "Not checked" does not mean "no".
        </div>
      )}
      <div className="kyp-blocks four" data-testid="landmark-hero-facts">
        {blocks.map((b) => (
          <div className={`kyp-block ${b.list === "yes" ? "ind" : "slate"}`} key={b.key} data-testid={`historic-${b.key}`}>
            <div className="bv">{b.value}</div>
            <div><div className="bl">{b.label}</div>{b.detail && <div className="bd">{b.detail}</div>}</div>
          </div>
        ))}
      </div>

      {landmark.items.map((item) => (
        <div className="kyp-facts bold" key={`l-${item.id ?? item.name}`} data-testid="historic-landmark-record">
          <Fact label="Landmark" value={item.name} note={item.id && `City ID ${item.id}`} />
          <Fact label="Designated" value={day(item.designated)} />
          <Fact label="Built" value={item.built} />
          <Fact label="Architect" value={/^unknown$/i.test(item.architect ?? "") ? null : item.architect} />
          <Fact label="Address on record" value={item.address} />
        </div>
      ))}
      {district.items.map((item) => (
        <div className="kyp-facts bold" key={`d-${item.id ?? item.name}`} data-testid="historic-district-record">
          <Fact label="Landmark district" value={item.name} note={item.id && `City ID ${item.id}`} />
          <Fact label="Designated" value={day(item.designated)} />
          <Fact label="Contributing building" value="Not stated" note="The City's map does not say" />
        </div>
      ))}
      {survey.items.slice(0, SHOWN).map((b, i) => (
        <div className="kyp-facts bold" key={`s-${i}`} data-testid="historic-survey-record">
          <div className="kyp-fact"><div className="kyp-fl">Survey rating</div><div className="kyp-fv"><span className={`kyp-chrsw ${b.color.toLowerCase()}`} />{b.color}</div>{b.demolished && <div className="kyp-fs">Marked demolished, or cleared for it</div>}</div>
          <Fact label="Address on record" value={b.address} />
          <Fact label="Name" value={b.name} />
          <Fact label="Built, per survey" value={b.year ?? (b.decade ? `${b.decade}s` : null)} note={countyYear && survey.items.length === 1 ? `County record: ${countyYear}` : null} />
        </div>
      ))}
      {rest > 0 && <div className="kyp-caveat" data-testid="historic-survey-more">{rest} more surveyed {rest === 1 ? "building stands" : "buildings stand"} on this same lot.</div>}

      {(delay || isDesignated(status)) && (
        <div className="kyp-facts bold" data-testid="historic-city-rule">
          {delay
            ? <Fact label="Demolition permit" value="Hold of up to 90 days" note="Municipal Code § 14A-4-407.6" />
            : <Fact label="Permits" value="Landmark review" note="The City's Historic Preservation Division reviews permits for landmarks and landmark districts" />}
        </div>
      )}
      {status.otherParcels?.map((parcel) => (
        <div className="kyp-caveat" key={parcel.address} data-testid="historic-other-parcel"><b><MapLink at={[parcel.address]}>{parcel.address}</MapLink></b>, another parcel in this site: {historicFacts(parcel).join(" · ")}.</div>
      ))}

      <div className="kyp-src">
        A survey rating is not a landmark designation. The City's survey map covers red and orange buildings with few exceptions, and may color a whole row when only part was rated.
        {" "}Sources: <Source of={HISTORIC_SOURCES.landmark} /> · <Source of={HISTORIC_SOURCES.register} /> · <Source of={HISTORIC_SOURCES.survey} />
        {delay && <> · <Source of={HISTORIC_SOURCES.delay} /></>}
        {isDesignated(status) && <> · <Source of={HISTORIC_SOURCES.review} /></>}
      </div>
    </div>
  );
}

/** Neither library offers a link straight to one address, so both open at the Chicago maps. */
export const FireMapLinks = () => (
  <p className="kyp-src flow" data-testid="fire-insurance-maps">
    What stood here before: old fire insurance maps drew each building on a block, with its material, height and use. <a href="https://www.loc.gov/collections/sanborn-maps/?fa=location:chicago" target="_blank" rel="noopener noreferrer">Library of Congress</a> (free, sorted by volume) · <a href="https://chipublib.org/resource/illinois-fire-insurance-maps-online-fimo" target="_blank" rel="noopener noreferrer">Chicago Public Library</a> (search by address, library card needed).
  </p>
);
