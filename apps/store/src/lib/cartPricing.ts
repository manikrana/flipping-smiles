export function usdToCents(amount: number): number {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("Invalid book price.");
  return cents;
}

export function priceCart(amounts: number[], percentOff = 0) {
  let subtotalCents = 0;
  let discountCents = 0;
  const linePayments = amounts.map((amount) => {
    subtotalCents += amount;
    const discountToDate = Math.round(subtotalCents * percentOff / 100);
    const paid = amount - (discountToDate - discountCents);
    discountCents = discountToDate;
    return paid;
  });
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents, linePayments };
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
