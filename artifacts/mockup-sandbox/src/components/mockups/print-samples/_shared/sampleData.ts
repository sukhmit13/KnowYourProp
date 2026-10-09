export const SAMPLE_NOTICE = "Illustrative design sample — not a property assessment or offering.";
export const sample = {
  address: "Sample Chicago property",
  location: "Chicago, Illinois · Illustrative mixed-use asset",
  date: "October 9, 2026",
  landSf: 5000,
  buildingSf: 7200,
  zoning: "B3-2",
  existingFar: 1.44,
  districtFar: 2.2,
  theoreticalFloorArea: 11000,
  unusedFloorArea: 3800,
  annualTax: 18000,
  taxYear: 2024,
  recordedSale: 1350000,
  saleDate: "April 18, 2022",
  rentals: [
    { type: "1 bedroom", asking: "$1,850/mo", count: 24 },
    { type: "2 bedrooms", asking: "$2,450/mo", count: 37 },
    { type: "3 bedrooms", asking: "$3,200/mo", count: 12 },
  ],
  commercial: [
    { space: "Illustrative space A", size: "1,400 sf", asking: "$30/sf/yr" },
    { space: "Illustrative space B", size: "2,100 sf", asking: "$36/sf/yr" },
    { space: "Illustrative space C", size: "1,800 sf", asking: "$32/sf/yr" },
  ],
};

export const groups = [
  { id: "property", label: "Property & zoning", children: [
    { id: "property-facts", label: "Physical property facts" },
    { id: "zoning-envelope", label: "Zoning & development envelope" },
  ] },
  { id: "ownership", label: "Ownership & title", children: [
    { id: "sale-history", label: "Recorded sale history" },
    { id: "title-records", label: "Title records & verification" },
  ] },
  { id: "market", label: "Market evidence", children: [
    { id: "residential-rents", label: "Residential asking rents" },
    { id: "commercial-rents", label: "Commercial asking rents" },
  ] },
  { id: "taxes", label: "Taxes & assessment", children: [
    { id: "annual-taxes", label: "Annual property taxes" },
    { id: "tax-history", label: "Tax verification notes" },
  ] },
];

export const allIds = groups.flatMap(g => g.children.map(c => c.id));
