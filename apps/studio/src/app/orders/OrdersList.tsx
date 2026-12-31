"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { archiveOrders, unarchiveOrders } from "./archiveActions";
import { confirmPayment } from "./actions";

const STATUS_BADGE: Record<string, string> = {
  pending_payment:    "bg-yellow-100 text-yellow-700",
  payment_submitted:  "bg-orange-100 text-orange-700",
  paid:               "bg-blue-100 text-blue-700",
  generating:      "bg-purple-100 text-purple-700",
  preview_ready:   "bg-amber-100 text-amber-700",
  pdf_ready:       "bg-green-100 text-green-700",
  sent_to_print:   "bg-gray-100 text-gray-700",
  shipped:         "bg-green-100 text-green-700",
  delivered:       "bg-green-200 text-green-800",
};

export type OrderItem = {
  id: string;
  hero_name: string;
  language: string;
  status: string;
  amount_usd: number;
  archived: boolean;
  created_at: string;
  story: { id: string; title: string } | null;
  needs_attention?: boolean;
  review_eligible?: boolean;
  cartoon_url?: string | null;
};

type Tab = "active" | "previews" | "archived";
const TABS: Tab[] = ["active", "previews", "archived"];
const TAB_LABEL: Record<Tab, string> = { active: "Active", previews: "Preview Generated", archived: "Archived" };
function tabOf(o: OrderItem): Tab {
  if (o.archived) return "archived";
  return o.status === "pending_payment" ? "previews" : "active";
}

interface Props {
  orders: OrderItem[];
}

export function OrdersList({ orders }: Props) {
  // Active = orders that brought in money; "Preview Generated" = customers who
  // made a preview but never paid (pending_payment); Archived = hidden either way.
  const [tab, setTab] = useState<Tab>("active");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Phone only: checkboxes are hidden until "Select" is tapped (bulk archive).
  const [selectMode, setSelectMode] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [archiveFeedback, setArchiveFeedback] = useState<{ text: string; failed: boolean } | null>(null);

  const filtered = orders.filter((o) => tabOf(o) === tab);

  // Group by book
  const groups: Record<string, { title: string; orders: OrderItem[] }> = {};
  const ungrouped: OrderItem[] = [];
  for (const order of filtered) {
    if (order.story) {
      if (!groups[order.story.id]) groups[order.story.id] = { title: order.story.title.replaceAll("{{hero_name}}", "[Child's name]"), orders: [] };
      groups[order.story.id].orders.push(order);
    } else {
      ungrouped.push(order);
    }
  }
  const sortedGroups = Object.entries(groups).sort(
    (a, b) =>
      new Date(b[1].orders[0].created_at).getTime() -
      new Date(a[1].orders[0].created_at).getTime()
  );
  if (ungrouped.length > 0) sortedGroups.push(["__none__", { title: "Unknown book", orders: ungrouped }]);

  const allIds = filtered.map((o) => o.id);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = allIds.some((id) => selected.has(id));
  const selectedCount = allIds.filter((id) => selected.has(id)).length;

  function toggleAll() {
    if (allSelected) {
      setSelected((s) => { const n = new Set(s); allIds.forEach((id) => n.delete(id)); return n; });
    } else {
      setSelected((s) => new Set([...s, ...allIds]));
    }
  }

  function toggleOne(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  function setArchived(ids: string[], archived: boolean) {
    setArchiveFeedback(null);
    startTransition(async () => {
      try {
        if (archived) await archiveOrders(ids);
        else await unarchiveOrders(ids);
        setSelected((previous) => {
          const remaining = new Set(previous);
          ids.forEach((id) => remaining.delete(id));
          return remaining;
        });
        const label = ids.length === 1 ? "Order" : `${ids.length} orders`;
        setArchiveFeedback({
          text: archived ? `${label} moved to Archived.` : `${label} restored.`,
          failed: false,
        });
      } catch {
        setArchiveFeedback({
          text: archived ? "Couldn’t archive the selected orders. Try again." : "Couldn’t restore the selected orders. Try again.",
          failed: true,
        });
      }
    });
  }

  function archiveButton(order: OrderItem) {
    const label = order.archived ? "Restore" : "Archive";
    return (
      <button type="button" onClick={() => setArchived([order.id], !order.archived)} disabled={isPending}
        aria-label={`${label} order ${order.id.slice(0, 8)}`}
        className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
        {label}
      </button>
    );
  }

  function reviewLink(order: OrderItem) {
    return order.review_eligible && (
      <Link href={`/orders/${order.id}#review-invitation`} className="text-xs font-medium text-brand-700 hover:underline">
        Review invitation
      </Link>
    );
  }

  const countOf = (t: Tab) => orders.filter((o) => tabOf(o) === t).length;

  return (
    <div className="space-y-6">
      {/* Tabs + bulk actions bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 border-b border-gray-200 overflow-x-auto whitespace-nowrap">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => { setTab(t); setSelected(new Set()); setSelectMode(false); }}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                tab === t
                  ? "border-brand-500 text-brand-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {TAB_LABEL[t]}
              <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">
                {countOf(t)}
              </span>
            </button>
          ))}
        </div>

        <button
          onClick={() => { setSelectMode((m) => !m); setSelected(new Set()); }}
          className="md:hidden ml-auto text-sm font-medium text-brand-600 px-2 py-1"
        >
          {selectMode ? "Done" : "Select"}
        </button>

        {someSelected && (
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-500">{selectedCount} selected</span>
            {tab !== "archived" ? (
              <button
                onClick={() => setArchived(allIds.filter((id) => selected.has(id)), true)}
                disabled={isPending}
                className="text-sm font-medium px-4 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                {isPending ? "Archiving…" : "Archive"}
              </button>
            ) : (
              <button
                onClick={() => setArchived(allIds.filter((id) => selected.has(id)), false)}
                disabled={isPending}
                className="text-sm font-medium px-4 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                {isPending ? "Restoring…" : "Restore"}
              </button>
            )}
          </div>
        )}
      </div>

      {archiveFeedback && (
        <p role={archiveFeedback.failed ? "alert" : "status"}
          className={`text-sm ${archiveFeedback.failed ? "text-red-700" : "text-green-700"}`}>
          {archiveFeedback.text}
        </p>
      )}

      {filtered.length === 0 && (
        <div className="text-center py-16 text-gray-400 text-sm">
          {tab === "previews" ? "No unpaid previews." : `No ${tab} orders.`}
        </div>
      )}

      {sortedGroups.map(([storyId, group]) => (
        <div key={storyId} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 md:px-5 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-800 text-sm md:text-base">{group.title}</h2>
            <span className="text-xs text-gray-400 whitespace-nowrap">{group.orders.length} order{group.orders.length !== 1 ? "s" : ""}</span>
          </div>

          <table className="hidden md:table w-full text-sm">
            <thead>
              <tr className="text-xs font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100">
                <th className="px-4 py-2.5 w-8">
                  <input
                    type="checkbox"
                    checked={group.orders.every((o) => selected.has(o.id))}
                    ref={(el) => {
                      if (el) el.indeterminate = group.orders.some((o) => selected.has(o.id)) && !group.orders.every((o) => selected.has(o.id));
                    }}
                    onChange={() => {
                      const ids = group.orders.map((o) => o.id);
                      const allGroupSelected = ids.every((id) => selected.has(id));
                      setSelected((s) => {
                        const n = new Set(s);
                        if (allGroupSelected) ids.forEach((id) => n.delete(id));
                        else ids.forEach((id) => n.add(id));
                        return n;
                      });
                    }}
                    className="rounded border-gray-300 text-brand-500 focus:ring-brand-400 cursor-pointer"
                  />
                </th>
                <th className="text-left px-4 py-2.5">Order ID</th>
                <th className="text-left px-4 py-2.5">Hero</th>
                <th className="text-left px-4 py-2.5">Language</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-right px-4 py-2.5">Amount</th>
                <th className="text-right px-4 py-2.5">Date</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Order actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {group.orders.map((order) => (
                <tr
                  key={order.id}
                  className={`hover:bg-gray-50 transition-colors ${selected.has(order.id) ? "bg-brand-50" : ""}`}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(order.id)}
                      onChange={() => toggleOne(order.id)}
                      className="rounded border-gray-300 text-brand-500 focus:ring-brand-400 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/orders/${order.id}`}
                      className="font-mono text-xs text-brand-600 hover:text-brand-800 transition-colors"
                      title={order.id}
                    >
                      {order.id.slice(0, 8)}…
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/orders/${order.id}`}
                      className="font-medium text-gray-900 hover:text-brand-600 transition-colors"
                    >
                      {order.hero_name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-500 uppercase text-xs font-medium">
                    {order.language}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_BADGE[order.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {order.status.replace(/_/g, " ")}
                      </span>
                      {order.needs_attention && (
                        <span
                          title="One or more pages failed to generate — open the order to retry"
                          className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700"
                        >
                          ⚠ needs attention
                        </span>
                      )}
                      {order.status === "payment_submitted" && (
                        <ConfirmPaymentButton orderId={order.id} />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-gray-700">
                    ${order.amount_usd}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-gray-400 tabular-nums whitespace-nowrap">
                    {new Date(order.created_at).toLocaleDateString(undefined, {
                      month: "short", day: "numeric", year: "numeric",
                    })}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">{reviewLink(order)}{archiveButton(order)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Phone layout: one tappable card per order instead of the wide table */}
          <ul className="md:hidden divide-y divide-gray-100">
            {group.orders.map((order) => {
              const isSel = selected.has(order.id);
              const body = (
                <>
                  {order.cartoon_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={order.cartoon_url} alt="" className="w-12 h-12 shrink-0 rounded-full object-cover bg-gray-100 border border-gray-200" />
                  ) : (
                    <div className="w-12 h-12 shrink-0 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center text-lg font-semibold text-gray-400">
                      {order.hero_name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-gray-900 truncate">{order.hero_name}</span>
                      <span className="shrink-0 text-xs text-gray-400 tabular-nums">
                        {new Date(order.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_BADGE[order.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {order.status.replace(/_/g, " ")}
                      </span>
                      {order.needs_attention && (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700">⚠ needs attention</span>
                      )}
                      <span className="ml-auto text-sm font-medium text-gray-600 tabular-nums">${order.amount_usd}</span>
                    </div>
                  </div>
                </>
              );
              return (
                <li key={order.id} className={isSel ? "bg-brand-50" : ""}>
                  {selectMode ? (
                    <label className="flex items-center gap-3 px-4 py-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleOne(order.id)}
                        className="w-5 h-5 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-400"
                      />
                      {body}
                    </label>
                  ) : (
                    <Link href={`/orders/${order.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-gray-50">
                      {body}
                      <span className="text-gray-300 text-xl leading-none">›</span>
                    </Link>
                  )}
                  {!selectMode && (
                    <div className="flex items-center justify-end gap-3 px-4 pb-3">
                      {order.status === "payment_submitted" && <ConfirmPaymentButton orderId={order.id} />}
                      {reviewLink(order)}
                      {archiveButton(order)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {/* Select-all footer when there are multiple groups */}
      {sortedGroups.length > 1 && filtered.length > 0 && (
        <div className={`${selectMode ? "flex" : "hidden md:flex"} items-center gap-3 text-sm text-gray-500`}>
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected; }}
            onChange={toggleAll}
            className="rounded border-gray-300 text-brand-500 focus:ring-brand-400 cursor-pointer"
          />
          <span>{allSelected ? "Deselect all" : "Select all"} ({filtered.length})</span>
        </div>
      )}
    </div>
  );
}

function ConfirmPaymentButton({ orderId }: { orderId: string }) {
  const [, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  if (done) return <span className="text-xs text-green-600 font-medium">✓ Confirmed</span>;

  return (
    <button
      onClick={() => startTransition(async () => {
        await confirmPayment(orderId);
        setDone(true);
      })}
      className="text-xs bg-orange-500 hover:bg-orange-600 text-white font-semibold px-2 py-0.5 rounded-full transition-colors"
    >
      Confirm payment
    </button>
  );
}
