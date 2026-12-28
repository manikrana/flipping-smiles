"use server";

import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";

export type TestAvatar = { id: string; label: string; gender: "boy" | "girl" | null; imageUrl: string };

const MAX_AVATARS = 24;

/** Finished avatars only: ready-made ones, or those of children with a paid order. */
export async function listTestAvatars(source: "default" | "orders"): Promise<TestAvatar[]> {
  const supabase = createServerClient();
  const finished = () => supabase
    .from("characters")
    .select("id, hero_name, default_gender, cartoon_image_url")
    .eq("generation_status", "done")
    .not("cartoon_image_url", "is", null)
    .not("sheet_url", "is", null);

  if (source === "default") {
    const { data, error } = await finished().eq("is_default", true).order("created_at", { ascending: false }).limit(MAX_AVATARS);
    if (error) throw new Error(error.message);
    return withPictures(supabase, data.map((c) => ({ ...c, label: c.hero_name, gender: c.default_gender })));
  }

  // The child's name lives on the order; the avatar itself is often just "Hero".
  // Uploads that never became a paid order are left out: they are other
  // families' photos, and there are enough of them to bury the real orders.
  const { data: orders, error } = await supabase
    .from("orders")
    .select("character_id, hero_name, gender")
    .neq("status", "pending_payment")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const newest = [...new Map([...orders].reverse().map((o) => [o.character_id, o])).values()].reverse().filter((o) => o.character_id);
  if (!newest.length) return [];
  const { data, error: avatarError } = await finished().eq("is_default", false).in("id", newest.map((o) => o.character_id));
  if (avatarError) throw new Error(avatarError.message);
  const byId = new Map(data.map((c) => [c.id, c]));
  return withPictures(supabase, newest.flatMap((o) => {
    const avatar = byId.get(o.character_id);
    return avatar ? [{ ...avatar, label: o.hero_name, gender: o.gender }] : [];
  }).slice(0, MAX_AVATARS));
}

async function withPictures(
  supabase: ReturnType<typeof createServerClient>,
  avatars: { id: string; label: string; gender: "boy" | "girl" | null; cartoon_image_url: string | null }[],
): Promise<TestAvatar[]> {
  const signed = await signAssets(supabase, avatars.map((a) => a.cartoon_image_url!));
  return avatars.flatMap(({ id, label, gender, cartoon_image_url }) => {
    const imageUrl = signed[cartoon_image_url!];
    return imageUrl ? [{ id, label, gender, imageUrl }] : [];
  });
}

/** This page's most recent test pictures, newest first. */
export async function listPageTests(pageId: string): Promise<{ url: string; createdAt: number }[]> {
  const supabase = createServerClient();
  const folder = `page-tests/${pageId}`;
  const { data } = await supabase.storage.from("assets").list(folder, { limit: 6, sortBy: { column: "name", order: "desc" } });
  const files = (data ?? []).filter((file) => file.name.endsWith(".webp"));
  const signed = await signAssets(supabase, files.map((file) => `${folder}/${file.name}`));
  return files.flatMap((file) => {
    const url = signed[`${folder}/${file.name}`];
    return url ? [{ url, createdAt: Number.parseInt(file.name, 10) }] : [];
  });
}
