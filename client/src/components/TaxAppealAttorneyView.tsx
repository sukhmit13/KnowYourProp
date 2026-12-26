import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy, TrendingDown, Award, Building2, Home, Users, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MIN_FOR_AVERAGE, rankAppealAttorneys, type AppealAttorneyList, type AppealKind, type RankedAppealAttorney } from "@shared/taxAppealAttorneys";

/** How many are listed before a search. */
const SHOWN = 15;

function fmtK(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}

function AttorneyCard({ attorney, metric }: { attorney: RankedAppealAttorney; metric: MetricTab }) {
  const parcels = `${attorney.parcels.toLocaleString()} ${attorney.parcels === 1 ? "parcel" : "parcels"} lowered`;
  const average = `${fmtK(Math.round(attorney.reduction / attorney.parcels))} average`;
  return (
    <div className="flex gap-3 items-start py-3 border-b border-border last:border-0" data-testid={`tax-appeal-attorney-${attorney.rank}`}>
      <span className="text-xs font-semibold text-muted-foreground w-8 text-right shrink-0 pt-0.5">#{attorney.rank}</span>
      <div className="flex-1 min-w-0 flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{attorney.name}</p>
          <p className="text-xs text-muted-foreground">{attorney.firm}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-bold text-foreground">{metric === "parcels" ? parcels : average}</p>
          <p className="text-[10px] text-muted-foreground">{metric === "parcels" ? average : parcels} · {fmtK(attorney.reduction)} total</p>
        </div>
      </div>
    </div>
  );
}

type PropertyTab = AppealKind | 'all';
type MetricTab = 'parcels' | 'average';

const PROPERTY_TABS: { id: PropertyTab; label: string; icon: typeof Home; color: string; activeColor: string; description: string }[] = [
  { id: 'all',          label: 'All',                  icon: Trophy,    color: 'border-slate-500 text-slate-700',    activeColor: 'border-slate-500',   description: 'All property types combined.' },
  { id: 'residential',  label: 'Residential',          icon: Home,      color: 'border-emerald-500 text-emerald-700', activeColor: 'border-emerald-500', description: 'Single-family homes and small residential properties.' },
  { id: 'multifamily',  label: 'Multi-Family',         icon: Users,     color: 'border-amber-500 text-foreground',     activeColor: 'border-amber-500',   description: 'Larger multi-family residential buildings.' },
  { id: 'commercial',   label: 'Commercial/Industrial', icon: Building2, color: 'border-blue-500 text-foreground',        activeColor: 'border-blue-500',    description: 'Commercial, industrial, and incentive-class properties.' },
];

export function TaxAppealAttorneyView() {
  const [propertyTab, setPropertyTab] = useState<PropertyTab>('all');
  const [metricTab, setMetricTab] = useState<MetricTab>('parcels');
  const [search, setSearch] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('search') || ''; } catch { return ''; }
  });

  const { data, isLoading, error } = useQuery<AppealAttorneyList>({
    queryKey: ['/api/discovery/tax-appeal-attorneys'],
    staleTime: 60 * 60 * 1000,
  });

  const normalizedSearch = search.trim().toLowerCase();
  const ranked = data ? rankAppealAttorneys(data.attorneys, propertyTab, metricTab) : undefined;
  // A search looks through every attorney, not only the ones listed.
  const matched = normalizedSearch ? ranked?.filter((a) => `${a.name} ${a.firm}`.toLowerCase().includes(normalizedSearch)) : ranked;
  const filteredAttorneys = matched?.slice(0, normalizedSearch ? 50 : SHOWN);
  const activeTabInfo = PROPERTY_TABS.find(t => t.id === propertyTab)!;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-semibold">Tax Appeal Attorneys</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Attorneys of record on Cook County Board of Review appeals that lowered an assessment{data ? `, tax years ${data.firstYear} to ${data.lastYear}` : ''}
          </p>
        </div>
        <Badge variant="outline" className="text-[10px]">
          Cook County BOR
        </Badge>
      </div>
        <div>
          <label htmlFor="tax-appeal-attorney-search" className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
            Find an attorney or firm
          </label>
          <div className="relative mt-1.5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="tax-appeal-attorney-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name or firm"
              className="pl-9"
              data-testid="input-tax-appeal-attorney-search"
            />
          </div>
        </div>

      {/* Property type tabs */}
      <div>
        <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide mb-1.5">Property Type</p>
        <div className="flex flex-wrap gap-1 border-b border-border pb-0" data-testid="property-type-tabs">
          {PROPERTY_TABS.map(tab => {
            const active = propertyTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setPropertyTab(tab.id)}
                data-testid={`tab-${tab.id}`}
                className={`text-xs px-3 py-2 border-b-2 -mb-px transition-colors flex items-center gap-1.5 ${
                  active
                    ? `${tab.activeColor} ${tab.color} font-medium`
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Metric tabs */}
      <div>
        <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide mb-1.5">Ranking Method</p>
        <div className="flex gap-1 border-b border-border pb-0" data-testid="metric-tabs">
          <button
            onClick={() => setMetricTab('parcels')}
            data-testid="tab-most-wins"
            className={`text-xs px-4 py-2 border-b-2 -mb-px transition-colors flex items-center gap-1.5 ${
              metricTab === 'parcels'
                ? 'border-emerald-500 text-emerald-700 font-medium'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            Most Parcels Lowered
          </button>
          <button
            onClick={() => setMetricTab('average')}
            data-testid="tab-avg-reduction"
            className={`text-xs px-4 py-2 border-b-2 -mb-px transition-colors flex items-center gap-1.5 ${
              metricTab === 'average'
                ? 'border-foreground text-foreground font-medium'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" />
            Highest Average Reduction
          </button>
        </div>
      </div>

      {/* Description */}
      <p className="text-xs text-muted-foreground -mt-1">
        <span className="font-medium">{activeTabInfo.description}</span>{' '}
        {metricTab === 'parcels'
          ? "Ranked by parcels (PINs) whose assessment was lowered. One appeal for a condo building counts every unit."
          : `Ranked by the average assessed value taken off each lowered parcel, for attorneys with ${MIN_FOR_AVERAGE} or more. A few large buildings can raise an average.`}
      </p>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex gap-3 items-start py-3">
              <Skeleton className="w-6 h-4 mt-1" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-2 w-24" />
              </div>
              <Skeleton className="w-20 h-8" />
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <Card className="border-border bg-secondary">
          <CardContent className="pt-4 text-sm text-foreground">
            Failed to load tax appeal data. The Cook County data portal may be temporarily unavailable.
          </CardContent>
        </Card>
      )}

      {/* Attorney list */}
       {!isLoading && !error && filteredAttorneys && filteredAttorneys.length > 0 && (
        <div>
           {filteredAttorneys.map(attorney => (
            <AttorneyCard key={attorney.id} attorney={attorney} metric={metricTab} />
          ))}
        </div>
      )}

       {!isLoading && !error && filteredAttorneys && filteredAttorneys.length === 0 && (
         <p className="text-sm text-muted-foreground text-center py-6">
           {normalizedSearch ? `No tax appeal attorney or firm matched “${search.trim()}”.` : 'No data available for this category yet.'}
         </p>
      )}

      <div className="flex items-center gap-2 pt-2 border-t border-border">
        <Award className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <p className="text-[10px] text-muted-foreground">
          Source: Cook County Board of Review Appeal Decision History, county open data{data ? `, checked ${new Date(data.generatedAt).toLocaleDateString('en-US')}` : ''}. Amounts are assessed value, not market value or tax saved. {data ? `${data.lastYear} decisions may still be coming in. ${data.unnamedParcels.toLocaleString()} lowered parcels are left out because the county does not name the attorney.` : ''} This is a record of filings, not a recommendation.
        </p>
      </div>
    </div>
  );
}
