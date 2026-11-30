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

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
