// Promo codes. Code names deliberately carry no dollar amount, so one code
// gives no hint about the others. Each code is either a flat amount off the
// cart (amountOffCents) or a percentage off it (percentOff).
export type PromoCode =
  | { code: string; amountOffCents: number; percentOff?: undefined }
  | { code: string; percentOff: number; amountOffCents?: undefined };

const PROMO_CODES = new Map<string, Omit<PromoCode, "code">>([
  ["SNOWGLOBE", { amountOffCents: 1000 }], // $10 off
  ["JINGLEBELL", { amountOffCents: 1500 }], // $15 off
  ["FAIRYDUST", { amountOffCents: 2500 }], // $25 off
  ["MAGICWAND", { amountOffCents: 2000 }], // $20 off
  ["F&F20", { percentOff: 20 }], // 20% off, friends and family
  ["MR100", { percentOff: 100 }], // 100% off the book; shipping still charged (owner orders)
]);

export function getPromoCode(input: string): PromoCode | null {
  const code = input.trim().toUpperCase();
  const discount = PROMO_CODES.get(code);
  return discount === undefined ? null : ({ code, ...discount } as PromoCode);
}
