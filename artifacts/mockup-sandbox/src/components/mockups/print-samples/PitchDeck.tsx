import { useMemo, useState, type ReactNode } from "react";
import { ExportControls } from "./_shared/ExportControls";
import { allIds, groups, sample, SAMPLE_NOTICE } from "./_shared/sampleData";
import { BrandLogo } from "./BrandLogo";
import "./_pitch.css";

type ChildId = (typeof allIds)[number];

function formatNumber(value: number) {
  return value.toLocaleString("en-US");
}

function Kicker({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return <div className="pitch-kicker"><span className="pitch-logo-backing"><BrandLogo size={26} whiteOutline={dark} /></span>{children}</div>;
}

function SheetFooter({ page }: { page: number }) {
  return <div className="slide-footer">
    <span className="sample-notice">{SAMPLE_NOTICE}</span>
    <span>KNOW YOUR PROPERTY&nbsp;&nbsp; / &nbsp;&nbsp;{String(page).padStart(2, "0")}</span>
  </div>;
}

function Qualification({ children }: { children: ReactNode }) {
  return <div className="qualifier">
    <span className="qualifier-mark" />
    <span>{children} Illustrative provenance placement only; no assertion that these figures came from actual county or provider records. Not an offering memorandum or seller-authorized offering.</span>
  </div>;
}

function PropertySlide({ ids }: { ids: ChildId[] }) {
  const facts = ids.includes("property-facts");
  const zoning = ids.includes("zoning-envelope");
  return <>
    <h2 className="slide-title">The physical frame, then the zoning frame.</h2>
    <p className="slide-deck">A compact read of the illustrative property dimensions and the supplied zoning figures.</p>
    <div className="slide-body">
      <div>
        {facts && <div className="figure-pair">
          <div className="figure"><span className="figure-label">Land area</span><strong className="figure-value">{formatNumber(sample.landSf)}</strong><span className="figure-note">square feet · illustrative</span></div>
          <div className="figure"><span className="figure-label">Building area</span><strong className="figure-value">{formatNumber(sample.buildingSf)}</strong><span className="figure-note">square feet · illustrative</span></div>
        </div>}
        {zoning && <table className="data-table">
          <thead><tr><th>Zoning evidence</th><th>Illustrative figure</th></tr></thead>
          <tbody>
            <tr><td>District</td><td>{sample.zoning}</td></tr>
            <tr><td>Existing floor-area ratio</td><td>{sample.existingFar.toFixed(2)}</td></tr>
            <tr><td>District floor-area ratio</td><td>{sample.districtFar.toFixed(1)}</td></tr>
            <tr><td>Theoretical floor area</td><td>{formatNumber(sample.theoreticalFloorArea)} sf</td></tr>
            <tr><td>Unused floor area</td><td>{formatNumber(sample.unusedFloorArea)} sf</td></tr>
          </tbody>
        </table>}
      </div>
      <aside className="finding">
        <span className="finding-label">Reading the evidence</span>
        <p>{facts && zoning
          ? "The supplied area figures and zoning envelope are shown side by side—without converting theoretical capacity into a development conclusion."
          : facts
            ? "Area figures are presented as supplied, not as a measured or verified building survey."
            : "Theoretical floor area and unused floor area are displayed as supplied—not as an entitlement, approval, or development recommendation."}</p>
      </aside>
    </div>
    <Qualification>Physical dimensions and zoning figures are illustrative shared sample data. Zoning records, measurements, and development rights are not verified here.</Qualification>
  </>;
}

function OwnershipSlide({ ids }: { ids: ChildId[] }) {
  const sale = ids.includes("sale-history");
  const title = ids.includes("title-records");
  return <>
    <h2 className="slide-title">Transaction context is not title verification.</h2>
    <p className="slide-deck">Keep the dated sale entry distinct from the records review that would still be needed.</p>
    <div className="slide-body">
      <div className="figure-pair">
        {sale && <div className="figure">
          <span className="figure-label">Recorded sale · illustrative</span>
          <strong className="figure-value">${formatNumber(sample.recordedSale)}</strong>
          <span className="figure-note">{sample.saleDate}</span>
        </div>}
        {title && <div className="figure">
          <span className="figure-label">Title records &amp; verification</span>
          <strong className="figure-value" style={{ fontSize: "clamp(22px, 3vw, 34px)" }}>Not supplied</strong>
          <span className="figure-note">No title detail in this shared sample</span>
        </div>}
      </div>
      <aside className="finding">
        <span className="finding-label">Scope distinction</span>
        <p>{sale && title
          ? "A sale-history entry is not a substitute for a title search, ownership confirmation, or review of recorded encumbrances."
          : sale
            ? "This sample includes one dated sale entry; it does not establish current ownership or conveyance status."
            : "No title-record detail is included. Verification status is intentionally left unrepresented rather than inferred."}</p>
      </aside>
    </div>
    <Qualification>Sale entry is illustrative shared sample data. No title report, deed, ownership record, or encumbrance record is asserted to have been reviewed.</Qualification>
  </>;
}

function MarketSlide({ ids }: { ids: ChildId[] }) {
  const residential = ids.includes("residential-rents");
  const commercial = ids.includes("commercial-rents");
  return <>
    <h2 className="slide-title">Asking evidence, kept in its own lane.</h2>
    <p className="slide-deck">Residential and commercial examples remain clearly separated; asking figures are not achieved rents.</p>
    <div className="slide-body">
      <div className="mini-table-wrap">
        {residential && <>
          <div className="mini-table-title">Residential asking rents · illustrative</div>
          <table className="data-table"><thead><tr><th>Unit type</th><th>Count</th><th>Asking rent</th></tr></thead>
            <tbody>{sample.rentals.map((row) => <tr key={row.type}><td>{row.type}</td><td>{row.count}</td><td>{row.asking}</td></tr>)}</tbody>
          </table>
        </>}
        {commercial && <>
          <div className="mini-table-title" style={{ marginTop: residential ? 16 : 0 }}>Commercial asking rents · illustrative</div>
          <table className="data-table"><thead><tr><th>Space</th><th>Size</th><th>Asking</th></tr></thead>
            <tbody>{sample.commercial.map((row) => <tr key={row.space}><td>{row.space}</td><td>{row.size}</td><td>{row.asking}</td></tr>)}</tbody>
          </table>
        </>}
      </div>
      <aside className="finding">
        <span className="finding-label">How to read this</span>
        <p>{residential && commercial
          ? "The two asking schedules are not blended, annualized, or treated as executed lease evidence."
          : residential
            ? "Unit counts and asking rents are presented as a sample schedule, not a rent roll or lease audit."
            : "Space sizes and asking rates are presented as examples, not executed leases or verified market comparables."}</p>
      </aside>
    </div>
    <Qualification>Market rows are illustrative shared sample data. No listing, lease, provider feed, market survey, or achieved-rent record is asserted.</Qualification>
  </>;
}

function TaxSlide({ ids }: { ids: ChildId[] }) {
  const taxes = ids.includes("annual-taxes");
  const notes = ids.includes("tax-history");
  return <>
    <h2 className="slide-title">One tax-year figure. No implied history.</h2>
    <p className="slide-deck">A concise tax reference with the verification boundary stated directly beside it.</p>
    <div className="slide-body">
      <div>
        {taxes && <div className="figure">
          <span className="figure-label">Annual property taxes · illustrative</span>
          <strong className="figure-value">${formatNumber(sample.annualTax)}</strong>
          <span className="figure-note">Tax year {sample.taxYear}</span>
        </div>}
        {notes && <div className="evidence-line"><strong>Tax history &amp; verification</strong><span>Not supplied</span></div>}
      </div>
      <aside className="finding">
        <span className="finding-label">Verification note</span>
        <p>{taxes && notes
          ? "The supplied annual figure is a single-year sample; no multi-year history or independent tax verification is included."
          : taxes
            ? "This single-year figure is not a tax bill, assessed-value opinion, or independently verified amount."
            : "No tax history is provided in the shared sample; no trend or tax status is inferred."}</p>
      </aside>
    </div>
    <Qualification>Tax amount and year are illustrative shared sample data. No county bill, assessment, payment status, or tax history is asserted to have been reviewed.</Qualification>
  </>;
}

export function PitchDeck() {
  const [selected, setSelected] = useState<string[]>([...allIds]);
  const slides = useMemo(() => groups.flatMap((group) => {
    const ids = group.children.map((child) => child.id).filter((id): id is ChildId => selected.includes(id));
    return ids.length ? [{ group, ids }] : [];
  }), [selected]);

  return <main className="pitch-sample">
    <div className="pitch-layout">
      <ExportControls selected={selected} setSelected={setSelected} format="Pitch deck" />
      <section className="pitch-preview" aria-label="Pitch deck print preview">
        <div className="pitch-preview-head">
          <span>Landscape presentation · 16:9</span>
          <span>{slides.length + 1} sheets including cover</span>
        </div>
        <article className="pitch-sheet cover" data-sample-page="cover" aria-label="Cover slide">
          <Kicker dark>Know Your Property&nbsp; / &nbsp;Evidence briefing</Kicker>
          <div className="cover-grid">
            <div>
              <h1>Know the <em>evidence.</em><br />See the frame.</h1>
              <p className="cover-intro">A discussion-ready view of shared property facts, zoning figures, market asking evidence and verification boundaries.</p>
            </div>
            <div className="cover-art" aria-hidden="true">
              <span className="tower tower-a" /><span className="tower tower-b" /><span className="tower tower-c" /><span className="baseline" />
            </div>
          </div>
          <div className="cover-meta">
            <div><strong>{sample.address}</strong>{sample.location}</div>
            <div><strong>{sample.date}</strong>{SAMPLE_NOTICE}</div>
          </div>
        </article>
        {slides.map(({ group, ids }, index) => <article className="pitch-sheet" data-sample-page={group.id} key={group.id}>
          <div className="slide-head">
            <Kicker>{group.label}</Kicker>
            <span className="slide-number">{String(index + 2).padStart(2, "0")} / {String(slides.length + 1).padStart(2, "0")}</span>
          </div>
          {group.id === "property" && <PropertySlide ids={ids} />}
          {group.id === "ownership" && <OwnershipSlide ids={ids} />}
          {group.id === "market" && <MarketSlide ids={ids} />}
          {group.id === "taxes" && <TaxSlide ids={ids} />}
          <SheetFooter page={index + 2} />
        </article>)}
        {!slides.length && <div className="empty-state">
          <h2>No evidence slides selected.</h2>
          <p>The cover stays in place. Select one or more subsections in Build your export to add composed evidence slides.</p>
        </div>}
      </section>
    </div>
  </main>;
}
