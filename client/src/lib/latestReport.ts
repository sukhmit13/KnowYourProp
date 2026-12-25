import { queryClient } from "@/lib/queryClient";
import { api } from "@shared/routes";
import { fetchRuns } from "@/hooks/use-runs";

type Dated = { id: number; createdAt?: Date | string | null };

/** The newest search on the account, whichever device it was made from. */
export function newestReportPath(runs: Dated[]): string | null {
  const time = (run: Dated) => new Date(run.createdAt || 0).getTime();
  const newest = runs.reduce<Dated | null>((best, run) => (!best || time(run) > time(best) ? run : best), null);
  return newest ? `/run/${newest.id}` : null;
}

/** Where a signed-in user belongs, or null when they have never run an address. Fills the sidebar's list too. */
export async function latestReportPath(): Promise<string | null> {
  try {
    return newestReportPath(await queryClient.fetchQuery({
      queryKey: [api.runs.list.path],
      queryFn: fetchRuns,
      staleTime: 0,
      retry: 2, // a restart or a dropped request is not "no reports yet"
      retryDelay: 700,
    }));
  } catch {
    return null;
  }
}
