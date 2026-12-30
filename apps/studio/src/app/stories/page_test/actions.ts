"use server";

import { BOOK_SAMPLES_FOLDER, COVER_KIDS_FOLDER, bookSampleMarkName, bookSampleName, parseBookSampleMark, parseBookSampleName, parsePageTestName, pageTestName, type SampleGender } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { resolveStoragePath, signAssets } from "@/lib/supabase/assets";

export type TestAvatar = { id: string; label: string; gender: "boy" | "girl" | null; imageUrl: string };

const MAX_AVATARS = 24;

/** Finished avatars only: this book's cover kid, ready-made ones, or those of children with a paid order. */
export async function listTestAvatars(source: "cover" | "default" | "orders", storyId: string): Promise<TestAvatar[]> {
  const supabase = createServerClient();
  const finished = () => supabase
    .from("characters")
    .select("id, hero_name, default_gender, cartoon_image_url")
    .eq("generation_status", "done")
    .not("cartoon_image_url", "is", null)
    .not("sheet_url", "is", null);

  if (source === "cover") {
    const { data, error } = await finished().like("cartoon_image_url", `${COVER_KIDS_FOLDER}/${storyId}/%`).order("created_at", { ascending: false }).limit(4);
    if (error) throw new Error(error.message);
    return withPictures(supabase, data.map((c) => ({ ...c, label: c.default_gender === "girl" ? "Cover girl" : "Cover boy", gender: c.default_gender })));
  }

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

type Supabase = ReturnType<typeof createServerClient>;

async function listSamples(supabase: Supabase, storyId: string) {
  const { data, error } = await supabase.storage.from("assets").list(`${BOOK_SAMPLES_FOLDER}/${storyId}`, { limit: 200 });
  if (error) throw new Error(error.message);
  const names = data.map((file) => file.name);
  return {
    marked: names.flatMap((name) => parseBookSampleMark(name) ?? []),
    pictures: names.flatMap((name) => {
      const picture = parseBookSampleName(name);
      return picture ? [{ ...picture, path: `${BOOK_SAMPLES_FOLDER}/${storyId}/${name}` }] : [];
    }),
  };
}

export type PageSample = { marked: boolean; pictures: Record<SampleGender, string | null>; markedCount: number };

/** Whether this page is a sample on the Store's book page, and its boy and girl pictures. */
export async function getPageSample(storyId: string, pageId: string): Promise<PageSample> {
  const supabase = createServerClient();
  const { marked, pictures } = await listSamples(supabase, storyId);
  const mine = pictures.filter((picture) => picture.pageId === pageId);
  const signed = await signAssets(supabase, mine.map((picture) => picture.path));
  const urlFor = (gender: SampleGender) => signed[mine.find((picture) => picture.gender === gender)?.path ?? ""] || null;
  return {
    marked: marked.includes(pageId),
    pictures: { boy: urlFor("boy"), girl: urlFor("girl") },
    markedCount: marked.length,
  };
}

export type StoreReadiness = {
  covers: Record<SampleGender, boolean>;
  /** Pages marked "Sample", with the pictures each one has. */
  samples: { pageId: string; boy: boolean; girl: boolean }[];
};

/** What shoppers see on the book's page: a boy and a girl version of the cover and of every sample. */
export async function getStoreReadiness(storyId: string): Promise<StoreReadiness> {
  const supabase = createServerClient();
  const [{ data: story, error }, { marked, pictures }] = await Promise.all([
    supabase.from("stories").select("cover_image_url, cover_image_url_girl").eq("id", storyId).single(),
    listSamples(supabase, storyId),
  ]);
  if (error) throw new Error(error.message);
  const has = (pageId: string, gender: SampleGender) => pictures.some((picture) => picture.pageId === pageId && picture.gender === gender);
  return {
    covers: { boy: !!story.cover_image_url, girl: !!story.cover_image_url_girl },
    samples: marked.map((pageId) => ({ pageId, boy: has(pageId, "boy"), girl: has(pageId, "girl") })),
  };
}

async function requirePage(supabase: Supabase, storyId: string, pageId: string) {
  const { data } = await supabase.from("story_pages").select("id").eq("id", pageId).eq("story_id", storyId).maybeSingle();
  if (!data) throw new Error("That page isn't in this book.");
}

async function mark(supabase: Supabase, storyId: string, pageId: string) {
  const { error } = await supabase.storage.from("assets").upload(
    `${BOOK_SAMPLES_FOLDER}/${storyId}/${bookSampleMarkName(pageId)}`, Buffer.from("sample"), { contentType: "text/plain", upsert: true });
  if (error) throw new Error(error.message);
}

/** Turning a page off keeps its picture, so it can come back for free. */
export async function setPageSample(storyId: string, pageId: string, on: boolean): Promise<PageSample> {
  const supabase = createServerClient();
  if (on) {
    await requirePage(supabase, storyId, pageId);
    await mark(supabase, storyId, pageId);
  } else {
    const { error } = await supabase.storage.from("assets").remove([`${BOOK_SAMPLES_FOLDER}/${storyId}/${bookSampleMarkName(pageId)}`]);
    if (error) throw new Error(error.message);
  }
  return getPageSample(storyId, pageId);
}

/** Uses a test picture as this page's boy or girl sample, replacing that one only. */
export async function saveTestAsSample(input: {
  storyId: string; pageId: string; testName: string; gender: SampleGender; hasPermission: boolean;
}): Promise<PageSample> {
  const test = parsePageTestName(input.testName);
  if (!test) throw new Error("That test picture can't be used.");
  // The privacy policy promises customers' children never appear in marketing.
  if (!test.readyMade && !input.hasPermission) throw new Error("This needs the permission of the child's parent.");
  const supabase = createServerClient();
  await requirePage(supabase, input.storyId, input.pageId);

  const assets = supabase.storage.from("assets");
  const { data: picture, error } = await assets.download(`page-tests/${input.pageId}/${input.testName}`);
  if (error || !picture) throw new Error("Couldn't read the test picture.");
  const path = `${BOOK_SAMPLES_FOLDER}/${input.storyId}/${bookSampleName(input.pageId, test.gender ?? input.gender)}`;
  const { error: uploadError } = await assets.upload(path, Buffer.from(await picture.arrayBuffer()), { contentType: "image/webp", upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  await mark(supabase, input.storyId, input.pageId);
  return getPageSample(input.storyId, input.pageId);
}

// A test picture touched up outside Studio. It goes straight from the browser
// to storage (too big for a server action), then takes its original's place.
export async function startFixedTestUpload(pageId: string): Promise<{ path: string; uploadUrl: string }> {
  const supabase = createServerClient();
  const path = `page-tests/${pageId}/upload-${Date.now()}`;
  const { data, error } = await supabase.storage.from("assets").createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Couldn't start the upload: ${error?.message}`);
  return { path, uploadUrl: data.signedUrl };
}

/** Saves the upload as a new test showing the same child as `testName`, so the same permission rule applies. */
export async function finishFixedTestUpload(input: {
  pageId: string; testName: string; gender: SampleGender; path: string;
}): Promise<string> {
  const original = parsePageTestName(input.testName);
  const folder = `page-tests/${input.pageId}`;
  if (!original || !input.path.startsWith(`${folder}/upload-`)) throw new Error("That upload doesn't belong to this page.");
  const supabase = createServerClient();
  const assets = supabase.storage.from("assets");
  try {
    const [fixed, before] = await Promise.all([assets.download(input.path), assets.download(`${folder}/${input.testName}`)]);
    if (!fixed.data || !before.data) throw new Error("The upload didn't arrive. Please try again.");
    const sharp = (await import("sharp")).default;
    const picture = Buffer.from(await fixed.data.arrayBuffer());
    const size = await sharp(picture).metadata().catch(() => null);
    const tested = await sharp(Buffer.from(await before.data.arrayBuffer())).metadata();
    // The approved scene's shape is right even when the test came back in another one.
    const { data: page } = await supabase.from("story_pages").select("image_url").eq("id", input.pageId).single();
    const scene = page?.image_url ? (await assets.download(resolveStoragePath(page.image_url))).data : null;
    const wanted = scene ? await sharp(Buffer.from(await scene.arrayBuffer())).metadata() : tested;
    if (!size?.width || !size.height) throw new Error("That file isn't a picture. Use a JPG, PNG or WebP.");
    if (Math.abs(size.width / size.height - wanted.width! / wanted.height!) > 0.02) {
      throw new Error(`This picture is ${size.width} x ${size.height}. It needs the same shape as this page's scene (${wanted.width} x ${wanted.height}).`);
    }
    const webp = await sharp(picture).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
    const name = pageTestName(Date.now(), original.gender ?? input.gender, original.readyMade);
    const { error } = await assets.upload(`${folder}/${name}`, webp, { contentType: "image/webp", upsert: false });
    if (error) throw new Error(error.message);
    return name;
  } finally {
    await assets.remove([input.path]);
  }
}
