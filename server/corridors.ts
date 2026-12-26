/** The named commercial streets, and which of them a property is on or near. */
export const CORRIDOR_KEYWORDS: Record<string, {
  names: string[];
  tier: number;
  description: string;
  lat_min: number;
  lat_max: number;
  lng_min: number;
  lng_max: number;
  line?: { lat1: number; lng1: number; lat2: number; lng2: number };
}> = {
  chicago_avenue: {
    names: ['chicago avenue', 'w chicago avenue', 'w. chicago avenue', 'west chicago avenue', 'w chicago ave', 'w. chicago ave', 'west chicago ave', 'chicago ave.'],
    tier: 1,
    description: 'Major West Town dining corridor',
    lat_min: 41.894, lat_max: 41.90, lng_min: -87.70, lng_max: -87.64,
  },
  milwaukee_avenue: {
    names: ['milwaukee avenue', 'milwaukee ave', 'n milwaukee ave', 'north milwaukee avenue'],
    tier: 1,
    description: 'Wicker Park/Logan Square main artery',
    lat_min: 41.89, lat_max: 41.95, lng_min: -87.72, lng_max: -87.66,
    line: { lat1: 41.876, lng1: -87.655, lat2: 41.955, lng2: -87.722 },
  },
  randolph_street: {
    names: ['randolph street', 'randolph st', 'w randolph st', 'west randolph'],
    tier: 1,
    description: 'West Loop/Fulton Market corridor',
    lat_min: 41.88, lat_max: 41.89, lng_min: -87.66, lng_max: -87.63,
  },
  division_street: {
    names: ['division street', 'division st', 'w division st', 'west division'],
    tier: 1,
    description: 'Wicker Park nightlife corridor',
    lat_min: 41.90, lat_max: 41.91, lng_min: -87.68, lng_max: -87.66,
  },
  armitage_avenue: {
    names: ['armitage avenue', 'armitage ave', 'w armitage ave', 'west armitage'],
    tier: 1,
    description: 'Major east-west corridor through Humboldt Park, Logan Square, Bucktown, and Lincoln Park',
    lat_min: 41.916, lat_max: 41.919, lng_min: -87.72, lng_max: -87.63,
  },
  halsted_street: {
    names: ['halsted street', 'halsted st', 'n halsted st', 'n. halsted st', 's halsted st', 'south halsted'],
    tier: 1,
    description: 'Major north-south corridor through West Loop, Greektown, Lincoln Park, and Lakeview',
    lat_min: 41.87, lat_max: 41.95, lng_min: -87.649, lng_max: -87.644,
  },
  california_avenue: {
    names: ['california avenue', 'california ave', 'n california ave', 'south california avenue', 's california ave'],
    tier: 2,
    description: 'North-south commercial corridor through Humboldt Park and Logan Square',
    lat_min: 41.85, lat_max: 41.93, lng_min: -87.697, lng_max: -87.692,
  },
  grand_avenue: {
    names: ['grand avenue', 'grand ave', 'w grand ave'],
    tier: 2,
    description: 'Emerging West Town corridor',
    lat_min: 41.889, lat_max: 41.893, lng_min: -87.70, lng_max: -87.64,
  },
  '18th_street': {
    names: ['18th street', '18th st', 'west 18th', 'w 18th st'],
    tier: 2,
    description: 'Pilsen cultural corridor',
    lat_min: 41.85, lat_max: 41.86, lng_min: -87.68, lng_max: -87.64,
  },
  damen_avenue: {
    names: ['damen avenue', 'damen ave', 'n damen ave'],
    tier: 2,
    description: 'Wicker Park/Bucktown corridor',
    lat_min: 41.90, lat_max: 41.93, lng_min: -87.68, lng_max: -87.67,
  },
  '53rd_street': {
    names: ['53rd street', '53rd st', 'east 53rd', 'e 53rd st'],
    tier: 1,
    description: 'Hyde Park commercial corridor',
    lat_min: 41.79, lat_max: 41.80, lng_min: -87.61, lng_max: -87.58,
  },
  '57th_street': {
    names: ['57th street', '57th st', 'east 57th', 'e 57th st'],
    tier: 1,
    description: 'Hyde Park shopping and dining corridor',
    lat_min: 41.79, lat_max: 41.80, lng_min: -87.61, lng_max: -87.58,
  },
  cottage_grove: {
    names: ['cottage grove', 'cottage grove avenue', 'cottage grove ave', 's cottage grove'],
    tier: 2,
    description: 'South Side corridor through Bronzeville and Woodlawn',
    lat_min: 41.80, lat_max: 41.85, lng_min: -87.61, lng_max: -87.60,
  },
  north_avenue: {
    names: ['north avenue', 'north ave', 'w north ave', 'w. north ave', 'west north avenue', 'west north ave', 'north ave.'],
    tier: 1,
    description: 'Major east-west corridor through Wicker Park, Bucktown, and Humboldt Park',
    lat_min: 41.908, lat_max: 41.912, lng_min: -87.72, lng_max: -87.63,
  },
  fullerton_avenue: {
    names: ['fullerton avenue', 'fullerton ave', 'w fullerton ave', 'w. fullerton ave', 'west fullerton avenue', 'west fullerton ave', 'fullerton ave.'],
    tier: 1,
    description: 'Major east-west corridor through Lincoln Park, Bucktown, and Logan Square',
    lat_min: 41.923, lat_max: 41.927, lng_min: -87.72, lng_max: -87.63,
  },
  ashland_avenue: {
    names: ['ashland avenue', 'ashland ave', 'n ashland ave', 'n. ashland ave', 'north ashland avenue', 's ashland ave', 'south ashland avenue'],
    tier: 1,
    description: 'Major north-south corridor through West Town, Wicker Park, and Bucktown',
    lat_min: 41.85, lat_max: 41.95, lng_min: -87.670, lng_max: -87.665,
  },
  western_avenue: {
    names: ['western avenue', 'western ave', 'n western ave', 'n. western ave', 'north western avenue', 's western ave', 'south western avenue'],
    tier: 1,
    description: 'Major north-south corridor spanning the city through multiple neighborhoods',
    lat_min: 41.82, lat_max: 41.97, lng_min: -87.690, lng_max: -87.685,
  },
  lake_street: {
    names: ['lake street', 'lake st', 'w lake st', 'w. lake st', 'west lake street', 'west lake st'],
    tier: 1,
    description: 'West Loop/Fulton Market dining and nightlife corridor',
    lat_min: 41.884, lat_max: 41.887, lng_min: -87.67, lng_max: -87.63,
  },
  fulton_street: {
    names: ['fulton street', 'fulton st', 'w fulton st', 'w. fulton st', 'west fulton street', 'west fulton st', 'fulton market'],
    tier: 1,
    description: 'Fulton Market district — premier restaurant and tech corridor',
    lat_min: 41.886, lat_max: 41.889, lng_min: -87.67, lng_max: -87.63,
  },
  madison_street: {
    names: ['madison street', 'madison st', 'w madison st', 'w. madison st', 'west madison street', 'west madison st'],
    tier: 1,
    description: 'Major east-west corridor through West Loop and Near West Side',
    lat_min: 41.880, lat_max: 41.883, lng_min: -87.68, lng_max: -87.63,
  },
  washington_street: {
    names: ['washington street', 'washington st', 'w washington st', 'w. washington st', 'west washington street', 'west washington st', 'washington blvd', 'w washington blvd'],
    tier: 1,
    description: 'West Loop corridor connecting the Loop to the Near West Side',
    lat_min: 41.882, lat_max: 41.885, lng_min: -87.67, lng_max: -87.63,
  },
  kedzie_avenue: {
    names: ['kedzie avenue', 'kedzie ave', 'n kedzie ave', 'n. kedzie ave', 'north kedzie avenue', 's kedzie ave', 'south kedzie avenue', 'kedzie ave.'],
    tier: 1,
    description: 'Major north-south corridor through Logan Square, Avondale, and Humboldt Park',
    lat_min: 41.85, lat_max: 41.96, lng_min: -87.710, lng_max: -87.705,
  },
  diversey_avenue: {
    names: ['diversey avenue', 'diversey ave', 'w diversey ave', 'w. diversey ave', 'west diversey avenue', 'west diversey ave', 'diversey ave.', 'diversey pkwy', 'diversey parkway'],
    tier: 1,
    description: 'Major east-west corridor through Logan Square, Avondale, and Lakeview',
    lat_min: 41.931, lat_max: 41.934, lng_min: -87.74, lng_max: -87.63,
  },
  belmont_avenue: {
    names: ['belmont avenue', 'belmont ave', 'w belmont ave', 'w. belmont ave', 'west belmont avenue', 'west belmont ave', 'belmont ave.'],
    tier: 1,
    description: 'Major east-west corridor through Avondale, Lakeview, and Belmont Cragin',
    lat_min: 41.938, lat_max: 41.941, lng_min: -87.74, lng_max: -87.63,
  },
  irving_park_road: {
    names: ['irving park road', 'irving park rd', 'w irving park rd', 'w. irving park rd', 'west irving park', 'irving park'],
    tier: 1,
    description: 'Major east-west corridor through Irving Park, Avondale, and Old Irving Park',
    lat_min: 41.952, lat_max: 41.955, lng_min: -87.76, lng_max: -87.63,
  },
  lincoln_avenue: {
    names: ['lincoln avenue', 'lincoln ave', 'n lincoln ave', 'n. lincoln ave', 'north lincoln avenue', 'north lincoln ave'],
    tier: 1,
    description: 'Diagonal corridor through Lincoln Park, Lincoln Square, and North Center',
    lat_min: 41.91, lat_max: 41.97, lng_min: -87.71, lng_max: -87.64,
    line: { lat1: 41.914, lng1: -87.645, lat2: 41.968, lng2: -87.709 },
  },
  clark_street: {
    names: ['clark street', 'clark st', 'n clark st', 'n. clark st', 'north clark street', 's clark st', 'south clark street'],
    tier: 1,
    description: 'Major north-south corridor through Lakeview, Andersonville, and Rogers Park',
    lat_min: 41.932, lat_max: 41.99, lng_min: -87.670, lng_max: -87.663,
  },
  broadway: {
    names: ['broadway', 'n broadway', 'north broadway', 'broadway ave', 'broadway street'],
    tier: 1,
    description: 'Major north-south corridor through Uptown, Edgewater, and Lakeview',
    lat_min: 41.94, lat_max: 41.99, lng_min: -87.662, lng_max: -87.656,
  },
  lawrence_avenue: {
    names: ['lawrence avenue', 'lawrence ave', 'w lawrence ave', 'w. lawrence ave', 'west lawrence avenue', 'west lawrence ave'],
    tier: 1,
    description: 'Major east-west corridor through Albany Park, Lincoln Square, and Ravenswood',
    lat_min: 41.967, lat_max: 41.970, lng_min: -87.74, lng_max: -87.63,
  },
  devon_avenue: {
    names: ['devon avenue', 'devon ave', 'w devon ave', 'w. devon ave', 'west devon avenue', 'west devon ave'],
    tier: 1,
    description: 'Multicultural corridor through Rogers Park and West Ridge',
    lat_min: 41.997, lat_max: 42.000, lng_min: -87.72, lng_max: -87.65,
  },
  cermak_road: {
    names: ['cermak road', 'cermak rd', 'w cermak rd', 'w. cermak rd', 'west cermak road', 'west cermak rd', 'cermak'],
    tier: 1,
    description: 'Major east-west corridor through Chinatown, Pilsen, and Little Village',
    lat_min: 41.851, lat_max: 41.854, lng_min: -87.70, lng_max: -87.62,
  },
  roosevelt_road: {
    names: ['roosevelt road', 'roosevelt rd', 'w roosevelt rd', 'w. roosevelt rd', 'west roosevelt road', 'west roosevelt rd'],
    tier: 1,
    description: 'Major east-west corridor through Near West Side, University Village, and South Loop',
    lat_min: 41.866, lat_max: 41.868, lng_min: -87.70, lng_max: -87.62,
  },
  archer_avenue: {
    names: ['archer avenue', 'archer ave', 's archer ave', 's. archer ave', 'south archer avenue', 'south archer ave'],
    tier: 2,
    description: 'Diagonal corridor through Bridgeport, Brighton Park, and Chinatown',
    lat_min: 41.81, lat_max: 41.86, lng_min: -87.70, lng_max: -87.63,
    line: { lat1: 41.856, lng1: -87.634, lat2: 41.813, lng2: -87.697 },
  },
  pulaski_road: {
    names: ['pulaski road', 'pulaski rd', 'n pulaski rd', 'n. pulaski rd', 'north pulaski road', 's pulaski rd', 'south pulaski road'],
    tier: 2,
    description: 'Major north-south corridor spanning the city through multiple neighborhoods',
    lat_min: 41.82, lat_max: 41.97, lng_min: -87.728, lng_max: -87.723,
  },
  '63rd_street': {
    names: ['63rd street', '63rd st', 'west 63rd', 'w 63rd st', 'e 63rd st', 'east 63rd'],
    tier: 1,
    description: 'Major south side commercial corridor through Woodlawn, Englewood, and West Englewood',
    lat_min: 41.778, lat_max: 41.781, lng_min: -87.67, lng_max: -87.58,
  },
  '79th_street': {
    names: ['79th street', '79th st', 'west 79th', 'w 79th st', 'e 79th st', 'east 79th'],
    tier: 1,
    description: 'Major south side corridor through Auburn Gresham, Chatham, and South Shore',
    lat_min: 41.749, lat_max: 41.752, lng_min: -87.68, lng_max: -87.57,
  },
  stony_island_avenue: {
    names: ['stony island avenue', 'stony island ave', 's stony island ave', 's. stony island ave', 'stony island'],
    tier: 2,
    description: 'Major south side north-south corridor through Hyde Park, Woodlawn, and South Shore',
    lat_min: 41.76, lat_max: 41.83, lng_min: -87.589, lng_max: -87.583,
  },
  king_drive: {
    names: ['king drive', 'martin luther king drive', 'mlk drive', 'dr martin luther king jr drive', 's king dr', 'martin luther king jr drive', 'king dr'],
    tier: 2,
    description: 'Historic corridor through Bronzeville, Douglas, and Grand Boulevard',
    lat_min: 41.79, lat_max: 41.85, lng_min: -87.619, lng_max: -87.613,
  },
  '95th_street': {
    names: ['95th street', '95th st', 'west 95th', 'w 95th st', 'e 95th st', 'east 95th'],
    tier: 1,
    description: 'Major far south side corridor through Beverly, Washington Heights, and Roseland',
    lat_min: 41.721, lat_max: 41.724, lng_min: -87.68, lng_max: -87.57,
  },
  '47th_street': {
    names: ['47th street', '47th st', 'west 47th', 'w 47th st', 'e 47th st', 'east 47th'],
    tier: 1,
    description: 'Major south side commercial corridor through Bronzeville, Kenwood, and Back of the Yards',
    lat_min: 41.808, lat_max: 41.811, lng_min: -87.66, lng_max: -87.58,
  },
  '35th_street': {
    names: ['35th street', '35th st', 'west 35th', 'w 35th st', 'e 35th st', 'east 35th'],
    tier: 2,
    description: 'Corridor through Bridgeport, Bronzeville, and IIT/Comiskey Park area',
    lat_min: 41.829, lat_max: 41.832, lng_min: -87.67, lng_max: -87.60,
  },
  cicero_avenue: {
    names: ['cicero avenue', 'cicero ave', 'n cicero ave', 'n. cicero ave', 'north cicero avenue', 's cicero ave', 'south cicero avenue'],
    tier: 2,
    description: 'Major north-south corridor along Chicago western boundary',
    lat_min: 41.82, lat_max: 41.96, lng_min: -87.748, lng_max: -87.743,
  },
};

function pointToSegmentDistMiles(
  pLat: number, pLng: number,
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const cosLat = Math.cos(pLat * Math.PI / 180);
  const px = (pLng - lng1) * cosLat;
  const py = pLat - lat1;
  const dx = (lng2 - lng1) * cosLat;
  const dy = lat2 - lat1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px * dx + py * dy) / lenSq);
  t = Math.max(0, Math.min(1, t));
  const closestX = (lng1 + t * (lng2 - lng1)) * cosLat;
  const closestY = lat1 + t * (lat2 - lat1);
  const ex = pLng * cosLat - closestX;
  const ey = pLat - closestY;
  return Math.sqrt(ex * ex + ey * ey) * 69.0;
}

function distanceToCorridorMiles(lat: number, lng: number, corridorKey: string): number {
  const corridor = CORRIDOR_KEYWORDS[corridorKey];
  if (!corridor) return Infinity;

  if (corridor.line) {
    return pointToSegmentDistMiles(lat, lng, corridor.line.lat1, corridor.line.lng1, corridor.line.lat2, corridor.line.lng2);
  }

  const latRange = corridor.lat_max - corridor.lat_min;
  const lngRange = corridor.lng_max - corridor.lng_min;
  const cosLat = Math.cos(lat * Math.PI / 180);
  const latRangeMi = latRange * 69.0;
  const lngRangeMi = lngRange * 69.0 * cosLat;

  if (latRangeMi > 3 * lngRangeMi) {
    const centerLng = (corridor.lng_min + corridor.lng_max) / 2;
    return pointToSegmentDistMiles(lat, lng, corridor.lat_min, centerLng, corridor.lat_max, centerLng);
  } else {
    const centerLat = (corridor.lat_min + corridor.lat_max) / 2;
    return pointToSegmentDistMiles(lat, lng, centerLat, corridor.lng_min, centerLat, corridor.lng_max);
  }
}

const CORRIDOR_PROXIMITY_MILES = 0.5;

function addressMatchesCorridor(address: string, corridorInfo: typeof CORRIDOR_KEYWORDS[string]): boolean {
  if (!address) return false;
  const streetPart = address.split(',')[0]?.toLowerCase().trim() || '';
  if (!streetPart) return false;
  
  const streetVariants = corridorInfo.names.map(n => n.toLowerCase());
  
  for (const variant of streetVariants) {
    const variantWords = variant.replace(/\./g, '').split(/\s+/);
    const streetWords = streetPart.replace(/\./g, '').split(/\s+/);
    
    const streetSuffix = variantWords[variantWords.length - 1];
    const streetName = variantWords.filter(w => 
      !['n', 's', 'e', 'w', 'north', 'south', 'east', 'west'].includes(w) && w !== streetSuffix
    ).join(' ');
    
    if (!streetName) continue;
    
    const streetPartNorm = streetPart.replace(/\./g, '');
    
    const suffixAbbrevs: Record<string, string[]> = {
      'avenue': ['ave', 'av'],
      'street': ['st'],
      'road': ['rd'],
      'drive': ['dr'],
      'boulevard': ['blvd'],
      'parkway': ['pkwy', 'pky'],
      'place': ['pl'],
    };
    const allSuffixes = [streetSuffix];
    for (const [full, abbrs] of Object.entries(suffixAbbrevs)) {
      if (streetSuffix === full) allSuffixes.push(...abbrs);
      if (abbrs.includes(streetSuffix)) allSuffixes.push(full);
    }
    
    for (const suf of allSuffixes) {
      if (streetPartNorm.includes(streetName) && streetPartNorm.includes(suf)) {
        return true;
      }
    }
  }
  return false;
}

export function findNearbyCorridors(
  lat: number,
  lng: number,
  address?: string
): { corridorKey: string; corridorName: string; tier: number; description: string; distanceMiles: number }[] {
  const nearby: { corridorKey: string; corridorName: string; tier: number; description: string; distanceMiles: number }[] = [];
  for (const [key, info] of Object.entries(CORRIDOR_KEYWORDS)) {
    const geoDist = distanceToCorridorMiles(lat, lng, key);
    const onCorridor = address ? addressMatchesCorridor(address, info) : false;
    const dist = onCorridor ? 0 : geoDist;
    if (dist <= CORRIDOR_PROXIMITY_MILES) {
      const displayName = info.names[0].replace(/\b\w/g, c => c.toUpperCase());
      nearby.push({
        corridorKey: key,
        corridorName: displayName,
        tier: info.tier,
        description: info.description,
        distanceMiles: Math.round(dist * 100) / 100,
      });
    }
  }
  nearby.sort((a, b) => a.distanceMiles - b.distanceMiles);
  return nearby;
}
