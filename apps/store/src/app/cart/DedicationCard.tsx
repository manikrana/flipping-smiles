"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DEDICATION_MAX_CHARS, DEDICATION_PRICE_CENTS, checkDedication } from "@kitabee/core";
import { DedicationCloseUp, DedicationSpread } from "@/components/DedicationSpread";
import { formatUsd } from "@/lib/cartPricing";
import { track } from "@/lib/track";
import { saveDedication } from "./actions";

export type CartDedication = {
  /** The parent's own words, already in the cart. */
  saved: string | null;
  /** What the book prints when they don't write one. */
  usual: string;
};

const PRICE = formatUsd(DEDICATION_PRICE_CENTS);
const starters = (name: string) => [
  { label: "Birthday", text: `Happy birthday, ${name}!\nDream big, today and always.\nLove, Mom and Dad` },
  { label: "From grandparents", text: `To our ${name},\nwhatever you do, we'll be cheering for you.\nLove, Grandma and Grandpa` },
  { label: "Just because", text: `For ${name},\njust because we love you.` },
];

export function DedicationCard({ orderId, heroName, title, fontFamily, dedication, disabled, onUnsaved }: {
  orderId: string; heroName: string; title: string; fontFamily: string; dedication: CartDedication;
  disabled: boolean;
  /** Tells checkout there are words here that aren't in the cart yet. */
  onUnsaved: (orderId: string, unsaved: boolean) => void;
}) {
  const router = useRouter();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const fullSize = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(dedication.saved ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const typed = editing ? draft : dedication.saved ?? "";
  const unsaved = editing && draft.trim() !== "" && draft.trim() !== (dedication.saved ?? "");
  useEffect(() => { onUnsaved(orderId, unsaved); }, [onUnsaved, orderId, unsaved]);
  useEffect(() => () => onUnsaved(orderId, false), [onUnsaved, orderId]);

  function change(text: string) {
    setDraft(text);
    // Say straight away what can't be printed; an empty box isn't a mistake yet.
    setError(text.trim() ? checkDedication(text).error : null);
  }

  function save(text: string | null) {
    if (text !== null) {
      const { error: problem } = checkDedication(text);
      if (problem) { setError(problem); field.current?.focus(); return; }
    }
    startSaving(async () => {
      try {
        const result = await saveDedication(orderId, text);
        if (result.error !== null) { setError(result.error); return; }
        track(text === null ? "dedication_removed" : "dedication_added", { order_id: orderId }); // never the words
        setDraft(result.text ?? "");
        setError(null);
        setEditing(false);
        router.refresh();
      } catch {
        setError("We couldn't save your dedication. Please try again.");
      }
    });
  }

  function start() {
    setDraft(dedication.saved ?? "");
    setError(null);
    setEditing(true);
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  }

  const busy = disabled || saving;
  const pages = { text: typed.trim() ? typed : dedication.usual, fontFamily, outlined: !typed.trim() };
  return (
    <section aria-labelledby={`${id}-title`} className="glass glass-still rounded-3xl p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${id}-title`} className="font-semibold text-ink">
          {dedication.saved ? `Your dedication to ${heroName}` : `Add your own words for ${heroName}`}
        </h2>
        <span className="shrink-0 text-sm text-ink/70">{dedication.saved ? `${PRICE} ✓` : `${PRICE}, optional`}</span>
      </div>

      <div>
        {editing ? <DedicationCloseUp {...pages} /> : <DedicationSpread {...pages} title={title} />}
        <button type="button" onClick={() => fullSize.current?.showModal()} className="mt-2 py-1 text-sm text-ink/70 underline">
          {editing ? "See both pages" : "See it larger"}
        </button>
      </div>
      <dialog ref={fullSize} aria-label={`The first pages of ${heroName}'s book`}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-auto w-[min(94vw,1200px,170vh)] max-w-none bg-transparent p-0 backdrop:bg-black/80">
        <DedicationSpread {...pages} title={title} stacked />
        <form method="dialog" className="py-4 text-center">
          <button className="rounded-xl bg-brand-500 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">Close</button>
        </form>
      </dialog>

      {editing ? (
        <div>
          <div className="mb-1.5 flex justify-between gap-3 text-sm">
            <label htmlFor={`${id}-text`} className="font-semibold text-ink">Your dedication</label>
            <span className="text-ink/70">{draft.length} of {DEDICATION_MAX_CHARS}</span>
          </div>
          <textarea id={`${id}-text`} ref={field} rows={4} maxLength={DEDICATION_MAX_CHARS} value={draft} disabled={busy}
            onChange={(event) => change(event.target.value)}
            aria-invalid={!!error} aria-describedby={`${id}-error ${id}-note`}
            placeholder={`For ${heroName}, with all our love`}
            className="w-full rounded-xl border border-ink/10 bg-white/70 px-4 py-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder:text-ink/40" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink/70">Need a start?</span>
            {starters(heroName).map((starter) => (
              <button key={starter.label} type="button" disabled={busy} onClick={() => change(starter.text)}
                className="rounded-full border border-ink/20 px-3 py-1.5 text-xs font-medium text-ink hover:border-brand-500 disabled:opacity-40">
                {starter.label}
              </button>
            ))}
          </div>
          <p id={`${id}-error`} role="alert" className={error ? "mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" : ""}>{error}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" disabled={busy} onClick={() => save(draft)}
              className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-40">
              {saving ? "Saving…" : dedication.saved ? "Save changes" : `Add to my book · ${PRICE}`}
            </button>
            <button type="button" disabled={busy} onClick={() => { setEditing(false); setError(null); }} className="py-2 text-sm text-ink/70 underline">Cancel</button>
          </div>
          <p id={`${id}-note`} className="mt-3 text-xs text-ink/70">We&apos;ll print this exactly as you typed it, so give it one last read.</p>
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" disabled={busy} onClick={start}
              className="rounded-xl border-2 border-brand-500 px-5 py-2.5 text-sm font-semibold text-ink hover:bg-brand-500/15 disabled:opacity-40">
              {dedication.saved ? "Edit" : "Write my own"}
            </button>
            {dedication.saved
              ? <button type="button" disabled={busy} onClick={() => save(null)} className="py-2 text-sm text-ink/70 underline">{saving ? "Removing…" : "Remove"}</button>
              : <span className="text-xs text-ink/70">{dedication.usual ? "Or keep the one above. It's included." : "This page stays blank otherwise."}</span>}
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>
      )}
    </section>
  );
}
