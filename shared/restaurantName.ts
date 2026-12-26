/**
 * One spelling for a restaurant's name, so "The Berghoff" and "BERGHOFF'S", or "Virtue Restaurant & Bar"
 * and "VIRTUE", compare as equal. Empty when nothing distinctive is left.
 */
export function restaurantKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/BAR[- ]?B[- ]?Q\b|BARBE[CQ]UE/g, " ").replace(/['’]S\b/g, "").replace(/['’.]/g, "").replace(/[^A-Z0-9]+/g, " ")
    .split(" ").filter(word => word && !/^(THE|AND|RESTAURANTS?|BAR|CAFE|GRILL|BBQ|INC|LLC|LTD|CO|COMPANY|CORP|CORPORATION)$/.test(word)).join(" ");
}
