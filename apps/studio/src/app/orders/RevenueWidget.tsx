"use client";

import { useMemo, useState } from "react";

export type RevenueOrder = {
  id: string;
  amount_usd: number;
  created_at: string;
  stripe_payment_intent_id: string | null;
  /** What Gelato charged (USD, tax incl.); null = no receipt yet / unknown. */
  gelato_cost: number | null;
  /** Estimated Gemini image-generation spend for this order (USD). */
  ai_cost: number;
};

type Preset = "today" | "yesterday" | "this_week" | "this_month" | "previous_month" | "this_year" | "all_time" | "custom";

const PRESETS: { value: Preset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
  { value: "this_year", label: "This year" },
  { value: "all_time", label: "All time" },
  { value: "custom", label: "Custom range" },
];

// Stripe's standard US card pricing, charged once per payment (a cart with
// several books is one payment, so it pays the $0.30 once).
const STRIPE_PERCENT = 0.029;
const STRIPE_FIXED = 0.3;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const toInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromInput = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** [start, end) in the browser's local time zone; null = unbounded. */
function presetRange(p: Preset, now: Date): [Date | null, Date | null] {
  const today = startOfDay(now);
  switch (p) {
    case "today": return [today, addDays(today, 1)];
    case "yesterday": return [addDays(today, -1), today];
    case "this_week": return [addDays(today, -today.getDay()), addDays(today, 1)]; // weeks start Sunday
    case "this_month": return [new Date(today.getFullYear(), today.getMonth(), 1), addDays(today, 1)];
    case "previous_month": return [new Date(today.getFullYear(), today.getMonth() - 1, 1), new Date(today.getFullYear(), today.getMonth(), 1)];
    case "this_year": return [new Date(today.getFullYear(), 0, 1), addDays(today, 1)];
    default: return [null, null];
  }
}

/** Stripe fees, grouped by payment so a multi-book cart pays the fixed fee once. */
function stripeFees(list: RevenueOrder[]): number {
  const payments = new Map<string, number>();
  for (const o of list) {
    if (!o.stripe_payment_intent_id) continue; // not paid through Stripe: no fee
    payments.set(o.stripe_payment_intent_id, (payments.get(o.stripe_payment_intent_id) ?? 0) + Number(o.amount_usd || 0));
  }
  let fees = 0;
  for (const amount of payments.values()) if (amount > 0) fees += amount * STRIPE_PERCENT + STRIPE_FIXED;
  return fees;
}

const usd = (n: number) => n.toLocaleString(undefined, { style: "currency", currency: "USD" });

export function RevenueWidget({ orders }: { orders: RevenueOrder[] }) {
  const [preset, setPreset] = useState<Preset>("this_month");
  const now = new Date();
  const [customFrom, setCustomFrom] = useState(toInput(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [customTo, setCustomTo] = useState(toInput(now));

  const { revenue, net, fees, count, gelato, ai, pending, pnl } = useMemo(() => {
    const [start, end] = preset === "custom"
      ? [customFrom ? fromInput(customFrom) : null, customTo ? addDays(fromInput(customTo), 1) : null]
      : presetRange(preset, new Date());
    const inRange = orders.filter((o) => {
      const t = new Date(o.created_at).getTime();
      return (!start || t >= start.getTime()) && (!end || t < end.getTime());
    });
    const revenue = inRange.reduce((sum, o) => sum + Number(o.amount_usd || 0), 0);
    const fees = stripeFees(inRange);
    const net = revenue - fees;
    // Profit only over orders Gelato has billed, so a missing receipt doesn't
    // make the period look more profitable than it is.
    const known = inRange.filter((o) => o.gelato_cost !== null);
    const gelato = known.reduce((sum, o) => sum + (o.gelato_cost ?? 0), 0);
    const knownNet = known.reduce((sum, o) => sum + Number(o.amount_usd || 0), 0) - stripeFees(known);
    const pending = inRange.length - known.length;
    const ai = inRange.reduce((sum, o) => sum + (o.ai_cost || 0), 0);
    const knownAi = known.reduce((sum, o) => sum + (o.ai_cost || 0), 0);
    return { revenue, fees, net, count: inRange.length, gelato, ai, pending, pnl: known.length ? knownNet - gelato - knownAi : null };
  }, [orders, preset, customFrom, customTo]);

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-4 md:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Revenue · sent to Gelato</h2>
        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value as Preset)}
          className="text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-white"
        >
          {PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </div>

      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input type="date" value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)}
            className="border border-gray-300 rounded-lg px-2.5 py-1.5" />
          <span className="text-gray-400">to</span>
          <input type="date" value={customTo} min={customFrom || undefined} onChange={(e) => setCustomTo(e.target.value)}
            className="border border-gray-300 rounded-lg px-2.5 py-1.5" />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Orders</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{count}</p>
          <p className="text-xs text-gray-400 mt-0.5">{count > 0 ? `≈ ${usd(revenue / count)} avg order` : "Sent to Gelato"}</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Total revenue</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{usd(revenue)}</p>
          <p className="text-xs text-gray-400 mt-0.5">Incl. shipping paid</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-xs text-gray-500">After Stripe fees</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{usd(net)}</p>
          <p className="text-xs text-gray-400 mt-0.5">−{usd(fees)} (2.9% + $0.30)</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Paid to Gelato</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{usd(gelato)}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {pending > 0 ? `${pending} order${pending === 1 ? "" : "s"} awaiting receipt` : "Printing + shipping, tax incl."}
          </p>
        </div>
        <div className="rounded-lg bg-gray-50 p-3" title="Estimated Gemini spend: avatar, previews, pages, cover, checks and retries">
          <p className="text-xs text-gray-500">Image generation (AI)</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{usd(ai)}</p>
          <p className="text-xs text-gray-400 mt-0.5">{count > 0 ? `≈ ${usd(ai / count)} per order` : "Estimated Gemini spend"}</p>
        </div>
        <div className={`rounded-lg p-3 ${(pnl ?? 0) >= 0 ? "bg-green-50" : "bg-red-50"}`}>
          <p className="text-xs text-gray-500">Contribution estimate</p>
          <p className={`text-2xl font-bold tabular-nums ${(pnl ?? 0) >= 0 ? "text-green-700" : "text-red-700"}`}>
            {pnl === null ? "—" : usd(pnl)}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">{pnl === null ? "No verified receipts in this range" : pending > 0 ? "Billed orders only" : "After Stripe, Gelato, AI"}</p>
        </div>
      </div>
    </section>
  );
}
