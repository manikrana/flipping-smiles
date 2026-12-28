"use server";

import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";

export type TestAvatar = { id: string; label: string; gender: "boy" | "girl" | null; imageUrl: string };

/** Finished avatars only: ready-made ones, or the most recent ones from orders. */
export async function listTestAvatars(source: "default" | "orders"): Promise<TestAvatar[]> {
  const supabase = createServerClient();
  const { data, error } = await supabase
    .from("characters")
    .select("id, hero_name, default_gender, cartoon_image_url")
    .eq("is_default", source === "default")
    .eq("generation_status", "done")
    .not("cartoon_image_url", "is", null)
    .not("sheet_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(24);
  if (error) throw new Error(error.message);

  const genders: Record<string, "boy" | "girl"> = {};
  if (source === "orders" && data.length) {
    const { data: orders } = await supabase.from("orders").select("character_id, gender").in("character_id", data.map((c) => c.id));
    for (const o of orders ?? []) {
      if (o.character_id && (o.gender === "boy" || o.gender === "girl")) genders[o.character_id] = o.gender;
    }
  }
  const signed = await signAssets(supabase, data.map((c) => c.cartoon_image_url!));
  return data.flatMap((c) => {
    const imageUrl = signed[c.cartoon_image_url!];
    return imageUrl ? [{ id: c.id, label: c.hero_name, gender: c.default_gender ?? genders[c.id] ?? null, imageUrl }] : [];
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
