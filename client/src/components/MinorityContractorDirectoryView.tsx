import { ExternalLink, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { INDIGO, INK2, LINE, SectionHeader } from "@/components/ContractorRankingShared";

// The City asks a person to type a code before it hands out the list, so a copy here would only go stale.
const CITY_DIRECTORY = "https://chicago.mwdbe.com/FrontEnd/SearchCertifiedDirectory.asp?TN=chicago&XID=951";

export function MinorityContractorDirectoryView() {
  return (
    <Card className="border" style={{ borderColor: LINE }}>
      <CardHeader className="space-y-4">
        <SectionHeader icon={Users} title="Certified Contractor Directory" subtitle="Minority-, women- and veteran-owned firms, and firms owned by people with disabilities, certified by the City of Chicago." />
        <p className="text-sm" style={{ color: INK2 }}>Firms gain and lose certification, so check the City's own directory for who is certified today.</p>
        <a
          href={CITY_DIRECTORY} target="_blank" rel="noopener noreferrer" data-testid="link-city-certified-directory"
          className="inline-flex items-center justify-center gap-2 self-start h-11 px-4 text-sm font-semibold rounded-[10px] text-white" style={{ background: INDIGO }}
        >
          Search the City's directory <ExternalLink className="w-4 h-4" />
        </a>
      </CardHeader>
    </Card>
  );
}
