import Link from "next/link";
import { notFound } from "next/navigation";
import {
  bookMargin, financeDateRange, FINANCE_DATE_PRESETS, FINANCE_TIME_ZONE, monthlyOperatingEstimate,
  MONTHLY_RAILWAY_CENTS, MONTHLY_SUPABASE_CENTS,
} from "@/lib/bookFinance";
import { loadBookFinance } from "./data";

export const dynamic = "force-dynamic";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const date = new Intl.DateTimeFormat("en-US", { timeZone: FINANCE_TIME_ZONE, dateStyle: "medium" });
const money = (value: number | null) => value === null ? "—" : currency.format(value / 100);

export default async function FinancePage({ searchParams }: {
  searchParams: Promise<{ month?: string; period?: string; from?: string; to?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && !process.env.SITE_PASSWORD) notFound();

  const filters = await searchParams;
  const { month, current, start, end, today, isMonth, invalidRange } = financeDateRange(filters);
  const report = invalidRange ? null : await loadBookFinance(start, end).catch(() => null);
  return (
    <div className="max-w-6xl space-y-6">
      <Link href="/orders" className="text-sm text-gray-600 hover:underline">← Orders</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">Book margins and monthly profit</h1>
        <form className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm text-gray-700">
            Month · Pacific time
            <input type="month" name="month" key={month} defaultValue={month} max={current}
              className="rounded-md border border-gray-300 px-2 py-1.5" required />
          </label>
          <button className="rounded-md bg-gray-900 px-3 py-2 text-sm text-white">View month</button>
        </form>
      </div>
      <div className="space-y-3">
        <nav aria-label="Report date ranges" className="flex flex-wrap gap-2">
          {FINANCE_DATE_PRESETS.map(([period, label]) => (
            <Link key={period} href={`/orders/finance?period=${period}`}
              aria-current={filters.period === period || (period === "month" && isMonth && month === current) ? "page" : undefined}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 aria-[current=page]:border-gray-900 aria-[current=page]:font-semibold">
              {label}
            </Link>
          ))}
        </nav>
        <details open={filters.period === "custom"} className="text-sm text-gray-700">
          <summary className="w-fit cursor-pointer">Custom date range</summary>
          <form className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="period" value="custom" />
            <label className="grid gap-1">From
              <input type="date" name="from" defaultValue={filters.from ?? `${current}-01`} max={today}
                className="rounded-md border border-gray-300 px-2 py-1.5" required />
            </label>
            <label className="grid gap-1">Through
              <input type="date" name="to" defaultValue={filters.to ?? today} max={today}
                className="rounded-md border border-gray-300 px-2 py-1.5" required />
            </label>
            <button className="rounded-md bg-gray-900 px-3 py-2 text-white">View range</button>
          </form>
        </details>
      </div>
      {report ? <FinanceReport report={report} isMonth={isMonth} currentMonth={month === current} /> : (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
          {invalidRange ? "Enter a valid date range ending today or earlier." : "Couldn’t load finance records. Refresh to try again."}
        </p>
      )}
    </div>
  );
}

function amountColor(value: number | null) {
  if (value === null || value === 0) return "text-gray-700";
  return value < 0 ? "text-red-700" : "text-emerald-800";
}

function FinanceCard({ label, value, note, highlight = false }: {
  label: string;
  value: number | null;
  note: string;
  highlight?: boolean;
}) {
  const background = highlight && value
    ? value < 0 ? "border-red-100 bg-red-50" : "border-emerald-100 bg-emerald-50"
    : "border-gray-100 bg-gray-50";
  return (
    <section className={`rounded-xl border p-4 ${background}`}>
      <h2 className="text-sm font-medium text-gray-700">{label}</h2>
      <p className={`my-1 text-2xl font-bold tabular-nums ${highlight ? amountColor(value) : ""}`}>{money(value)}</p>
      <p className="text-sm text-gray-500">{note}</p>
    </section>
  );
}

function FinanceReport({ report, isMonth, currentMonth }: {
  report: Awaited<ReturnType<typeof loadBookFinance>>;
  isMonth: boolean;
  currentMonth: boolean;
}) {
  const { books, ai } = report;
  const gross = books.reduce((sum, book) => sum + book.gross, 0);
  const fees = books.reduce((sum, book) => sum + book.fee, 0);
  const refunds = books.reduce((sum, book) => sum + (book.refund ?? 0), 0);
  const print = books.reduce((sum, book) => sum + (book.print ?? 0), 0);
  const missingPrint = books.filter((book) => book.print === null).length;
  const profit = isMonth ? monthlyOperatingEstimate(books, ai.total) : null;
  const margins = books.map(bookMargin).filter((margin): margin is number => margin !== null);
  const contribution = margins.length ? margins.reduce((sum, margin) => sum + margin, 0) : null;
  const averageSale = books.length ? ` · ${money(gross / books.length)} avg per book` : "";
  const aiKnown = books.filter((book) => book.ai !== null);
  const averageBookAi = aiKnown.length
    ? `${money(aiKnown.reduce((sum, book) => sum + (book.ai ?? 0), 0) / aiKnown.length)} avg for books with generation costs`
    : "No per-book generation costs available";

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FinanceCard label="Captured sales" value={gross}
          note={`${books.length} books${averageSale} · ${report.verifiedCheckouts} live checkouts verified`} />
        <FinanceCard label="After Stripe fees and known refunds" value={gross - fees - refunds}
          note={report.unverifiedCheckouts
            ? `${money(fees)} in fees incl. estimates · ${report.unverifiedCheckouts} checkouts unverified`
            : `${money(fees)} fees · ${money(refunds)} refunded`} />
        <FinanceCard label="Gelato receipts" value={missingPrint === books.length && books.length > 0 ? null : -print}
          note={missingPrint ? `${missingPrint} books without verified USD print costs` : "Print, postage and tax, less Gelato refunds"} />
        <FinanceCard label="Gemini spend estimate" value={-ai.total} note={averageBookAi} />
        <FinanceCard label="Contribution estimate" value={contribution} highlight
          note={margins.length ? `${margins.length} of ${books.length} books with print and generation costs` : "Waiting for print and generation costs"} />
        {isMonth && (
          <>
            <FinanceCard label="Railway + Supabase" value={-MONTHLY_RAILWAY_CENTS - MONTHLY_SUPABASE_CENTS}
              note={`${money(MONTHLY_RAILWAY_CENTS)} Railway · ${money(MONTHLY_SUPABASE_CENTS)} Supabase`} />
            <FinanceCard label="Monthly operating estimate" value={profit} highlight
              note={missingPrint ? "Pending missing print costs"
                : currentMonth ? "Month to date with full monthly upkeep" : "Selected payment month"} />
          </>
        )}
      </div>
      {!isMonth && <p className="text-sm text-gray-500">Choose a calendar month to see monthly upkeep and the operating estimate.</p>}
      <p className="text-sm text-gray-500">
        Gemini calls in this period cost an estimated {money(ai.paidBooks)} for books paid in this report,
        {" "}{money(ai.otherBooks)} for other linked orders, and {money(ai.unlinked)} without an order link.
        {" "}{report.fullyRefundedCheckouts} verified checkouts were fully refunded
        {report.excludedCheckouts > 0 && ` and ${report.excludedCheckouts} were excluded by Stripe status`}.
      </p>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Per-book contribution</h2>
        {books.length ? (
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full min-w-[48rem] text-left text-sm tabular-nums">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {["Book", "Paid", "Stripe fee", "Refund", "Print + shipping", "Gemini est.", "Direct cost", "Margin est."].map((label) => (
                    <th scope="col" key={label} className="px-3 py-2 font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {books.map((book) => {
                  const margin = bookMargin(book);
                  return (
                    <tr key={book.id} className="border-t align-top">
                      <th scope="row" className="px-3 py-2 font-normal">
                        <Link href={`/orders/${book.id}`} className="font-medium text-amber-800 hover:underline">
                          {book.title} · {book.id.slice(0, 8)}
                        </Link>
                        <p className="text-xs text-gray-600">{date.format(new Date(book.paidAt))}</p>
                      </th>
                      <td className="px-3 py-2">{money(book.gross)}</td>
                      <td className="px-3 py-2">{money(book.fee)}{book.stripeNote && (
                        <p className="text-xs text-amber-800">Estimated · {book.stripeNote}</p>
                      )}</td>
                      <td className="px-3 py-2">{book.refund === null ? "Unknown" : money(book.refund)}</td>
                      <td className="px-3 py-2">{money(book.print)}
                        <p className="text-xs text-gray-600">{book.printNote}</p>
                      </td>
                      <td className="px-3 py-2">{money(book.ai)}</td>
                      <td className="px-3 py-2">{money(book.print === null || book.ai === null ? null : book.fee + book.print + book.ai)}</td>
                      <td className={`px-3 py-2 font-semibold ${amountColor(margin)}`}>{margin === null ? "Pending" : money(margin)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-gray-600">No Stripe-linked books with a payment receipt job in this period.</p>}
      </section>
      <p className="max-w-3xl text-sm text-gray-600">
        Payments, recorded refunds and the linked Gelato receipts belong to the original payment month.
        Gemini spend and upkeep are charged once to the selected month. Per-book Gemini estimates include
        linked calls and a standard avatar allowance for personalized characters. Orders without a payment
        receipt job, unreconciled Stripe refunds or disputes, unlinked reprints and other expenses are outside this estimate.
      </p>
    </>
  );
}
