export function titleCaseBusiness(value: string): string {
  if (!value) return value;
  const keepUpper = /^(LLC|INC|CO|II|III|IV|BBQ|GYG|USA|SGD|PE|&)$/i;
  return value.split(/\s+/).map((word) => {
    if (keepUpper.test(word.replace(/[.,]/g, ''))) return word.toUpperCase();
    if (/^\d/.test(word)) return word.toLowerCase();
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(' ');
}