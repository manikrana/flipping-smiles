export const MONTHLY_RAILWAY_CENTS = 500;
export const MONTHLY_SUPABASE_CENTS = 2500;
export const FINANCE_TIME_ZONE = "America/Los_Angeles";

const monthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: FINANCE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
});
const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: FINANCE_TIME_ZONE,
  timeZoneName: "longOffset",
});

function startOfPacificMonth(month: string) {
  // The offset at noon UTC on the first is also the offset at local midnight.
  const first = new Date(`${month}-01T12:00:00Z`);
  const offset = offsetFormatter.formatToParts(first)
    .find((part) => part.type === "timeZoneName")!.value.replace("GMT", "");
  return new Date(`${month}-01T00:00:00${offset}`).toISOString();
}

export function financeMonth(requested: string | undefined, now = new Date()) {
  const current = monthFormatter.format(now);
  const month = requested && /^20\d{2}-(0[1-9]|1[0-2])$/.test(requested) && requested <= current
    ? requested
    : current;
  const [year, number] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  return { month, current, start: startOfPacificMonth(month), end: startOfPacificMonth(next) };
}

export function estimateStripeFee(grossCents: number) {
  return grossCents > 0 ? Math.round(grossCents * 0.029) + 30 : 0;
}

/** Allocate whole cents in stable order and keep the group total exact. */
export function allocateCents(total: number, amounts: number[]) {
  const weight = amounts.reduce((sum, amount) => sum + amount, 0);
  let cumulativeWeight = 0;
  let allocated = 0;
  return amounts.map((amount, index) => {
    cumulativeWeight += amount;
    const share = Math.round(total * (weight ? cumulativeWeight / weight : (index + 1) / amounts.length));
    const cents = share - allocated;
    allocated = share;
    return cents;
  });
}

export type BookMargin = {
  gross: number;
  fee: number;
  refund: number | null;
  print: number | null;
  ai: number | null;
};

export function bookMargin(book: BookMargin) {
  if (book.print === null || book.ai === null) return null;
  return book.gross - book.fee - (book.refund ?? 0) - book.print - book.ai;
}

export function monthlyOperatingEstimate(books: BookMargin[], monthAi: number) {
  if (books.some((book) => book.print === null)) return null;
  const salesLessDirectCosts = books.reduce((sum, book) =>
    sum + book.gross - book.fee - (book.refund ?? 0) - (book.print ?? 0), 0);
  return salesLessDirectCosts - monthAi - MONTHLY_RAILWAY_CENTS - MONTHLY_SUPABASE_CENTS;
}
