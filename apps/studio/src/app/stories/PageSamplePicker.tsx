"use client";

import { useEffect, useState } from "react";
import { MAX_BOOK_SAMPLES } from "@kitabee/core";
import { PictureUploadButton } from "./PictureUploadButton";
import { finishFixedTestUpload, saveTestAsSample, startFixedTestUpload, type PageSample, type PageTest } from "./page_test/actions";

interface Props {
  storyId: string;
  pageId: string;
  tests: PageTest[];
  /** Used for tests made before the version was saved with the picture. */
  fallbackGender: "boy" | "girl";
  sample: PageSample | null;
  /** Reloads `tests` after a fixed version is uploaded. */
  onTestsChanged: () => Promise<void>;
  onSample: (sample: PageSample) => void;
}

/** The finished picture shoppers see for a page marked "Sample". */
export function PageSamplePicker({ storyId, pageId, tests, fallbackGender, sample, onTestsChanged, onSample }: Props) {
  const [picked, setPicked] = useState<PageTest | null>(null);
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setPicked(null); setError(null); }, [pageId]);

  async function save(test: PageTest) {
    setBusy(true);
    setError(null);
    try {
      onSample(await saveTestAsSample({ storyId, pageId, testName: test.name, gender: fallbackGender, hasPermission: permission }));
      setPicked(null);
      setPermission(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const hasPicture = !!(sample?.pictures.boy || sample?.pictures.girl);
  const hasBoth = !!(sample?.pictures.boy && sample?.pictures.girl);
  if (!sample || (!sample.marked && !hasPicture && !tests.length)) return null;
  const needsPermission = !!picked && !picked.readyMade;
  const status = !sample.marked ? "Not a sample page. Press \"Sample\" above to mark it."
    : !hasPicture ? "Marked, but shoppers won't see it until you choose a picture below."
    : hasBoth ? "✓ Showing on the book page, with a boy and a girl version."
    : `Showing on the book page. Add a ${sample.pictures.boy ? "girl" : "boy"} version so it matches either child. The store switches once every sample page and the girl cover are ready.`;

  return (
    <div className="border-t border-gray-100 pt-4 space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-gray-700">Sample picture</h4>
        <p className={`text-xs mt-0.5 ${sample.marked ? (hasBoth ? "text-green-700" : "text-amber-700") : "text-gray-500"}`}>{status}</p>
        {sample.markedCount > MAX_BOOK_SAMPLES && (
          <p className="text-xs text-amber-700 mt-0.5">
            {sample.markedCount} pages are marked. The store shows the first {MAX_BOOK_SAMPLES} that have a picture.
          </p>
        )}
      </div>

      {hasPicture && (
        <div className="flex flex-wrap gap-3">
          {(["boy", "girl"] as const).map((version) => (
            <figure key={version}>
              {sample.pictures[version]
                ? <img src={sample.pictures[version]} alt={`This page's ${version} sample`} className={`h-20 rounded-md border border-gray-200 ${sample.marked ? "" : "opacity-50"}`} />
                : <div className="flex h-20 w-40 items-center justify-center rounded-md border border-dashed border-gray-300 text-xs text-gray-500">None yet</div>}
              <figcaption className="mt-1 text-xs text-gray-500">{version === "boy" ? "Boy" : "Girl"}</figcaption>
            </figure>
          ))}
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
          onClick={() => save(picked)}
          className="text-sm font-semibold px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50">
          {busy ? "Saving…" : `Use as ${picked.gender ?? fallbackGender} sample picture`}
        </button>
      )}
      {picked && (
        <PictureUploadButton
          start={() => startFixedTestUpload(pageId)}
          finish={(path) => finishFixedTestUpload({ pageId, testName: picked.name, gender: fallbackGender, path })}
          label="⬆ Upload a fixed version"
          hint="Touched this picture up yourself? Upload it here, then pick it above."
          inputLabel="Fixed sample picture to upload"
          disabled={busy}
          onBusyChange={setBusy}
          onUploaded={() => { setPicked(null); void onTestsChanged(); }}
          onError={setError}
        />
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
