"use client";

import { useEffect, useRef, useState } from "react";
import { editCover, finishCoverUpload, listCoverVersions, restoreCoverVersion, startCoverUpload, type CoverVersion } from "./book/coverEditActions";

interface Props {
  storyId: string;
  gender: "boy" | "girl";
  /** The cover this box works on; the version list reloads whenever it changes. */
  coverUrl: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onCoverChange: (gender: "boy" | "girl", url: string) => void;
}

// Change part of the current cover, or go back to an earlier one. Follows the
// Boy / Girl switch above the preview.
export function CoverEditBox({ storyId, gender, coverUrl, disabled, onBusyChange, onCoverChange }: Props) {
  const [changes, setChanges] = useState("");
  const [busy, setBusy] = useState<"edit" | "restore" | "upload" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [versions, setVersions] = useState<CoverVersion[]>([]);

  useEffect(() => {
    let cancelled = false;
    setVersions([]);
    listCoverVersions(storyId, gender)
      .then((v) => { if (!cancelled) setVersions(v); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [storyId, gender, coverUrl]);

  async function run(kind: "edit" | "restore" | "upload", action: () => Promise<string>) {
    setBusy(kind);
    onBusyChange(true);
    setError(null);
    try {
      onCoverChange(gender, await action());
      if (kind === "edit") setChanges("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      onBusyChange(false);
    }
  }

  async function upload(file: File) {
    const { path, uploadUrl } = await startCoverUpload(storyId);
    const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
    if (!res.ok) throw new Error("The upload didn't go through. Please try again.");
    return finishCoverUpload(storyId, gender, path);
  }

  const locked = disabled || busy !== null;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-gray-700">Edit this cover ({gender === "boy" ? "Boy" : "Girl"})</h3>
      <p className="text-xs text-gray-400">
        Say what to change. The AI starts from the cover shown above and is told to keep everything else. The cover you have now stays under Earlier covers.
      </p>
      {coverUrl ? (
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
        </>
      ) : (
        <p className="text-xs text-gray-500">There is no {gender} cover to edit yet. Generate one below.</p>
      )}
      <div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Cover picture to upload"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) run("upload", () => upload(file));
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={locked}
          className="w-full text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold px-3 py-2 rounded-lg disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5"
        >
          {busy === "upload" && <span className="w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />}
          {busy === "upload" ? "Uploading…" : "⬆ Upload a cover"}
        </button>
        <p className="text-xs text-gray-400 mt-1">One wide picture, back and front together, without the title. Best at 4800 x 2550.</p>
      </div>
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
