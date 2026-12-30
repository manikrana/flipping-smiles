// Promo codes. Each is either a flat amount off the cart, before shipping
// (amountOffCents), or a percentage off it (percentOff).
export type PromoCode =
  | { code: string; amountOffCents: number; percentOff?: undefined }
  | { code: string; percentOff: number; amountOffCents?: undefined };

const PROMO_CODES = new Map<string, Omit<PromoCode, "code">>([
  ["HNY10", { amountOffCents: 1000 }], // $10 off
  ["CAMPBELLDESIS", { amountOffCents: 1000 }], // $10 off
  ["MR100", { percentOff: 100 }], // 100% off the book; shipping still charged (owner orders)
]);

export function getPromoCode(input: string): PromoCode | null {
  const code = input.trim().toUpperCase();
  const discount = PROMO_CODES.get(code);
  return discount === undefined ? null : ({ code, ...discount } as PromoCode);
}
