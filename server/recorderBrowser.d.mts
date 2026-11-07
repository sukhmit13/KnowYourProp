import type { Browser, Page, chromium } from "playwright";

interface RecorderBrowserOptions {
  url: string;
  pin?: string;
  ownerName?: string;
  scope?: string;
  observe?: (event: import("./retrievalHealthPolicy").RetrievalAttempt) => void;
  log?: (message: string) => void;
}
export function loadRecorderResults(page: Page, options: RecorderBrowserOptions): Promise<{ noResults: boolean }>;
export function openRecorderBrowser(browserType: typeof chromium, options: RecorderBrowserOptions): Promise<{
  browser: Browser;
  page: Page;
  validation: { noResults: boolean };
  remote: boolean;
  close: () => Promise<void>;
}>;
export function fetchRecorderPdf(page: Page, url: string): Promise<Buffer>;
