/** Chicago's 77 community areas in the newest CMAP Community Data Snapshots release. */
const OWNER = "gispublisher_CMAPGIS";
const ORG = "LcMXE3TFhi1BSaCY";

async function json(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("CMAP source request failed");
  const data = await response.json();
  if (data.error) throw new Error("CMAP source returned an error");
  return data;
}

export interface CmapCommunities { rows: Record<string, unknown>[]; dataYear: number; releaseYear: number; sourceUrl: string }

/**
 * `dated` are the fields whose five-year Census period is checked. The period comes from the
 * publisher's own field list, never from the release year.
 */
export async function readCmapCommunities(fields: string[], dated: string[], censusTables: string): Promise<CmapCommunities> {
  const query = new URLSearchParams({ f: "json", q: `owner:${OWNER} AND type:"Feature Service" AND title:"Community Data Snapshots"`, num: "100" });
  const catalog = await json(`https://www.arcgis.com/sharing/rest/search?${query}`);
  const releases = (catalog.results || []).filter((r: any) =>
    r.owner === OWNER && r.orgId === ORG && /^Community Data Snapshots \(\d{4}\)$/.test(r.title))
    .sort((a: any, b: any) => Number(b.title.match(/\d{4}/)[0]) - Number(a.title.match(/\d{4}/)[0]));
  const item = releases[0];
  if (!item || !item.url?.startsWith(`https://services5.arcgis.com/${ORG}/arcgis/rest/services/`)) {
    throw new Error("No verified CMAP community release found");
  }
  const releaseYear = Number(item.title.match(/\d{4}/)[0]);
  if (releaseYear > new Date().getFullYear()) throw new Error("CMAP release is future-dated");
  const service = await json(`${item.url}?f=json`);
  const table = service.tables?.find((t: any) => t.name === `CCA_${releaseYear}`);
  if (!table) throw new Error("CMAP community table missing");
  const sourceUrl = `${item.url}/${table.id}`;
  const metadata = await json(`${sourceUrl}?f=json`);
  if (!fields.every((field) => metadata.fields?.some((f: any) => f.name === field))) throw new Error("CMAP table layout changed");
  const crosswalk = await json(`https://services5.arcgis.com/${ORG}/arcgis/rest/services/CDS_Field_Descriptions_Crosswalk/FeatureServer/0/query?` +
    new URLSearchParams({ f: "json", where: `table_name='CCA_${releaseYear}'`, outFields: "field_name,data_source", returnGeometry: "false" }));
  if (crosswalk.exceededTransferLimit) throw new Error("CMAP crosswalk incomplete");
  const periods = dated.map((field) => {
    const row = crosswalk.features?.find((f: any) => f.attributes.field_name === field);
    const match = row?.attributes.data_source?.match(new RegExp(`(\\d{4})[–-](\\d{4}) American Community Survey: Table (?:${censusTables})`));
    if (!match || Number(match[2]) - Number(match[1]) !== 4) throw new Error("CMAP ACS period could not be verified");
    return Number(match[2]);
  });
  if (new Set(periods).size !== 1) throw new Error("CMAP mixed ACS periods");
  const data = await json(`${sourceUrl}/query?` + new URLSearchParams({
    f: "json", where: "1=1", outFields: fields.join(","), returnGeometry: "false", resultRecordCount: "100",
  }));
  if (data.exceededTransferLimit) throw new Error("CMAP export truncated");
  return { rows: (data.features || []).map((f: any) => f.attributes), dataYear: periods[0], releaseYear, sourceUrl };
}
