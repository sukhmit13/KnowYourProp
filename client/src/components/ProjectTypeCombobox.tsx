import { useState, useMemo, useCallback } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { conceptFor, searchUses, shownUse } from "@shared/projectUses";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface BusinessUse {
  name: string;
  category: string;
  zoningCategory: string;
}

interface ProjectTypeComboboxProps {
  uses: BusinessUse[];
  categories: string[];
  value: string | null;
  /** `concept` is what was picked when the City has only a broader name for it, such as "Law Office" under offices. */
  onValueChange: (value: string | null, concept?: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function ProjectTypeCombobox({
  uses,
  categories,
  value,
  onValueChange,
  placeholder = "Select or search for a use type...",
  disabled = false,
}: ProjectTypeComboboxProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // When searching, sort by match score. Otherwise, group by category.
  const { sortedUses, usesByCategory, isSearching } = useMemo(() => {
    const query = searchQuery.trim();
    const isSearching = query.length > 0;
    
    if (isSearching) {
      return {
        sortedUses: searchUses(uses, query),
        usesByCategory: {} as Record<string, BusinessUse[]>,
        isSearching: true
      };
    } else {
      // Group by category when not searching
      const result: Record<string, BusinessUse[]> = {};
      for (const category of categories) {
        const categoryUses = uses.filter((u) => u.category === category);
        if (categoryUses.length > 0) {
          result[category] = categoryUses;
        }
      }
      return {
        sortedUses: [] as ReturnType<typeof searchUses<BusinessUse>>,
        usesByCategory: result,
        isSearching: false
      };
    }
  }, [uses, categories, searchQuery]);

  const selectedUse = uses.find((u) => u.name === value);

  const handleSelect = (currentValue: string, as: string | null = null) => {
    const concept = conceptFor(as);
    onValueChange(currentValue === value && !concept ? null : currentValue, concept);
    setOpen(false);
    setSearchQuery("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full max-w-md justify-between text-left font-normal bg-white border-[#ddd9d0] rounded-lg hover:bg-white focus-visible:border-[#2b3a9e] focus-visible:ring-2 focus-visible:ring-[#2b3a9e]/20"
          data-testid="select-project-type"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {selectedUse ? shownUse(selectedUse.name) : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(400px,calc(100vw-2rem))] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder="Type any name, such as condo or law office" 
            value={searchQuery}
            onValueChange={setSearchQuery}
            data-testid="input-project-type-search"
          />
          <CommandList>
            <CommandEmpty>No match. Try another word.</CommandEmpty>
            {isSearching ? (
              // Flat list sorted by relevance when searching
              <CommandGroup heading="Search Results">
                {sortedUses.map(({ use, as }) => (
                  <CommandItem
                    key={use.name}
                    value={use.name}
                    onSelect={() => handleSelect(use.name, as)}
                    data-testid={`option-${use.name.replace(/\s+/g, '-').toLowerCase()}`}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value === use.name ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <div className="flex flex-col">
                      <span>{as ?? shownUse(use.name)}</span>
                      <span className="text-xs text-muted-foreground">
                        {(as || shownUse(use.name) !== use.name) && <>City name: {use.name} · </>}{use.category}{use.zoningCategory !== use.name && <> · Zoning: {use.zoningCategory}</>}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : (
              // Grouped by category when not searching
              Object.entries(usesByCategory).map(([category, categoryUses]) => (
                <CommandGroup key={category} heading={category}>
                  {categoryUses.map((use) => (
                    <CommandItem
                      key={use.name}
                      value={use.name}
                      onSelect={() => handleSelect(use.name)}
                      data-testid={`option-${use.name.replace(/\s+/g, '-').toLowerCase()}`}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          value === use.name ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <div className="flex flex-col">
                        <span>{shownUse(use.name)}</span>
                        {shownUse(use.name) !== use.name && <span className="text-xs text-muted-foreground">City name: {use.name}</span>}
                        {use.zoningCategory !== use.name && (
                          <span className="text-xs text-muted-foreground">
                            Zoning: {use.zoningCategory}
                          </span>
                        )}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
