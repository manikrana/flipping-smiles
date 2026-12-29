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

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: FINANCE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function startOfPacificDay(day: string) {
  // 08:00 UTC is midnight or 1 a.m. Pacific, before either DST transition.
  const sample = new Date(`${day}T08:00:00Z`);
  const offset = offsetFormatter.formatToParts(sample)
    .find((part) => part.type === "timeZoneName")!.value.replace("GMT", "");
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

export function financeMonth(requested: string | undefined, now = new Date()) {
  const current = monthFormatter.format(now);
  const month = typeof requested === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(requested) && requested <= current
    ? requested
    : current;
  const [year, number] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  return { month, current, start: startOfPacificDay(`${month}-01`), end: startOfPacificDay(`${next}-01`) };
}

export const FINANCE_DATE_PRESETS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "This week"],
  ["month", "This month"],
  ["previous", "Previous month"],
  ["year", "This year"],
  ["all", "All time"],
] as const;

function addCalendarDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

function isCalendarDay(value?: string): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function financeDateRange(filters: {
  month?: string;
  period?: string;
  from?: string;
  to?: string;
}, now = new Date()) {
  const today = dayFormatter.format(now);
  const tomorrow = addCalendarDays(today, 1);
  if (filters.period === "previous") {
    const previous = addCalendarDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
    return { ...financeMonth(previous, now), today, isMonth: true, invalidRange: false };
  }
  const starts = new Map([
    ["today", today],
    ["yesterday", addCalendarDays(today, -1)],
    ["week", addCalendarDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay())],
    ["year", `${today.slice(0, 4)}-01-01`],
    ["all", "2000-01-01"],
  ]);
  const custom = filters.period === "custom" && isCalendarDay(filters.from) &&
    isCalendarDay(filters.to) && filters.from <= filters.to && filters.to <= today;
  const from = custom ? filters.from : starts.get(filters.period ?? "");
  if (from) {
    const to = custom && filters.to ? addCalendarDays(filters.to, 1)
      : filters.period === "yesterday" ? today : tomorrow;
    return { ...financeMonth(undefined, now), today, isMonth: false, invalidRange: false,
      start: startOfPacificDay(from), end: startOfPacificDay(to) };
  }
  return { ...financeMonth(filters.month, now), today, isMonth: true, invalidRange: filters.period === "custom" };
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
