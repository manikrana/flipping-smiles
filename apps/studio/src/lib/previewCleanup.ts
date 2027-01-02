import type { createServerClient } from "@/lib/supabase/server";

type Client = ReturnType<typeof createServerClient>;

/** Our own rule. The privacy policy only says we keep previews as long as we need them. */
export const PREVIEW_DAYS = 60;
const RUN_EVERY_MS = 6 * 60 * 60 * 1000;
// A bug here would delete paid books, so one run can only ever do so much.
const MAX_ROWS = 50;
const MAX_FOLDERS = 50;

// Folders named after a database row. Once the row is gone, so is the reason
// to keep the pictures. This also catches books a parent removed from the cart.
const FOLDERS = [
  { folder: "order-pages", table: "order_pages" },
  { folder: "order-text-images", table: "order_pages" },
  { folder: "order-sheets", table: "orders" },
  { folder: "order-covers", table: "orders" },
  { folder: "order-pdfs", table: "orders" },
  { folder: "preview-pdfs", table: "orders" },
  { folder: "characters", table: "characters" },
] as const;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

async function existingIds(supabase: Client, table: (typeof FOLDERS)[number]["table"], ids: string[]) {
  const { data, error } = await supabase.from(table).select("id").in("id", ids);
  // Never read a failed lookup as "nothing exists".
  if (error || !data) throw new Error(`Could not check ${table}: ${error?.message}`);
  return new Set(data.map((row) => row.id));
}

async function foldersWithoutRow(supabase: Client, { folder, table }: (typeof FOLDERS)[number]) {
  const orphans: string[] = [];
  for (let offset = 0; orphans.length < MAX_FOLDERS; offset += 100) {
    const { data, error } = await supabase.storage.from("assets").list(folder, { limit: 100, offset });
    if (error || !data) throw new Error(`Could not list ${folder}: ${error?.message}`);
    const ids = data.map((entry) => entry.name).filter((name) => UUID.test(name));
    if (ids.length) {
      const existing = await existingIds(supabase, table, ids);
      orphans.push(...ids.filter((id) => !existing.has(id)));
    }
    if (data.length < 100) break;
  }
  return orphans.slice(0, MAX_FOLDERS).map((id) => `${folder}/${id}`);
}

async function expiredCharacters(supabase: Client) {
  const { data, error } = await supabase.from("characters").select("id, cartoon_image_url")
    .eq("is_default", false).lt("created_at", daysAgo(PREVIEW_DAYS)).order("created_at").limit(1000);
  if (error || !data) throw new Error(`Could not list characters: ${error?.message}`);
  // Characters made from a parent's photo only: not cover kids or retired ready-made ones.
  const ids = data.filter((c) => !c.cartoon_image_url || c.cartoon_image_url.startsWith("characters/")).map((c) => c.id);
  const used = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const orders = await supabase.from("orders").select("character_id").in("character_id", ids.slice(i, i + 100));
    if (orders.error || !orders.data) throw new Error(`Could not check orders: ${orders.error?.message}`);
    orders.data.forEach((order) => used.add(order.character_id));
  }
  return ids.filter((id) => !used.has(id)).slice(0, MAX_ROWS);
}

/**
 * Deletes previews nobody ordered, 60 days after they were last touched: the
 * order, its pictures, and the child's character once no order uses it.
 * Paid orders are never touched. Until PREVIEW_CLEANUP=on it only logs what it
 * would delete.
 */
export async function cleanUpPreviews(supabase: Client, live = process.env.PREVIEW_CLEANUP === "on") {
  const cutoff = daysAgo(PREVIEW_DAYS);
  const expired = await supabase.from("orders").select("id")
    .eq("status", "pending_payment").lt("updated_at", cutoff).order("updated_at").limit(MAX_ROWS);
  if (expired.error || !expired.data) throw new Error(`Could not list previews: ${expired.error?.message}`);
  const orderIds = expired.data.map((order) => order.id);

  if (live && orderIds.length) {
    // Status and date again, in case one was paid for a moment ago.
    const { error } = await supabase.from("orders").delete()
      .in("id", orderIds).eq("status", "pending_payment").lt("updated_at", cutoff);
    if (error) throw new Error(`Could not delete previews: ${error.message}`);
  }

  const characterIds = await expiredCharacters(supabase);
  if (live && characterIds.length) {
    // The database refuses to delete a character an order still points to.
    const { error } = await supabase.from("characters").delete().in("id", characterIds).eq("is_default", false);
    if (error) throw new Error(`Could not delete characters: ${error.message}`);
  }

  const folders: string[] = [];
  for (const entry of FOLDERS) folders.push(...await foldersWithoutRow(supabase, entry));
  if (live) {
    for (const folder of folders) {
      const { data, error } = await supabase.storage.from("assets").list(folder, { limit: 1000 });
      if (error || !data) throw new Error(`Could not list ${folder}: ${error?.message}`);
      if (!data.length) continue;
      const removed = await supabase.storage.from("assets").remove(data.map((file) => `${folder}/${file.name}`));
      if (removed.error) throw new Error(`Could not empty ${folder}: ${removed.error.message}`);
    }
  }

  // Upload limits only look back an hour; the visitor's IP address isn't needed after that.
  if (live) await supabase.from("rate_limit_hits" as never).delete().lt("created_at", daysAgo(1));

  console.info(`[preview-cleanup] ${live ? "Deleted" : "Dry run, would delete"} ${orderIds.length} previews, ` +
    `${characterIds.length} characters, ${folders.length} picture folders`, live ? "" : JSON.stringify({ orderIds, characterIds, folders }));
  return { live, orderIds, characterIds, folders };
}

let lastRun = 0;

/** Called on every scheduled wake-up; does its work a few times a day. */
export async function cleanUpPreviewsWhenDue(supabase: Client) {
  if (Date.now() - lastRun < RUN_EVERY_MS) return;
  lastRun = Date.now();
  try {
    await cleanUpPreviews(supabase);
  } catch (error) {
    console.error("[preview-cleanup] Stopped early:", error);
  }
}
