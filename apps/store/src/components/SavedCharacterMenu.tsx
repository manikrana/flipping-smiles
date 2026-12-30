"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cartoonize } from "@/app/books/[slug]/actions";
import { PhotoCropModal } from "@/app/books/[slug]/PhotoCropModal";
import { useSavedCharacter } from "./SavedCharacterProvider";
import { saveCharacterInBrowser } from "@/lib/saveCharacterInBrowser";

type Draft = { characterId: string; cartoonUrl: string; selectionProof: string; revision: string };
type Panel = "summary" | "rename" | "photo" | "forget";

export function SavedCharacterMenu({ className }: { className?: string }) {
  const { hero, applySavedCharacter, refreshSavedCharacter } = useSavedCharacter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>("summary");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const entryPath = useRef(pathname);
  const openedRevision = useRef<string | null>(null);
  const visible = open && entryPath.current === pathname;

  useEffect(() => {
    if (entryPath.current !== pathname) {
      setOpen(false);
      setFile(null);
      setDraft(null);
    }
  }, [pathname]);

  function resetPanel(next: Panel = "summary") {
    setPanel(next);
    setError("");
    setNotice("");
    setName(hero?.heroName ?? "");
    setConsent(false);
    setFile(null);
    setDraft(null);
    openedRevision.current = hero?.revision ?? null;
  }

  useEffect(() => {
    if (!visible || file || busy) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [visible, file, busy]);

  async function preparePhoto(photo: File) {
    if (!hero || !consent || !openedRevision.current) return;
    const revision = openedRevision.current;
    setFile(null);
    setError("");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("photo", photo);
      form.set("hero_name", hero.heroName);
      form.set("gender", hero.gender);
      form.set("consent", "on");
      const result = await cartoonize(form);
      if ("error" in result) setError(result.error);
      else setDraft({ ...result, revision });
    } catch {
      setError("We couldn’t create the new character. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hero || !openedRevision.current || busy) return;
    const revision = openedRevision.current;
    let change: Parameters<typeof saveCharacterInBrowser>[0];
    if (panel === "rename") change = { action: "rename", revision, name };
    else if (panel === "forget") change = { action: "forget", revision };
    else if (panel === "photo" && draft) {
      change = {
        action: "replace", revision: draft.revision, proof: draft.selectionProof,
        characterId: draft.characterId, name: hero.heroName, gender: hero.gender, age: hero.age,
      };
    } else return;

    setBusy(true);
    setError("");
    try {
      const result = await saveCharacterInBrowser(change);
      if ("error" in result) {
        setError(result.error);
        refreshSavedCharacter();
        return;
      }
      applySavedCharacter(result.profile ? { ...result.profile, cartoonUrl: draft?.cartoonUrl ?? hero.cartoonUrl } : null);
      const message = panel === "forget" ? "Saved character removed." : "Saved character updated.";
      resetPanel();
      setNotice(message);
    } catch {
      setError("We couldn’t update the saved character. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className={className}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={visible}
        aria-controls="saved-character-panel"
        disabled={busy}
        className="whitespace-nowrap px-2 py-2 text-xs font-semibold text-ink sm:text-sm"
        onClick={() => { if (!visible) resetPanel(); entryPath.current = pathname; setOpen(!visible); }}
      >
        Saved character
      </button>
      {visible && (
        <section id="saved-character-panel" aria-label="Saved character" className="absolute right-0 top-full z-10 mt-3 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-ink/15 bg-cream p-4 text-sm text-ink shadow-card">
          {notice && <p role="status" className="mb-2">{notice}</p>}
          {error && <p role="alert" className="mb-2 rounded-lg bg-red-50 p-2 text-red-700">{error}</p>}
          {!hero && (
            <>
              <p className="mb-2">You can remember one character on this browser after creating it for a book.</p>
              <Link href="/books" className="font-semibold text-brand-600 underline" onClick={() => setOpen(false)}>Choose a book</Link>
            </>
          )}
          {hero && panel === "summary" && (
            <>
              <div className="mb-3 flex items-center gap-3">
                {hero.cartoonUrl && <img src={hero.cartoonUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />}
                <div><p className="font-semibold">{hero.heroName}</p><p className="text-xs text-ink/70">Remembered on this browser</p></div>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-2">
                <button type="button" className="underline" onClick={() => resetPanel("rename")}>Edit name</button>
                <button type="button" className="underline" onClick={() => resetPanel("photo")}>Replace photo</button>
                <button type="button" className="underline" onClick={() => resetPanel("forget")}>Forget character</button>
              </div>
            </>
          )}
          {hero && panel !== "summary" && (
            <form onSubmit={save} className="space-y-3">
              {panel === "rename" && (
                <label className="block">Child’s first name
                  <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={24} autoComplete="off"
                    className="mt-1 block w-full rounded-lg border border-ink/20 bg-cream p-2" />
                </label>
              )}
              {panel === "forget" && <p>Forget this character on this browser? Books you already personalized will still use their original character.</p>}
              {panel === "photo" && !draft && (
                <>
                  <p>Your saved character stays in place until you confirm the new illustration.</p>
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
                    <span>I have permission from the child’s parent or guardian to use this photo and consent to AI processing. <Link href="/privacy" target="_blank" className="underline">Privacy policy</Link></span>
                  </label>
                  <label className="block">New photo
                    <input type="file" accept="image/*" disabled={!consent || busy} className="mt-1 block w-full text-xs"
                      onChange={(event) => {
                        const candidate = event.target.files?.[0];
                        event.target.value = "";
                        if (!candidate) return;
                        if (!candidate.type.startsWith("image/") || candidate.size > 10 * 1024 * 1024) {
                          setError("Choose an image under 10 MB.");
                          return;
                        }
                        setError("");
                        setFile(candidate);
                      }}
                    />
                  </label>
                  {busy && <p role="status">Creating the new character…</p>}
                </>
              )}
              {panel === "photo" && draft && (
                <>
                  <p>Use this new illustration for future books?</p>
                  <img src={draft.cartoonUrl} alt="New character illustration" className="mx-auto max-h-40 rounded-xl object-contain" />
                </>
              )}
              <div className="flex flex-wrap gap-3">
                {(panel !== "photo" || draft) && (
                  <button type="submit" disabled={busy} className="rounded-lg border border-ink/20 px-3 py-2 font-semibold">
                    {panel === "rename" ? "Save name" : panel === "forget" ? "Forget on this browser" : "Confirm replacement"}
                  </button>
                )}
                <button type="button" disabled={busy} className="px-2 py-2 underline" onClick={() => resetPanel()}>Cancel</button>
              </div>
            </form>
          )}
        </section>
      )}
      {visible && file && createPortal(
        <PhotoCropModal file={file} onConfirm={preparePhoto} onCancel={() => setFile(null)} />,
        document.body,
      )}
    </div>
  );
}
