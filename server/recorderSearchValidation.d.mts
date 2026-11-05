export function validateRecorderSearchPage(input: {
  status?: number;
  url: string;
  pin: string;
  body: string;
  headers: string;
}): { noResults: boolean };
export function validateRecorderScrape(result: unknown): void;
