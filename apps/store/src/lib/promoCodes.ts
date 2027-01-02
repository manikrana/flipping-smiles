// Promo codes. Each is either a flat amount off the cart, before shipping
// (amountOffCents), or a percentage off it (percentOff). coversShipping takes
// the whole order, shipping included, down to the smallest card payment.
export type PromoCode =
  | { code: string; amountOffCents: number; percentOff?: undefined; coversShipping?: undefined }
  | { code: string; percentOff: number; amountOffCents?: undefined; coversShipping?: boolean };

// This code is public on GitHub, so only codes meant to be shared go here.
const PROMO_CODES = new Map<string, Omit<PromoCode, "code">>([
  ["HNY10", { amountOffCents: 1000 }], // $10 off
  ["CAMPBELLDESIS", { amountOffCents: 1000 }], // $10 off
]);

/** Recorded with the payment and the order in place of the real owner code. */
export const OWNER_PROMO_LABEL = "OWNER";
const OWNER_CODE_MIN_LENGTH = 12;

// The owner's free-order code lives only in the Store's settings. Short values
// are ignored: free books are worth guessing at.
function ownerCode(): string | null {
  const code = process.env.OWNER_PROMO_CODE?.trim().toUpperCase();
  return code && code.length >= OWNER_CODE_MIN_LENGTH ? code : null;
}

/** Server only: the browser never learns which codes exist. */
export function getPromoCode(input: string): PromoCode | null {
  const code = input.trim().toUpperCase();
  if (code && code === ownerCode()) return { code, percentOff: 100, coversShipping: true };
  const discount = PROMO_CODES.get(code);
  return discount === undefined ? null : ({ code, ...discount } as PromoCode);
}
