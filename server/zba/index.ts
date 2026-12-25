import { db } from '../db';
import { zbaCases, repVerifications, zbaIndexRuns, ardcVerifications } from '@shared/schema';
import type { RepVerificationStatus } from '@shared/schema';
import { eq, desc, sql } from 'drizzle-orm';
import * as cheerio from 'cheerio';

const ARDC_CACHE_DAYS = 30; // Cache ARDC results for 30 days

// Search IARDC for attorney by name
async function searchIardc(firstName: string, lastName: string): Promise<{ found: boolean; ardcNumber?: string }> {
  try {
    const searchUrl = `https://www.iardc.org/Lawyer/Search`;
    
    // Make POST request to IARDC search
    const formData = new URLSearchParams();
    formData.append('FirstName', firstName);
    formData.append('LastName', lastName);
    formData.append('StateList', 'IL');
    
    const response = await fetch(searchUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
    });
    
    if (!response.ok) {
      console.error(`IARDC search failed: ${response.status}`);
      return { found: false };
    }
    
    const html = await response.text();
    const $ = cheerio.load(html);
    
    // Check if any results were returned
    const resultRows = $('table.table tbody tr');
    if (resultRows.length > 0) {
      // Look for ARDC number in the first result
      const firstRow = resultRows.first();
      const ardcLink = firstRow.find('a[href*="/Lawyer/Detail/"]');
      const ardcNumber = ardcLink.attr('href')?.match(/\/Detail\/(\d+)/)?.[1];
      return { found: true, ardcNumber };
    }
    
    return { found: false };
  } catch (err) {
    console.error('IARDC search error:', err);
    return { found: false };
  }
}

// Verify a representative against IARDC and cache the result
export async function verifyRepresentativeArdc(representativeNorm: string, displayName: string): Promise<boolean | null> {
  // Check cache first
  const cached = await db.select()
    .from(ardcVerifications)
    .where(eq(ardcVerifications.representativeNorm, representativeNorm))
    .limit(1);
  
  if (cached.length > 0) {
    const cacheAge = Date.now() - (cached[0].checkedAt?.getTime() || 0);
    if (cacheAge < ARDC_CACHE_DAYS * 24 * 60 * 60 * 1000) {
      return cached[0].isAttorney;
    }
  }
  
  // Parse name into first/last
  const nameParts = displayName.trim().split(/\s+/);
  if (nameParts.length < 2) {
    return null; // Can't search with just one name
  }
  
  const firstName = nameParts[0];
  const lastName = nameParts[nameParts.length - 1];
  
  const result = await searchIardc(firstName, lastName);
  
  // Cache the result
  await db.insert(ardcVerifications)
    .values({
      representativeNorm,
      isAttorney: result.found,
      ardcNumber: result.ardcNumber || null,
      checkedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: ardcVerifications.representativeNorm,
      set: {
        isAttorney: result.found,
        ardcNumber: result.ardcNumber || null,
        checkedAt: new Date(),
      },
    });
  
  return result.found;
}

export async function setRepVerification(
  representativeNorm: string,
  status: RepVerificationStatus
): Promise<void> {
  await db.insert(repVerifications)
    .values({
      representativeNorm,
      status,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: repVerifications.representativeNorm,
      set: {
        status,
        updatedAt: new Date(),
      },
    });
}

export async function isIndexBuilt(): Promise<boolean> {
  const count = await db.select({ count: sql<number>`count(*)` }).from(zbaCases);
  return (count[0]?.count || 0) > 0;
}

export async function getIndexRuns(): Promise<typeof zbaIndexRuns.$inferSelect[]> {
  return db.select()
    .from(zbaIndexRuns)
    .orderBy(desc(zbaIndexRuns.createdAt))
    .limit(10);
}
