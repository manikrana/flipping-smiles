import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { canSelectHistoryAttempt, FULL_IMAGE_SUFFIX, HISTORY_BUCKET, historyCutoff } from "@/lib/generationHistory";
import { saveAttemptFeedback } from "./actions";
import { SelectAttempt } from "./SelectAttempt";

const EVENTS_PER_PAGE = 24;

export default async function GenerationHistory({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ batch?: string }>;
}) {
  const password = process.env.SITE_PASSWORD;
  if (!password || (await cookies()).get("flippingsmiles_unlocked")?.value !== password) notFound();

  const { id } = await params;
  const { batch } = await searchParams;
  const index = Number(batch ?? 0);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
    !Number.isSafeInteger(index) || index < 0 || index > 10_000) notFound();
  const offset = index * EVENTS_PER_PAGE;
  const supabase = createServerClient();
  const [{ data: events, error }, { data: order }, { data: orderPages }] = await Promise.all([
    supabase.from("order_generation_history").select("*")
      .eq("order_id", id).gte("created_at", historyCutoff())
      .order("created_at", { ascending: false }).order("id")
      .range(offset, offset + EVENTS_PER_PAGE),
    supabase.from("orders").select("status,gelato_order_id,archived").eq("id", id).maybeSingle(),
    supabase.from("order_pages").select("*").eq("order_id", id),
  ]);
  if (error) throw new Error("Could not load generation history.");
  const canEdit = order && !order.archived && !order.gelato_order_id &&
    ["paid", "generating", "preview_ready", "pdf_ready"].includes(order.status);
  const pages = new Map(orderPages?.map((page) => [page.page_number, page]));

  const rows = events.slice(0, EVENTS_PER_PAGE);
  const paths = rows.flatMap((event) => [
    ...(event.image_saved ? [`${event.id}.webp`] : event.full_image_saved ? [`${event.id}${FULL_IMAGE_SUFFIX}.webp`] : []),
    ...(event.head_saved ? [`${event.id}-head.webp`] : []),
  ]);
  const { data: signed } = paths.length
    ? await supabase.storage.from(HISTORY_BUCKET).createSignedUrls(paths, 600)
    : { data: [] };
  const images = new Map(signed?.map((image) => [image.path, image.signedUrl]));

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-6">
      <Link href={`/orders/${id}`} className="text-sm text-brand-700">← Back to order</Link>
      <h1 className="text-2xl font-bold">Generation history</h1>
      <p className="text-sm text-gray-600">Attempts from the last 30 days. Optional feedback records what you see without changing the automated decision.</p>
      {!rows.length && <p className="text-sm text-gray-600">No attempts in this time window.</p>}
      {rows.map((event) => {
        const scene = images.get(`${event.id}.webp`) ?? images.get(`${event.id}${FULL_IMAGE_SUFFIX}.webp`);
        const page = event.page_number === null ? undefined : pages.get(event.page_number);
        const head = images.get(`${event.id}-head.webp`);
        return (
          <article key={event.id} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="font-semibold">
              {event.page_number == null ? "Cover" : `Page ${event.page_number}`} · {event.attempt ? `Attempt ${event.attempt} · ` : ""}{event.stage} · {event.outcome}
            </h2>
            <p className="text-xs text-gray-600">
              {new Date(event.created_at).toISOString()} · Run {event.run_id} · {event.model} · {event.prompt_version}
              {event.reference_angle && ` · ${event.reference_angle}`}
            </p>
            {event.reason && <p className="text-sm text-gray-700">{event.reason}</p>}
            {(scene || head) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {scene && <img className="rounded-lg" src={scene} alt="Generated scene" loading="lazy" />}
                {head && <img className="max-w-full rounded-lg" src={head} alt="Head crop" loading="lazy" />}
              </div>
            )}
            {page?.selected_attempt_id === event.id ? (
              <p className="text-sm font-semibold text-green-800">Selected for Page {event.page_number}</p>
            ) : canEdit && page && page.selected_attempt_id !== undefined && ["pending", "failed", "done"].includes(page.generation_status) &&
              scene && canSelectHistoryAttempt(event) && (
              <SelectAttempt orderId={id} attemptId={event.id} fullResolution={event.full_image_saved} />
            )}
            {(scene || head) && event.stage !== "reference" && event.stage !== "repair input" && (
              <form action={saveAttemptFeedback.bind(null, id, event.id)} className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  Optional feedback
                  <select name="label" className="rounded border px-2 py-1" defaultValue={event.reviewer_label ?? ""}>
                    <option value="">None</option>
                    <option value="looks_good">Looks good</option>
                    <option value="hair">Hair mismatch</option>
                    <option value="anatomy">Anatomy defect</option>
                    <option value="other">Other defect</option>
                  </select>
                </label>
                <button type="submit" className="rounded border px-3 py-1">Save feedback</button>
              </form>
            )}
          </article>
        );
      })}
      <nav className="flex gap-4 text-sm text-brand-700" aria-label="History pagination">
        {index > 0 && <Link href={`?batch=${index - 1}`}>Newer attempts</Link>}
        {events.length > EVENTS_PER_PAGE && <Link href={`?batch=${index + 1}`}>Older attempts</Link>}
      </nav>
    </main>
  );
}
