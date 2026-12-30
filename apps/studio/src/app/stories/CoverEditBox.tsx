"use client";

import { useEffect, useState } from "react";
import { editCover, finishCoverUpload, listCoverVersions, restoreCoverVersion, startCoverUpload, type CoverVersion } from "./book/coverEditActions";
import { PictureUploadButton } from "./PictureUploadButton";

interface Props {
  storyId: string;
  gender: "boy" | "girl";
  /** The cover this box works on; the version list reloads whenever it changes. */
  coverUrl: string;
  /** The other child's cover, to start this one from. */
  otherCoverUrl: string;
  /** This child's costume from the Details tab, if the book has one. */
  costume: string | null;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onCoverChange: (gender: "boy" | "girl", url: string) => void;
}

// Change part of the current cover, or go back to an earlier one. Follows the
// Boy / Girl switch above the preview.
export function CoverEditBox({ storyId, gender, coverUrl, otherCoverUrl, costume, disabled, onBusyChange, onCoverChange }: Props) {
  const other = gender === "girl" ? "boy" : "girl";
  const [changes, setChanges] = useState("");
  const [swap, setSwap] = useState("");
  const [showSwap, setShowSwap] = useState(false);
  const swapping = !!otherCoverUrl && (!coverUrl || showSwap);

  useEffect(() => {
    setShowSwap(false);
    setSwap(gender === "girl"
      ? `Replace the boy with a girl of the same age, in the same place, pose and size, with the same big happy smile. She has shoulder-length curly brown hair, brown eyes and the same skin tone as the boy. ${costume?.trim() ? `She wears: ${costume.trim()}` : "She wears the same clothes as the boy."}`
      : `Replace the girl with a boy of the same age, in the same place, pose and size, with the same big happy smile. He has short curly brown hair, brown eyes and the same skin tone as the girl. ${costume?.trim() ? `He wears: ${costume.trim()}` : "He wears the same clothes as the girl."}`);
  }, [gender, costume]);
  const [busy, setBusy] = useState<"edit" | "restore" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<CoverVersion[]>([]);

  useEffect(() => {
    let cancelled = false;
    setVersions([]);
    listCoverVersions(storyId, gender)
      .then((v) => { if (!cancelled) setVersions(v); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [storyId, gender, coverUrl]);

  async function run(kind: "edit" | "restore", action: () => Promise<string>) {
    setBusy(kind);
    onBusyChange(true);
    setError(null);
    try {
      onCoverChange(gender, await action());
      if (kind === "edit") { setChanges(""); setShowSwap(false); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      onBusyChange(false);
    }
  }

  const locked = disabled || busy !== null;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-gray-700">
        {swapping ? `Make the ${gender} cover from the ${other} cover` : `Edit this cover (${gender === "boy" ? "Boy" : "Girl"})`}
      </h3>
      {!swapping && <p className="text-xs text-gray-400">
        Say what to change. The AI starts from the cover shown above and is told to keep everything else. The cover you have now stays under Earlier covers.
      </p>}
      {swapping ? (
        <>
          <div className="flex items-start gap-3">
            <img src={otherCoverUrl} alt={`The ${other} cover this starts from`} className="w-32 shrink-0 rounded-lg border border-gray-200" />
            <p className="text-xs text-gray-500">
              The AI starts from this cover and is told to change only the child. The result is saved as the {gender} cover. The {other} cover isn&apos;t changed.
            </p>
          </div>
          <textarea
            value={swap}
            onChange={(e) => setSwap(e.target.value)}
            rows={6}
            aria-label={`Describe the ${gender}`}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-y"
          />
          <button
            type="button"
            onClick={() => run("edit", () => editCover(storyId, gender, swap, other))}
            disabled={locked || !swap.trim()}
            className="w-full text-sm bg-purple-100 hover:bg-purple-200 text-purple-700 font-semibold px-3 py-2 rounded-lg disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5"
          >
            {busy === "edit" && <span className="w-3 h-3 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />}
            {busy === "edit" ? "Making the cover…" : `Make the ${gender} cover (about $0.15)`}
          </button>
          {coverUrl && (
            <button type="button" onClick={() => setShowSwap(false)} disabled={locked} className="text-xs text-gray-500 hover:text-gray-700 underline">
              Back to editing the {gender} cover
            </button>
          )}
        </>
      ) : coverUrl ? (
        <>
          <textarea
            value={changes}
            onChange={(e) => setChanges(e.target.value)}
            rows={4}
            aria-label="What to change on this cover"
            placeholder="e.g. Remove the kite. Make the puppy a little bigger."
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-y"
          />
          <button
            type="button"
            onClick={() => run("edit", () => editCover(storyId, gender, changes))}
            disabled={locked || !changes.trim()}
            className="w-full text-sm bg-purple-100 hover:bg-purple-200 text-purple-700 font-semibold px-3 py-2 rounded-lg disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5"
          >
            {busy === "edit" && <span className="w-3 h-3 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />}
            {busy === "edit" ? "Editing…" : "✏️ Edit cover"}
          </button>
          {gender === "girl" && otherCoverUrl && (
            <button type="button" onClick={() => setShowSwap(true)} disabled={locked} className="text-xs text-gray-500 hover:text-gray-700 underline">
              Start again from the {other} cover
            </button>
          )}
        </>
      ) : (
        <p className="text-xs text-gray-500">There is no {gender} cover to edit yet. Generate one below.</p>
      )}
      <PictureUploadButton
        start={() => startCoverUpload(storyId)}
        finish={(path) => finishCoverUpload(storyId, gender, path)}
        label="⬆ Upload a cover"
        hint="One wide picture, back and front together, without the title. Best at 4800 x 2550."
        inputLabel="Cover picture to upload"
        disabled={locked}
        onBusyChange={onBusyChange}
        onUploaded={(url) => onCoverChange(gender, url)}
        onError={setError}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      {versions.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-500 mb-1.5">Earlier covers (click one to use it)</p>
          <div className="grid grid-cols-3 gap-2">
            {versions.map((v) => (
              <button
                key={v.path}
                type="button"
                onClick={() => run("restore", () => restoreCoverVersion(storyId, gender, v.path))}
                disabled={locked || v.current}
                title={new Date(v.createdAt).toLocaleString()}
                className={`rounded-lg overflow-hidden border-2 text-left ${v.current ? "border-purple-500" : "border-gray-200 hover:border-gray-400"} ${locked ? "opacity-60" : ""}`}
              >
                <img src={v.url} alt={`Cover from ${new Date(v.createdAt).toLocaleString()}`} loading="lazy" className="w-full block" />
                <span className="block px-1.5 py-0.5 text-[10px] text-gray-500 truncate">
                  {v.current ? "In use" : new Date(v.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
