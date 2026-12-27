import * as turf from '@turf/turf';

interface RawLicense {
  id: string;
  license_id: string;
  legal_name: string;
  doing_business_as_name: string;
  address: string;
  city: string;
  state: string;
  zip_code: string;
  license_description: string;
  license_start_date: string;
  license_status: string;
  latitude: string;
  longitude: string;
  application_type: string;
  business_activity: string;
}

const CACHE_TTL = 6 * 60 * 60 * 1000;

export interface ArtGallery {
  businessName: string;
  address: string;
  licenseType: string;
  applicationType: string;
  startDate: string;
  distanceMiles: number;
  latitude: number;
  longitude: number;
}

export interface ArtGalleriesResponse {
  galleries: ArtGallery[];
  totalCount: number;
  radiusMiles: number;
}

let cachedGalleries: RawLicense[] | null = null;
let galleryCacheTimestamp = 0;

async function fetchArtGalleries(): Promise<RawLicense[]> {
  if (cachedGalleries && Date.now() - galleryCacheTimestamp < CACHE_TTL) {
    return cachedGalleries;
  }

  const selectFields = encodeURIComponent(
    'id,license_id,legal_name,doing_business_as_name,address,city,state,zip_code,license_description,business_activity,license_start_date,license_status,latitude,longitude,application_type'
  );
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 2);
  const galleryCutoff = cutoff.toISOString().split('T')[0];
  const whereClause = encodeURIComponent(
    `license_status='AAI' AND business_activity='Sale of Art' AND license_start_date>='${galleryCutoff}'`
  );

  const allGalleries: RawLicense[] = [];
  const pageSize = 2000;
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const url = `https://data.cityofchicago.org/resource/r5kz-chrr.json?$select=${selectFields}&$where=${whereClause}&$limit=${pageSize}&$offset=${offset}&$order=license_start_date%20DESC`;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`API returned ${response.status}`);
      const data = await response.json() as RawLicense[];
      allGalleries.push(...data);
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        offset += pageSize;
      }
    } catch (err) {
      // A failed read must not be kept as "no galleries".
      throw new Error(`Could not load art galleries: ${(err as Error).message}`);
    }
  }

  const seen = new Map<string, RawLicense>();
  for (const l of allGalleries) {
    const key = `${l.license_id}`;
    const existing = seen.get(key);
    if (!existing || (l.license_start_date || '') > (existing.license_start_date || '')) {
      seen.set(key, l);
    }
  }
  const deduped = Array.from(seen.values());

  console.log(`[ART GALLERIES] Fetched ${allGalleries.length} raw, deduplicated to ${deduped.length}`);
  cachedGalleries = deduped;
  galleryCacheTimestamp = Date.now();
  return deduped;
}

export async function getNearbyArtGalleries(lat: number, lng: number, radiusMiles = 1.0): Promise<ArtGalleriesResponse> {
  const licenses = await fetchArtGalleries();
  const fromPoint = turf.point([lng, lat]);
  const galleries: ArtGallery[] = [];

  for (const l of licenses) {
    const pLat = parseFloat(l.latitude);
    const pLng = parseFloat(l.longitude);
    if (isNaN(pLat) || isNaN(pLng)) continue;

    const toPoint = turf.point([pLng, pLat]);
    const dist = turf.distance(fromPoint, toPoint, { units: 'miles' });
    if (dist <= radiusMiles) {
      galleries.push({
        businessName: l.doing_business_as_name || l.legal_name || 'Unknown',
        address: l.address || 'Address unavailable',
        licenseType: l.license_description || '',
        applicationType: l.application_type || '',
        startDate: l.license_start_date?.substring(0, 10) || '',
        distanceMiles: Math.round(dist * 100) / 100,
        latitude: pLat,
        longitude: pLng,
      });
    }
  }

  const dedupedGalleries: ArtGallery[] = [];
  const seenKeys = new Set<string>();
  for (const g of galleries) {
    const key = `${g.businessName.toUpperCase()}|${g.address.toUpperCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      dedupedGalleries.push(g);
    }
  }

  dedupedGalleries.sort((a, b) => a.distanceMiles - b.distanceMiles);

  return {
    galleries: dedupedGalleries,
    totalCount: dedupedGalleries.length,
    radiusMiles,
  };
}
