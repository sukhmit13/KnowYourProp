import { z } from "zod";

/** A report's section order and the sections its owner took out. Saved with the report, so every device, shared link and printout agrees. */
export const sectionLayoutSchema = z.object({
  order: z.array(z.string().regex(/^[a-zA-Z]{1,40}$/)).max(60),
  removed: z.array(z.string().regex(/^[a-zA-Z]{1,40}$/)).max(60),
}).strict();
export type SectionLayout = z.infer<typeof sectionLayoutSchema>;

/** The saved order without retired sections, and with sections added to the site since then beside their usual neighbor. */
export function currentOrder(saved: readonly string[], standard: readonly string[]): string[] {
  const out = Array.from(new Set(saved)).filter((id) => standard.includes(id));
  standard.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = standard.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out;
}

/** Reads what is stored, or null when nothing usable was saved. `parts` can be removed too, but have no place in the order. */
export function readLayout(stored: unknown, standard: readonly string[], parts: readonly string[] = []): SectionLayout | null {
  const parsed = sectionLayoutSchema.safeParse(stored);
  if (!parsed.success) return null;
  return { order: currentOrder(parsed.data.order, standard), removed: [...standard, ...parts].filter((id) => parsed.data.removed.includes(id)) };
}
