"use server";

import { BOOK_SAMPLES_FOLDER, bookSampleName, parseBookSampleName, parsePageTestName, type SampleGender } from "@kitabee/core";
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

export type PageTest = { name: string; url: string; createdAt: number; gender: SampleGender | null; readyMade: boolean };

/** This page's most recent test pictures, newest first. */
export async function listPageTests(pageId: string): Promise<PageTest[]> {
  const supabase = createServerClient();
  const folder = `page-tests/${pageId}`;
  const { data } = await supabase.storage.from("assets").list(folder, { limit: 6, sortBy: { column: "name", order: "desc" } });
  const tests = (data ?? []).flatMap((file) => {
    const test = parsePageTestName(file.name);
    return test ? [{ ...test, name: file.name }] : [];
  });
  const signed = await signAssets(supabase, tests.map((test) => `${folder}/${test.name}`));
  return tests.flatMap((test) => {
    const url = signed[`${folder}/${test.name}`];
    return url ? [{ ...test, url }] : [];
  });
}

async function samplePaths(supabase: ReturnType<typeof createServerClient>, storyId: string, pageId: string) {
  const folder = `${BOOK_SAMPLES_FOLDER}/${storyId}`;
  const { data, error } = await supabase.storage.from("assets").list(folder, { limit: 100 });
  if (error) throw new Error(error.message);
  return data.filter((file) => parseBookSampleName(file.name)?.pageId === pageId).map((file) => `${folder}/${file.name}`);
}

/** The picture shoppers see for this page on the book's page in the Store, if any. */
export async function getPageSample(storyId: string, pageId: string): Promise<string | null> {
  const supabase = createServerClient();
  const [path] = await samplePaths(supabase, storyId, pageId);
  return path ? (await signAssets(supabase, [path]))[path] || null : null;
}

/** Copies a test picture to the Store's book page, replacing this page's earlier one. */
export async function showTestOnBookPage(input: {
  storyId: string; pageId: string; testName: string; gender: SampleGender; hasPermission: boolean;
}): Promise<string> {
  const test = parsePageTestName(input.testName);
  if (!test) throw new Error("That test picture can't be used.");
  // The privacy policy promises customers' children never appear in marketing.
  if (!test.readyMade && !input.hasPermission) throw new Error("This needs the permission of the child's parent.");
  const supabase = createServerClient();
  const { data: page } = await supabase.from("story_pages").select("id").eq("id", input.pageId).eq("story_id", input.storyId).maybeSingle();
  if (!page) throw new Error("That page isn't in this book.");

  const assets = supabase.storage.from("assets");
  const { data: picture, error } = await assets.download(`page-tests/${input.pageId}/${input.testName}`);
  if (error || !picture) throw new Error("Couldn't read the test picture.");
  const path = `${BOOK_SAMPLES_FOLDER}/${input.storyId}/${bookSampleName(input.pageId, test.gender ?? input.gender)}`;
  const { error: uploadError } = await assets.upload(path, Buffer.from(await picture.arrayBuffer()), { contentType: "image/webp", upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  // Boy and girl versions have different names: keep only the one just picked.
  const older = (await samplePaths(supabase, input.storyId, input.pageId)).filter((other) => other !== path);
  if (older.length) {
    const { error: removeError } = await assets.remove(older);
    if (removeError) throw new Error(removeError.message);
  }
  return (await signAssets(supabase, [path]))[path] ?? "";
}

export async function removePageSample(storyId: string, pageId: string): Promise<void> {
  const supabase = createServerClient();
  const paths = await samplePaths(supabase, storyId, pageId);
  if (!paths.length) return;
  const { error } = await supabase.storage.from("assets").remove(paths);
  if (error) throw new Error(error.message);
}
