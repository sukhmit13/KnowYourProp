export const isSbaLender = (lender: string | null | undefined): boolean =>
  !!lender && /small\s+business\s+administration|\bS\.?B\.?A\.?\b|certified\s+development/i.test(lender);
