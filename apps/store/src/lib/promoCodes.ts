const PROMO_CODES = new Map([["FRIENDSANDFAMILY50", 50]]);

export function getPromoCode(input: string) {
  const code = input.trim().toUpperCase();
  const percentOff = PROMO_CODES.get(code);
  return percentOff === undefined ? null : { code, percentOff };
}
