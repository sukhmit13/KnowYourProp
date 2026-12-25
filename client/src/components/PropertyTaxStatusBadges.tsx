import * as React from "react";
import { Badge } from "@/components/ui/badge";
import type { PropertyTaxResult } from "@shared/schema";
import { taxStatusBadges } from "@shared/taxSaleStatus";

export function PropertyTaxStatusBadges({
  data, coParcel = false, pin,
}: {
  data?: Pick<PropertyTaxResult, "paymentStatus" | "taxYears" | "soldTaxYears"> | null;
  coParcel?: boolean;
  pin?: string | null;
}) {
  return <>{taxStatusBadges(data).map(badge => (
    <Badge
      key={badge.key}
      data-testid={`tax-status-${coParcel ? "co-parcel-" : ""}${badge.key}`}
      title={`${pin ? `PIN ${pin}. ` : ""}${badge.title}`}
      className={`text-xs ${badge.tone === "sold"
        ? "bg-red-700 text-white border-red-700"
        : badge.tone === "delinquent"
          ? "bg-red-600 text-white border-red-600"
          : badge.tone === "due"
            ? "bg-white text-foreground border-border"
          : "bg-green-600 text-white border-green-600"}`}
    >
      {coParcel ? "Co-parcel " : ""}{badge.label}
    </Badge>
  ))}</>;
}
