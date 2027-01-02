export function usdToCents(amount: number): number {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("Invalid book price.");
  return cents;
}

export type CartDiscount = { amountOffCents?: number; percentOff?: number };

// Applies a flat or percentage discount to the whole cart, never more than
// the subtotal, and spreads it across the books in proportion to their
// prices so each order records what was actually paid for it.
export function priceCart(amounts: number[], discount: CartDiscount | null = null) {
  const subtotalCents = amounts.reduce((sum, amount) => sum + amount, 0);
  const requested = discount?.percentOff !== undefined
    ? subtotalCents * discount.percentOff / 100
    : discount?.amountOffCents ?? 0;
  const discountCents = Math.min(Math.max(0, Math.round(requested)), subtotalCents);
  let runningSubtotal = 0;
  let allocated = 0;
  const linePayments = amounts.map((amount) => {
    runningSubtotal += amount;
    const discountToDate = subtotalCents === 0
      ? 0
      : Math.round(discountCents * runningSubtotal / subtotalCents);
    const paid = amount - (discountToDate - allocated);
    allocated = discountToDate;
    return paid;
  });
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents, linePayments };
}

/** Stripe's smallest US card payment. */
export const MIN_PAYMENT_CENTS = 50;

// What the customer pays, per book and in total. A code that covers shipping
// still leaves the minimum payment: printing and the order emails read the
// delivery address from it. It is recorded on the first book.
export function payableCart(linePayments: number[], shippingLines: number[] | null, coversShipping = false) {
  const shippingCharged = linePayments.map((_, index) => (coversShipping ? 0 : shippingLines?.[index] ?? 0));
  const paid = coversShipping
    ? linePayments.map((_, index) => (index === 0 ? MIN_PAYMENT_CENTS : 0))
    : linePayments.map((cents, index) => cents + shippingCharged[index]);
  return { paid, shippingCharged, totalCents: paid.reduce((sum, cents) => sum + cents, 0) };
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
