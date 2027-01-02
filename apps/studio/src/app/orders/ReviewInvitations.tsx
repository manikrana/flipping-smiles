import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { reviewInvitesEnabled } from "@/lib/reviewInvites";
import { confirmReviewDelivery, sendDueReviewRequests, sendOrderReviewEmail } from "./reviewActions";
import { ADMIN_EMAIL } from "@/lib/email";
import { hasReviewTestRecipient } from "@/lib/manualReviewInvite";
import { TestReviewEmailButton } from "./TestReviewEmailButton";

const button = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40";

export async function ReviewInvitations({ notice }: { notice?: string }) {
  const { data: requests, error } = await createServerClient().from("review_requests")
    .select("order_id, due_at, sent_at, status, last_error").order("due_at", { ascending: false }).limit(20);
  const enabled = reviewInvitesEnabled();
  return (
    <details id="review-invitations" open={notice ? true : undefined} className="rounded-xl border bg-white p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Review invitations
        {!enabled && <span className="ml-2 font-normal text-gray-500">Automatic email sending is off</span>}
      </summary>
      <div className="mt-3 space-y-3 text-sm">
        {notice && <p role="status">{notice}</p>}
        <p className="text-gray-600">Open a shipped or delivered order to queue its invitation. One invitation covers the checkout.</p>
        <form action={sendDueReviewRequests}>
          <button disabled={!enabled || !!error} className={button}>Process due invitations</button>
        </form>
        {error ? <p role="alert">Could not load review invitations.</p> : (
          <ul className="divide-y">
            {requests?.map((request) => (
              <li key={request.order_id} className="py-2">
                <Link href={`/orders/${request.order_id}#review-invitation`} className="font-semibold underline">{request.order_id.slice(0, 8)}</Link>
                {" · "}<InvitationStatus request={request} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

type Invitation = {
  status: string;
  due_at: string;
  sent_at: string | null;
  last_error: string | null;
};

function InvitationStatus({ request }: { request: Invitation }) {
  return (
    <>
      {request.status === "pending" ? `Queued · Due ${new Date(request.due_at).toISOString().slice(0, 10)} UTC` :
        request.status === "sent" && request.sent_at ? `Sent ${new Date(request.sent_at).toISOString().slice(0, 10)} UTC` :
        request.status[0].toUpperCase() + request.status.slice(1)}
      {request.last_error && ` · ${request.last_error}`}
    </>
  );
}

export async function OrderReviewInvitation({ id, paymentIntentId, status, notice }: {
  id: string;
  paymentIntentId: string;
  status: "shipped" | "delivered";
  notice?: string;
}) {
  const { data: request, error } = await createServerClient().from("review_requests")
    .select("status, due_at, sent_at, last_error, attempts").eq("payment_intent_id", paymentIntentId).maybeSingle();
  const recordDelivery = confirmReviewDelivery.bind(null, id);
  const canSend = !error && status === "delivered" && process.env.SITE_PASSWORD &&
    (!request || (request.status === "pending" && request.attempts === 0));
  const useTestInbox = canSend ? await hasReviewTestRecipient(id) : null;
  const testInboxLabel = useTestInbox ? ADMIN_EMAIL.replace(/^(.{3}).+@/, "$1…@") : undefined;
  return (
    <section id="review-invitation" className="space-y-3 rounded-xl border bg-white p-4 text-sm">
      <h2 className="font-semibold">Review invitation</h2>
      {notice && <p role="status">{notice}</p>}
      {!reviewInvitesEnabled() && <p className="text-gray-600">Automatic email sending is off. Invitations can still be queued.</p>}
      {error ? <p role="alert">Could not load this checkout’s invitation.</p>
        : request && <p><InvitationStatus request={request} /></p>}
      {!error && (!request || (status === "shipped" && request.status === "pending")) && (
        <form action={recordDelivery} className="space-y-2">
          <p className="text-gray-600">Invitations become due three days after delivery and wait for other books in the same checkout.</p>
          {status === "shipped" ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirmed" required /> The carrier or customer confirmed delivery
            </label>
          ) : <input type="hidden" name="confirmed" value="on" />}
          <button className={button}>{status === "shipped" ? "Confirm delivery and queue invitation" : "Queue review invitation"}</button>
        </form>
      )}
      {canSend && useTestInbox !== null && (
        <TestReviewEmailButton action={sendOrderReviewEmail.bind(null, id, useTestInbox)} testInboxLabel={testInboxLabel} />
      )}
    </section>
  );
}
