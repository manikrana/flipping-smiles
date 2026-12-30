"use client";

import { useEffect, useState } from "react";
import { drawsSmallChild, extraAgeBandsFor, mainPictureAges } from "@kitabee/core";
import { AGE_BANDS } from "./ageBandLabels";
import { testPageWithAvatar, type PageTestResult } from "../orders/generate/actions";
import { PageSamplePicker } from "./PageSamplePicker";
import { listPageTests, listTestAvatars, type PageSample, type PageTest, type TestAvatar } from "./page_test/actions";
import { createCoverKid } from "./page_test/coverKidActions";
import type { StoryRow } from "@/lib/supabase/types";

type Band = (typeof AGE_BANDS)[number];

interface Props {
  pageId: string;
  story: StoryRow;
  sceneReady: boolean;
  ageVariants: Record<Band, string | null>;
  /** Saves any outfit still being typed. False means it failed, so don't test. */
  beforeTest: () => Promise<boolean>;
  onOpen: (url: string) => void;
  sample: PageSample | null;
  onSample: (sample: PageSample) => void;
}

/** Fills the page's white figure with an avatar that already exists. */
export function PageAvatarTest({ pageId, story, sceneReady, ageVariants, beforeTest, onOpen, sample, onSample }: Props) {
  const [source, setSource] = useState<"cover" | "default" | "orders">("cover");
  const [storeQuality, setStoreQuality] = useState(false);
  const [makingKid, setMakingKid] = useState(false);
  const [kidVersion, setKidVersion] = useState(0);
  const [avatars, setAvatars] = useState<TestAvatar[] | null>(null);
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [gender, setGender] = useState<"boy" | "girl">("boy");
  const [band, setBand] = useState<Band>((story.age_max ?? 8) <= 5 && !drawsSmallChild(story) ? "1-4" : "5-8");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PageTestResult | null>(null);
  const [past, setPast] = useState<PageTest[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setAvatars(null);
    setAvatarId(null);
    listTestAvatars(source, story.id)
      .then((list) => {
        if (cancelled) return;
        setAvatars(list);
        if (source !== "cover" || !list.length) return;
        setAvatarId(list[0].id);
        if (list[0].gender) setGender(list[0].gender);
      })
      .catch((e) => { if (!cancelled) { setAvatars([]); setError(e instanceof Error ? e.message : String(e)); } });
    return () => { cancelled = true; };
  }, [source, story.id, kidVersion]);

  useEffect(() => {
    let cancelled = false;
    listPageTests(pageId).then((list) => { if (!cancelled) setPast(list); }).catch(() => {});
    return () => { cancelled = true; };
  }, [pageId]);

  const avatar = avatars?.find((a) => a.id === avatarId) ?? null;
  // The 5-8 figure is the page's own scene, so it always exists.
  const bandMissing = band !== "5-8" && !ageVariants[band];

  async function run() {
    if (!avatar) return;
    setRunning(true);
    setError(null);
    try {
      if (!(await beforeTest())) return;
      const next = await testPageWithAvatar({ pageId, characterId: avatar.id, gender, ageBand: band, storeQuality });
      setResult(next);
      setPast(await listPageTests(pageId).catch(() => past));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  async function makeCoverKid() {
    setMakingKid(true);
    setError(null);
    try {
      await createCoverKid(story.id, gender);
      setKidVersion((version) => version + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMakingKid(false);
    }
  }

  const pill = (on: boolean) => `text-xs px-2.5 py-1 rounded-md border transition-colors ${
    on ? "border-brand-400 bg-brand-50 text-brand-700" : "border-gray-200 text-gray-500 hover:border-gray-300"}`;

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 space-y-4" aria-labelledby="avatar-test-title">
      <div>
        <h3 id="avatar-test-title" className="text-sm font-semibold text-gray-700">Test with an avatar</h3>
        <p className="text-xs text-gray-400 mt-0.5">
          See this page with a finished avatar in its outfit. No photo or order needed, and the approved scene isn't changed.
        </p>
      </div>

      <div>
        <div className="flex gap-1.5 mb-2">
          <button type="button" className={pill(source === "cover")} aria-pressed={source === "cover"} onClick={() => setSource("cover")}>Cover kid</button>
          <button type="button" className={pill(source === "default")} aria-pressed={source === "default"} onClick={() => setSource("default")}>Ready-made</button>
          <button type="button" className={pill(source === "orders")} aria-pressed={source === "orders"} onClick={() => setSource("orders")}>From orders</button>
        </div>
        {avatars === null ? (
          <p className="text-xs text-gray-400">Loading avatars…</p>
        ) : avatars.length === 0 ? (
          <p className="text-xs text-gray-400">
            {source === "cover" ? "No avatar of the child on this cover yet. Make one so your sample pages show the same kid." : "No finished avatars here yet."}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {avatars.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={a.id === avatarId}
                aria-label={`Use ${a.label}`}
                title={a.label}
                onClick={() => { setAvatarId(a.id); if (a.gender) setGender(a.gender); }}
                className={`w-14 rounded-lg overflow-hidden border-2 transition-colors ${a.id === avatarId ? "border-brand-500 ring-2 ring-brand-200" : "border-gray-200 hover:border-gray-400"}`}
              >
                <img src={a.imageUrl} alt="" className="w-full aspect-square object-cover" />
                <span className="block truncate text-[10px] text-gray-500 px-1 py-0.5">{a.label}</span>
              </button>
            ))}
          </div>
        )}
        {source === "cover" && avatars !== null && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={makeCoverKid} disabled={makingKid || running}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-brand-400 text-brand-700 hover:bg-brand-50 disabled:opacity-50">
              {makingKid ? "Making the avatar…" : avatars.length ? `Make another from the ${gender} cover` : `Make avatar from the ${gender} cover`}
            </button>
            <span className="text-xs text-gray-400">{makingKid ? "This takes a minute or two." : "Usually about $0.30. Once for the boy, once for the girl."}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400">Version:</span>
          {(["boy", "girl"] as const).map((g) => (
            <button key={g} type="button" className={pill(gender === g)} aria-pressed={gender === g} onClick={() => setGender(g)}>{g === "boy" ? "Boy" : "Girl"}</button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400">Age:</span>
          {AGE_BANDS.filter((b) => b === "5-8" || extraAgeBandsFor(story).includes(b)).map((b) => (
            <button key={b} type="button" className={pill(band === b)} aria-pressed={band === b} onClick={() => setBand(b)}>{b === "5-8" ? mainPictureAges(story) : b}</button>
          ))}
        </div>
      </div>
      {bandMissing && sceneReady && (
        <p className="text-xs text-amber-700">This page has no {band} version yet, so the test will use the 5-8 one. The button beside &quot;Age bands&quot; above makes it.</p>
      )}

      <label className="flex items-center gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={storeQuality} onChange={(e) => setStoreQuality(e.target.checked)} />
        Sharp version for the store (4K). Use this for sample pages.
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={running || !avatar || !sceneReady}
          className="text-sm font-semibold px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50 disabled:hover:bg-brand-500 transition-colors"
        >
          {running ? "Testing…" : "Test this page"}
        </button>
        <span className="text-xs text-gray-400">
          {running ? "This takes about a minute."
            : !sceneReady ? "Generate the scene first."
            : !avatar ? "Pick an avatar to start."
            : `One image, about $${storeQuality ? "0.15" : "0.07"}. The first test of a book costume adds about $0.09.`}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {/503|high demand|fetch failed|overloaded/i.test(error) ? "Gemini is busy right now. Try again in a moment." : error}
        </p>
      )}

      {result && (
        <div className="space-y-2" aria-live="polite">
          <button type="button" onClick={() => onOpen(result.url)} className="block w-full" aria-label="Open the test picture">
            <img src={result.url} alt="This page with the chosen avatar" className="w-full rounded-lg border border-gray-200" />
          </button>
          <p className="text-xs text-gray-500">
            <span className="font-medium">
              {result.outfitSource === "page" ? "Outfit from this page: " : result.outfitSource === "book" ? "Book costume: " : "No outfit set: "}
            </span>
            {result.outfit ?? "chosen to suit the scene, so it can differ each time."}
          </p>
          {result.shapeIssue && <p className="text-xs text-amber-700">⚠ Shape: {result.shapeIssue} Don&apos;t use this one as a sample.</p>}
          {([["Outfit", result.outfitCheck], ["Likeness", result.likenessCheck]] as const).map(([name, check]) => check && (
            <p key={name} className={`text-xs ${check.passed ? "text-green-700" : "text-amber-700"}`}>
              {check.passed ? "✓" : "⚠"} {name}: {check.reason}
            </p>
          ))}
        </div>
      )}

      {past.length > (result ? 1 : 0) && (
        <div>
          <p className="text-xs text-gray-400 mb-1.5">Recent tests</p>
          <div className="flex flex-wrap gap-2">
            {past.map((t) => (
              <button key={t.url} type="button" onClick={() => onOpen(t.url)} title={new Date(t.createdAt).toLocaleString()} aria-label={`Open test from ${new Date(t.createdAt).toLocaleString()}`}>
                <img src={t.url} alt="" className="h-14 rounded-md border border-gray-200 hover:border-gray-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      <PageSamplePicker storyId={story.id} pageId={pageId} tests={past} fallbackGender={gender} sample={sample} onSample={onSample}
        onTestsChanged={async () => setPast(await listPageTests(pageId))} />
    </section>
  );
}
