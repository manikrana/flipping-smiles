// Flat-amount promo codes. Code names deliberately carry no dollar amount,
// so one code gives no hint about the others.
const PROMO_CODES = new Map<string, number>([
  ["SNOWGLOBE", 1000], // $10 off
  ["STARDUST", 2000], // $20 off
  ["WANDMAGIC", 2500], // $25 off
]);

export type PromoCode = { code: string; amountOffCents: number };

export function getPromoCode(input: string): PromoCode | null {
  const code = input.trim().toUpperCase();
  const amountOffCents = PROMO_CODES.get(code);
  return amountOffCents === undefined ? null : { code, amountOffCents };
}
