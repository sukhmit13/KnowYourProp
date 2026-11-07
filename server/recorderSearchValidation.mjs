// A page with zero parsed rows is not necessarily a successful empty search.
export function validateRecorderSearchPage({ status, url, pin, body, headers }) {
  if (status !== 200) throw new Error(`Recorder search unavailable (HTTP ${status})`);
  const location = new URL(url);
  if (location.hostname !== "crs.cookcountyclerkil.gov"
    || !/^\/Search\/ResultByPin\/?$/i.test(location.pathname)
    || location.searchParams.get("id1")?.replace(/\D/g, "") !== pin) {
    throw new Error("Recorder search redirected away from the requested PIN");
  }
  if (/you have been blocked|unable to access|attention required|verify you are human|just a moment|access denied|captcha/i.test(body)) {
    throw new Error("Recorder search blocked; records could not be verified");
  }
  const hasResultHeaders = /doc(?:ument)?\s*(?:number|num|#)/i.test(headers)
    && /recorded/i.test(headers);
  const noResults = /no (?:matching )?(?:records|results|documents)(?: were)? found|no data available in table/i.test(body);
  const hasSearchContext = hasResultHeaders || /search results|property index number|recorded documents/i.test(body);
  if (!hasResultHeaders && !(noResults && hasSearchContext)) {
    throw new Error("Recorder results page was not recognized");
  }
  return { noResults };
}

export function validateRecorderScrape(result) {
  if (result?.success !== true || result.searchVerified !== true || !Array.isArray(result.documents)) {
    throw new Error("Recorder scraper did not verify the search result");
  }
  if (!result.documents.length && result.noResults !== true) {
    throw new Error("Recorder returned no parsed records without a confirmed empty search");
  }
}

export function validateRecorderNamePage({ status, url, ownerName, body, headers }) {
  const location = new URL(url);
  if (status !== 200) throw new Error(`Recorder name search unavailable (HTTP ${status})`);
  if (location.hostname !== "crs.cookcountyclerkil.gov"
    || !/^\/Search\/Result\/?$/i.test(location.pathname)
    || location.searchParams.get("id1") !== ownerName) {
    throw new Error("Recorder name search redirected away from the requested name");
  }
  if (/you have been blocked|unable to access|attention required|verify you are human|just a moment|access denied|captcha/i.test(body)) {
    throw new Error("Recorder name search blocked; records could not be verified");
  }
  const hasResultHeaders = /doc(?:ument)?\s*(?:number|num|#)/i.test(headers) && /recorded/i.test(headers);
  const noResults = /no (?:matching )?(?:records|results|documents)(?: were)? found|no data available in table/i.test(body);
  if (!hasResultHeaders && !(noResults && /search results|recorded documents/i.test(body))) {
    throw new Error("Recorder name results page was not recognized");
  }
  return { noResults };
}
