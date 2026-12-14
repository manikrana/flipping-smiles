"use client";

import { useActionState, useState } from "react";
import { selectOrderPageAttempt } from "./actions";

export function SelectAttempt({ orderId, attemptId, fullResolution }: {
  orderId: string;
  attemptId: string;
  fullResolution: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [result, submit, pending] = useActionState<{ error?: string; ok?: boolean }, FormData>(
    (_previous, form) => selectOrderPageAttempt(orderId, attemptId, form),
    {},
  );

  if (result.ok) return <p role="status" className="text-sm text-green-800">Attempt selected. Export a new PDF from the order when it’s ready.</p>;
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)}
      className="rounded border border-gray-300 px-3 py-1.5 text-sm font-semibold">
      Use this attempt
    </button>;
  }

  return (
    <form action={submit} className="space-y-2 rounded-lg border border-gray-200 p-3 text-sm">
      <label className="flex items-start gap-2">
        <input name="approve" type="checkbox" required className="mt-1" />
        <span>I reviewed the artwork and approve it for this page. This replaces the current scene and clears any existing PDF.</span>
      </label>
      {!fullResolution && (
        <label className="flex items-start gap-2 text-amber-900">
          <input name="allowArchive" type="checkbox" required className="mt-1" />
          <span>Use the archived preview. It is at most 1,300 pixels wide and may print softer.</span>
        </label>
      )}
      {result.error && <p role="alert" className="text-red-700">{result.error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded bg-gray-900 px-3 py-1.5 font-semibold text-white disabled:opacity-40">
          {pending ? "Selecting…" : "Approve and use attempt"}
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded border px-3 py-1.5">Cancel</button>
      </div>
    </form>
  );
}
