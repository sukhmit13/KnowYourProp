import { useMemo, useState } from "react";
import { ExportControls } from "./_shared/ExportControls";
import { allIds, groups, sample, SAMPLE_NOTICE } from "./_shared/sampleData";
import { BrandLogo } from "./BrandLogo";
import "./ConsultantReport.css";

function Money({ value }: { value: number }) {
  return <>${value.toLocaleString("en-US")}</>;
}

function ReportPage({ page, chapter, children }: {
  page: number;
  chapter: string;
  children: React.ReactNode;
}) {
  return <article className="cr-page" data-sample-page={page} aria-label={`Page ${page}: ${chapter}`}>
    <div className="cr-page-top">
      <span className="cr-running"><BrandLogo size={14} />Know Your Property / Research note</span>
      <span>Chicago · {sample.date}</span>
    </div>
    <div className="cr-chapter">{children}</div>
    <div className="cr-source">
      <strong>Illustrative provenance placement.</strong> Source references and figures shown here are shared sample content for layout testing; they do not assert retrieval from county, title, tax, or listing-provider records.
      <br /><span className="cr-notice">{SAMPLE_NOTICE}</span>
    </div>
    <div className="cr-page-bottom">
      <span>Know Your Property · Illustrative design sample — not verified property data</span>
      <span className="cr-page-no">{String(page).padStart(2, "0")} / {chapter}</span>
    </div>
  </article>;
}

function ChapterHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro: string }) {
  return <>
    <div className="cr-kicker">{eyebrow}</div>
    <h2>{title}</h2>
    <p className="cr-deck">{intro}</p>
  </>;
}

export function ConsultantReport() {
  const [selected, setSelected] = useState<string[]>([...allIds]);
  const included = useMemo(() => groups
    .map(group => ({ ...group, children: group.children.filter(child => selected.includes(child.id)) }))
    .filter(group => group.children.length > 0), [selected]);
  const pageCount = included.length + 1;

  return <main className="cr-report">
    <div className="cr-workspace">
      <div className="cr-pages">
        <article className="cr-page cr-cover" data-sample-page="1" aria-label="Page 1: Cover">
          <div className="cr-cover-art" aria-hidden="true" />
          <div className="cr-brandline">
            <span className="cr-brand"><span className="cr-logo-backing"><BrandLogo size={28} whiteOutline /></span> KNOW YOUR PROPERTY</span>
            <span>CHICAGO / RESEARCH SERIES</span>
          </div>
          <div className="cr-cover-core">
            <div className="cr-kicker">Property intelligence · consultant edition</div>
            <h1>Evidence before the pitch.</h1>
            <p className="cr-cover-subtitle">A composed reading of property facts, recorded context, market asking signals, and assessment notes—with the limits kept in view.</p>
            <div className="cr-cover-address">
              <strong>{sample.address}</strong>
              {sample.location}
            </div>
          </div>
          <div className="cr-cover-foot">
            <div><b>Prepared as a design sample</b>{sample.date}<br />Illustrative content only</div>
            <div className="cr-notice">{SAMPLE_NOTICE}</div>
          </div>
        </article>

        {included.map((group, index) => <ReportPage key={group.id} page={index + 2} chapter={group.label}>
          {group.id === "property" && <>
            <ChapterHeading eyebrow="01 / Asset & capacity" title="Property & zoning" intro="A concise physical baseline paired with a bounded look at the stated zoning envelope. Capacity figures are theoretical, not a development conclusion." />
            {group.children.some(c => c.id === "property-facts") && <section className="cr-section">
              <div className="cr-section-head"><h3>Physical property facts</h3><span className="cr-section-index">01.1</span></div>
              <table className="cr-table"><thead><tr><th>Measure</th><th>Illustrative value</th><th>Reading note</th></tr></thead>
                <tbody>
                  <tr><td className="cr-row-title">Site area</td><td>{sample.landSf.toLocaleString("en-US")} sf</td><td>Land area in shared sample</td></tr>
                  <tr><td className="cr-row-title">Existing building</td><td>{sample.buildingSf.toLocaleString("en-US")} sf</td><td>Building area in shared sample</td></tr>
                  <tr><td className="cr-row-title">Existing FAR</td><td>{sample.existingFar.toFixed(2)}</td><td>Building area ÷ site area</td></tr>
                  <tr><td className="cr-row-title">District</td><td>{sample.zoning}</td><td>Classification as supplied</td></tr>
                </tbody>
              </table>
              <p className="cr-copy" style={{ marginTop: 10 }}>The figures establish a working baseline for discussion. They are not a survey, measured drawing, or confirmation of existing legal floor area.</p>
            </section>}
            {group.children.some(c => c.id === "zoning-envelope") && <section className="cr-section">
              <div className="cr-section-head"><h3>Zoning & development envelope</h3><span className="cr-section-index">01.2</span></div>
              <div className="cr-metric-row">
                <div className="cr-metric"><strong>{sample.districtFar.toFixed(1)}</strong><span>Stated district FAR</span></div>
                <div className="cr-metric"><strong>{sample.theoreticalFloorArea.toLocaleString("en-US")}</strong><span>Theoretical floor area · sf</span></div>
                <div className="cr-metric"><strong>{sample.unusedFloorArea.toLocaleString("en-US")}</strong><span>Illustrative difference · sf</span></div>
              </div>
              <div className="cr-callout"><div className="cr-callout-label">Qualification / not buildable area</div><p>Capacity is arithmetic from the supplied land area and district FAR only. Actual allowable floor area, use, height, setbacks, bonuses, approvals, and site constraints require independent zoning and design verification.</p></div>
            </section>}
          </>}

          {group.id === "ownership" && <>
            <ChapterHeading eyebrow="02 / Record context" title="Ownership & title" intro="Transaction context is separated from title status. A dated sale figure does not establish current ownership, encumbrances, or market value." />
            {group.children.some(c => c.id === "sale-history") && <section className="cr-section">
              <div className="cr-section-head"><h3>Recorded sale history</h3><span className="cr-section-index">02.1</span></div>
              <table className="cr-table"><thead><tr><th>Event</th><th>Illustrative detail</th><th>Context</th></tr></thead>
                <tbody><tr><td className="cr-row-title">Sale consideration</td><td><Money value={sample.recordedSale} /></td><td>Sample figure</td></tr>
                  <tr><td className="cr-row-title">Date</td><td>{sample.saleDate}</td><td>As supplied</td></tr></tbody>
              </table>
              <p className="cr-copy" style={{ marginTop: 12 }}>This entry is presented as an example of how a dated transaction can be laid out for review. No deed, transfer, or consideration record has been independently checked in this sample.</p>
            </section>}
            {group.children.some(c => c.id === "title-records") && <section className="cr-section">
              <div className="cr-section-head"><h3>Title records & verification</h3><span className="cr-section-index">02.2</span></div>
              <table className="cr-table"><thead><tr><th>Review item</th><th>Status</th><th>Interpretation</th></tr></thead>
                <tbody>
                  <tr><td className="cr-row-title">Title status</td><td><span className="cr-status">Unknown</span></td><td>No title conclusion supplied</td></tr>
                  <tr><td className="cr-row-title">Current vesting</td><td><span className="cr-status">Not verified</span></td><td>Confirm with current records</td></tr>
                  <tr><td className="cr-row-title">Liens / exceptions</td><td><span className="cr-status">Not reviewed</span></td><td>Requires title commitment</td></tr>
                </tbody>
              </table>
              <div className="cr-callout"><div className="cr-callout-label">Due diligence boundary</div><p>Title status is explicitly unknown. This design sample makes no claim about an actual owner, deed, lien, easement, or other property interest.</p></div>
            </section>}
          </>}

          {group.id === "market" && <>
            <ChapterHeading eyebrow="03 / Asking evidence" title="Market evidence" intro="Asking levels can frame a conversation; they are not executed rents, occupancy evidence, or a valuation conclusion." />
            {group.children.some(c => c.id === "residential-rents") && <section className="cr-section">
              <div className="cr-section-head"><h3>Residential asking rents</h3><span className="cr-section-index">03.1</span></div>
              <table className="cr-table"><thead><tr><th>Unit type</th><th>Illustrative count</th><th>Asking / month</th></tr></thead>
                <tbody>{sample.rentals.map(item => <tr key={item.type}><td className="cr-row-title">{item.type}</td><td>{item.count}</td><td>{item.asking}</td></tr>)}</tbody>
              </table>
              <p className="cr-copy" style={{ marginTop: 10 }}>The unit counts and asking rents are shared illustrative data, not a verified rent roll or independently sampled market set. No net effective rent, lease terms, or concession assumptions are implied.</p>
            </section>}
            {group.children.some(c => c.id === "commercial-rents") && <section className="cr-section">
              <div className="cr-section-head"><h3>Commercial asking rents</h3><span className="cr-section-index">03.2</span></div>
              <table className="cr-table"><thead><tr><th>Space</th><th>Size</th><th>Asking</th></tr></thead>
                <tbody>{sample.commercial.map(item => <tr key={item.space}><td className="cr-row-title">{item.space}</td><td>{item.size}</td><td>{item.asking}</td></tr>)}</tbody>
              </table>
              <div className="cr-callout"><div className="cr-callout-label">Read as asking context</div><p>Spaces are illustrative entries, not confirmed availabilities or comparable leases. Lease structure, expenses, build-out, delivery condition, and term are not provided.</p></div>
            </section>}
          </>}

          {group.id === "taxes" && <>
            <ChapterHeading eyebrow="04 / Public-finance context" title="Taxes & assessment" intro="A single annual tax figure is useful as a prompt for document review, not as a projection or confirmation of a parcel bill." />
            {group.children.some(c => c.id === "annual-taxes") && <section className="cr-section">
              <div className="cr-section-head"><h3>Annual property taxes</h3><span className="cr-section-index">04.1</span></div>
              <div className="cr-metric-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <div className="cr-metric"><strong><Money value={sample.annualTax} /></strong><span>Annual tax · illustrative</span></div>
                <div className="cr-metric"><strong>{sample.taxYear}</strong><span>Tax year · as supplied</span></div>
              </div>
              <p className="cr-copy" style={{ marginTop: 12 }}>Shown as a sample figure for document hierarchy. It should not be treated as a verified liability, current bill, or estimate of future taxes.</p>
            </section>}
            {group.children.some(c => c.id === "tax-history") && <section className="cr-section">
              <div className="cr-section-head"><h3>Tax verification notes</h3><span className="cr-section-index">04.2</span></div>
              <table className="cr-table"><thead><tr><th>Check</th><th>Sample status</th><th>Next evidence</th></tr></thead>
                <tbody>
                  <tr><td className="cr-row-title">Parcel match</td><td>Not verified</td><td>Confirm parcel identifier</td></tr>
                  <tr><td className="cr-row-title">Current bill</td><td>Not reviewed</td><td>Review current tax bill</td></tr>
                  <tr><td className="cr-row-title">Assessment / appeals</td><td>Not reviewed</td><td>Inspect assessment history</td></tr>
                </tbody>
              </table>
              <div className="cr-callout"><div className="cr-callout-label">Record-source note</div><p>County and assessor references are provenance placements only. This sample does not state that a county record, provider feed, or parcel match was accessed.</p></div>
            </section>}
          </>}
        </ReportPage>)}
      </div>
      <div className="cr-controls-wrap">
        <ExportControls selected={selected} setSelected={setSelected} format="Consultant report" />
      </div>
    </div>
    <div className="sample-screen-only" aria-live="polite" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
      {pageCount} pages selected
    </div>
  </main>;
}

export default ConsultantReport;
