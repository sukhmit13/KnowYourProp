/**
 * A provider outage must not prevent the remaining geocoders from being tried.
 * A null result means no match; thrown errors are logged separately.
 */
export async function firstGeocodeMatch<T>(
  attempts: Array<{ name: string; lookup: () => Promise<T | null> }>,
  matches: (result: T) => boolean,
  onFailure: (name: string, error: unknown) => void = (name, error) =>
    console.warn(`[Geocode fallback] ${name} failed:`, error instanceof Error ? error.message : String(error)),
): Promise<T | null> {
  for (const attempt of attempts) {
    try {
      const result = await attempt.lookup();
      if (result !== null && matches(result)) return result;
    } catch (error) {
      onFailure(attempt.name, error);
    }
  }
  return null;
}
