"use client";

import { useEffect, useState } from "react";
import { getPageSample, removePageSample, showTestOnBookPage, type PageTest } from "./page_test/actions";

interface Props {
  storyId: string;
  pageId: string;
  tests: PageTest[];
  /** Used for tests made before the version was saved with the picture. */
  fallbackGender: "boy" | "girl";
}

/** Chooses which avatar test shoppers see for this page on the Store's book page. */
export function PageSamplePicker({ storyId, pageId, tests, fallbackGender }: Props) {
  const [shown, setShown] = useState<string | null>(null);
  const [picked, setPicked] = useState<PageTest | null>(null);
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setShown(null);
    setPicked(null);
    getPageSample(storyId, pageId).then((url) => { if (!cancelled) setShown(url); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [storyId, pageId]);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      setShown(await action());
      setPicked(null);
      setPermission(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!shown && !tests.length && !error) return null;
  const needsPermission = !!picked && !picked.readyMade;

  return (
    <div className="border-t border-gray-100 pt-4 space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-gray-700">Sample on the book page</h4>
        <p className="text-xs text-gray-500 mt-0.5">
          Shoppers see up to 4 sample pages before they add a photo. Choose pages that aren&apos;t in the free preview, and don&apos;t give away the ending.
        </p>
      </div>

      {shown && (
        <div className="flex items-center gap-3">
          <img src={shown} alt="This page's sample in the store" className="h-16 rounded-md border border-gray-200" />
          <span className="text-xs text-green-700">✓ Showing in the store</span>
          <button type="button" disabled={busy} onClick={() => run(async () => { await removePageSample(storyId, pageId); return null; })}
            className="text-xs text-red-600 hover:underline disabled:opacity-50">Remove</button>
        </div>
      )}

      {tests.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tests.map((test) => (
            <button key={test.name} type="button" aria-pressed={picked?.name === test.name}
              aria-label={`Pick test from ${new Date(test.createdAt).toLocaleString()}`}
              onClick={() => { setPicked(test); setPermission(false); }}
              className={`rounded-md border-2 ${picked?.name === test.name ? "border-brand-500" : "border-gray-200 hover:border-gray-400"}`}>
              <img src={test.url} alt="" className="h-14 rounded" />
            </button>
          ))}
        </div>
      )}

      {needsPermission && (
        <label className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} className="mt-0.5" />
          This may be a real child&apos;s avatar. I have their parent&apos;s permission to show it on the website.
        </label>
      )}

      {picked && (
        <button type="button" disabled={busy || (needsPermission && !permission)}
          onClick={() => run(() => showTestOnBookPage({ storyId, pageId, testName: picked.name, gender: fallbackGender, hasPermission: permission }))}
          className="text-sm font-semibold px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50">
          {busy ? "Saving…" : `Show on book page (${picked.gender ?? fallbackGender} version)`}
        </button>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
