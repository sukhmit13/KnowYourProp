import { Button } from "@/components/ui/button";

/** Shown in place of a report or preview for an address outside the city. */
export function OutsideChicago({ address, onHome }: { address: string; onHome: () => void }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center" data-testid="outside-chicago">
      <h1 className="font-display text-2xl">This address is outside Chicago</h1>
      <p className="font-body text-sm text-muted-foreground max-w-md">
        {address} is not in the City of Chicago, so there is no report for it. Some suburbs have "Chicago" in their mailing address.
      </p>
      <Button onClick={onHome}>Search another address</Button>
    </div>
  );
}
