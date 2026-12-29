import Link from "next/link";
import { notFound } from "next/navigation";
import {
  bookMargin, financeMonth, FINANCE_TIME_ZONE, monthlyOperatingEstimate,
  MONTHLY_RAILWAY_CENTS, MONTHLY_SUPABASE_CENTS,
} from "@/lib/bookFinance";
import { loadBookFinance } from "./data";

export const dynamic = "force-dynamic";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const date = new Intl.DateTimeFormat("en-US", { timeZone: FINANCE_TIME_ZONE, dateStyle: "medium" });
const money = (value: number | null) => value === null ? "—" : currency.format(value / 100);

export default async function FinancePage({ searchParams }: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && !process.env.SITE_PASSWORD) notFound();

  const { month, current, start, end } = financeMonth((await searchParams).month);
  const report = await loadBookFinance(start, end).catch(() => null);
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
      {report ? <FinanceReport report={report} currentMonth={month === current} /> : (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
          Couldn’t load finance records. Refresh to try again.
        </p>
      )}
    </div>
  );
}

function FinanceReport({ report, currentMonth }: {
  report: Awaited<ReturnType<typeof loadBookFinance>>;
  currentMonth: boolean;
}) {
  const { books, ai } = report;
  const gross = books.reduce((sum, book) => sum + book.gross, 0);
  const fees = books.reduce((sum, book) => sum + book.fee, 0);
  const refunds = books.reduce((sum, book) => sum + (book.refund ?? 0), 0);
  const print = books.reduce((sum, book) => sum + (book.print ?? 0), 0);
  const missingPrint = books.filter((book) => book.print === null).length;
  const profit = monthlyOperatingEstimate(books, ai.total);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Captured sales", money(gross), `${books.length} books · ${report.verifiedCheckouts} live checkouts verified`],
          ["Stripe fees and refunds", money(-(fees + refunds)), report.unverifiedCheckouts
            ? `${report.unverifiedCheckouts} checkouts unverified · estimated fees, refunds unknown`
            : `${money(fees)} fees · ${money(refunds)} refunded`],
          ["Gelato receipts", money(missingPrint === books.length && books.length > 0 ? null : -print),
            missingPrint ? `${missingPrint} books without verified USD print costs` : "Print, postage and tax, less Gelato refunds"],
          ["Gemini spend estimate", money(-ai.total), "All calls logged this month"],
          ["Railway + Supabase", money(-MONTHLY_RAILWAY_CENTS - MONTHLY_SUPABASE_CENTS),
            `${money(MONTHLY_RAILWAY_CENTS)} Railway · ${money(MONTHLY_SUPABASE_CENTS)} Supabase`],
          ["Monthly operating estimate", money(profit), missingPrint
            ? "Pending missing print costs"
            : currentMonth ? "Month to date with full monthly upkeep" : "Selected payment month"],
        ].map(([label, amount, note]) => (
          <section key={label} className="rounded-xl border bg-white p-4">
            <h2 className="text-sm font-medium text-gray-700">{label}</h2>
            <p className="my-1 text-2xl font-bold tabular-nums">{amount}</p>
            <p className="text-sm text-gray-600">{note}</p>
          </section>
        ))}
      </div>
      <p className="text-sm text-gray-700">
        Gemini calls this month cost an estimated {money(ai.paidBooks)} for books paid in this report,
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
                      <td className="px-3 py-2 font-semibold">{margin === null ? "Pending" : money(margin)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-gray-600">No Stripe-linked books with a payment receipt job this month.</p>}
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
