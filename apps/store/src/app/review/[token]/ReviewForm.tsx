"use client";

import { useState } from "react";
import { REVIEW_PHOTO_LIMIT, REVIEW_PHOTO_MAX_BYTES, REVIEW_VIDEO_MAX_BYTES } from "@kitabee/core";
import { stopReviewRequests, submitBookReview } from "./actions";

const field = "mt-1 block w-full rounded-xl border border-ink/20 bg-cream px-3 py-2 text-ink";
const action = "rounded-xl bg-brand-500 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-50";

export function ReviewForm({ token, bookId }: { token: string; bookId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  if (submitted) return <p role="status">Thank you. We received your review.</p>;
  return (
    <form className="space-y-4" onSubmit={async (event) => {
      event.preventDefault();
      setError("");
      const form = new FormData(event.currentTarget);
      const photos = form.getAll("photos").filter((value): value is File => value instanceof File && value.size > 0);
      const video = form.get("video");
      if (photos.length > REVIEW_PHOTO_LIMIT || photos.some((file) => file.size > REVIEW_PHOTO_MAX_BYTES)) {
        setError("Choose up to two photos, each 2 MB or smaller.");
        return;
      }
      if (video instanceof File && video.size > REVIEW_VIDEO_MAX_BYTES) {
        setError("Choose a video 5 MB or smaller.");
        return;
      }
      setBusy(true);
      try {
        const result = await submitBookReview(token, bookId, form);
        if (result.error) setError(result.error);
        else setSubmitted(true);
      } catch {
        setError("We couldn’t submit your review. Please try again.");
      } finally {
        setBusy(false);
      }
    }}>
      <fieldset disabled={busy} className="space-y-4">
        <legend className="sr-only">Your review</legend>
        <label className="block">Rating
          <select name="rating" required defaultValue="" className={field}>
            <option value="" disabled>Choose a rating</option>
            {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} out of 5</option>)}
          </select>
        </label>
        <label className="block">Display name
          <input name="display_name" required maxLength={40} placeholder="First name or initials" className={field} />
        </label>
        <label className="block">What stood out when you opened the book?
          <textarea name="body" required maxLength={1500} rows={4} className={field} />
        </label>
        <p className="text-sm text-ink/75">Keep children’s names, faces, voices and addresses out of your review and media.</p>
        <label className="block">Book photos (optional, up to two at 2 MB each)
          <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" className={field} />
        </label>
        <label className="block">Short book video (optional, MP4 up to 5 MB)
          <input type="file" name="video" accept="video/mp4" className={field} />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="publish_consent" required className="mt-1" />
          <span>I’m 18 or older and give Flipping Smiles permission to show this written review and display name on its website.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="media_consent" className="mt-1" />
          <span>If I attach media, I confirm I can share it and give Flipping Smiles permission to show it on its website.</span>
        </label>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={action}>{busy ? "Submitting…" : "Submit review"}</button>
    </form>
  );
}

export function ReviewPreferences({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  if (done) return <p role="status">Future review requests are turned off. You’ll still receive updates about your orders.</p>;
  return (
    <div className="space-y-3">
      <p>Turn off future review invitations. Order updates will still arrive.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} className={action} onClick={async () => {
        setBusy(true);
        setError("");
        try {
          const result = await stopReviewRequests(token);
          if (result.error) setError(result.error);
          else setDone(true);
        } catch {
          setError("We couldn’t save your preference. Please try again.");
        } finally {
          setBusy(false);
        }
      }}>{busy ? "Saving…" : "Stop review requests"}</button>
    </div>
  );
}
