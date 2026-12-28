"use client";

import { useRef, useState } from "react";
import { finishCoverUpload, startCoverUpload, type CoverTarget } from "./book/coverEditActions";

interface Props {
  storyId: string;
  target: CoverTarget;
  label: string;
  hint: string;
  inputLabel: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onUploaded: (url: string) => void;
  onError: (message: string | null) => void;
}

// Saves a finished wide cover picture. The file goes straight to storage, then
// the server checks its shape and turns it into the print-size cover.
export function CoverUploadButton({ storyId, target, label, hint, inputLabel, disabled, onBusyChange, onUploaded, onError }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    onBusyChange(true);
    onError(null);
    try {
      const { path, uploadUrl } = await startCoverUpload(storyId);
      const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      if (!res.ok) throw new Error("The upload didn't go through. Please try again.");
      onUploaded(await finishCoverUpload(storyId, target, path));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label={inputLabel}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={disabled || busy}
        className="w-full text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold px-3 py-2 rounded-lg disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5"
      >
        {busy && <span className="w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />}
        {busy ? "Uploading…" : label}
      </button>
      <p className="text-xs text-gray-400 mt-1">{hint}</p>
    </div>
  );
}
