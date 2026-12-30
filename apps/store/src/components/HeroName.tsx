"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { FrontCoverOverlay, type FrontCoverOverlayProps } from "./FrontCoverOverlay";
import { personalizeText } from "@/lib/personalize";
import { track } from "@/lib/track";

type Gender = "boy" | "girl";
type HeroName = {
  /** What's in the box, exactly as typed. */
  typed: string;
  /** The typed name, tidied. Empty until there is one. */
  name: string;
  gender: Gender | null;
  /** True once any name typed earlier in this tab has been read back. */
  ready: boolean;
  setName: (name: string) => void;
  setGender: (gender: Gender) => void;
};

const Context = createContext<HeroName | null>(null);

// This tab only, and never in a URL or an analytics event: it's a child's name.
const KEY = "flippingsmiles_name";
const MAX_LENGTH = 24;

/** Keeps the child's name as a parent moves from the book page to the photo form. */
export function HeroNameProvider({ initialName = "", initialGender = null, children }: {
  initialName?: string;
  initialGender?: Gender | null;
  children: React.ReactNode;
}) {
  const [typed, setTyped] = useState(initialName);
  const [gender, setGenderState] = useState<Gender | null>(initialGender);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { name?: string; gender?: Gender } | null;
      if (saved?.name) {
        setTyped(saved.name);
        setGenderState(saved.gender ?? null);
      }
    } catch { /* storage is off: the name just isn't carried over */ }
    setReady(true);
  }, []);

  const value = useMemo<HeroName>(() => {
    const save = (name: string, nextGender: Gender | null) => {
      try { sessionStorage.setItem(KEY, JSON.stringify({ name, gender: nextGender })); } catch { /* as above */ }
    };
    return {
      typed,
      name: typed.trim().replace(/\s+/g, " "),
      gender,
      ready,
      setName: (next) => {
        // These characters have a meaning in story text ({{tokens}}, **bold**).
        const clean = next.replace(/[{}*_$<>]/g, "").slice(0, MAX_LENGTH);
        setTyped(clean);
        save(clean, gender);
      },
      setGender: (next) => { setGenderState(next); save(typed, next); },
    };
  }, [typed, gender, ready]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useHeroName(): HeroName {
  const value = useContext(Context);
  if (!value) throw new Error("useHeroName needs a HeroNameProvider");
  return value;
}

/** Book text with the typed name, or the sample child's until there is one. */
export function useHeroText(sampleName: string, sampleGender: Gender = "boy"): (template: string) => string {
  const { name, gender } = useHeroName();
  return (template) => personalizeText(template, name || sampleName, name ? gender ?? sampleGender : sampleGender);
}

export function HeroText({ template, sampleName }: { template: string; sampleName: string }) {
  return <>{useHeroText(sampleName)(template)}</>;
}

/** Cover title that follows the typed name. Takes the unfilled title and subtitle. */
export function HeroCoverOverlay({ sampleName, ...overlay }: FrontCoverOverlayProps & { sampleName: string }) {
  const fill = useHeroText(sampleName);
  return <FrontCoverOverlay {...overlay} title={fill(overlay.title)} subtitle={fill(overlay.subtitle)} />;
}

export function HeroNameBox({ storyId, placement, compact = false }: { storyId: string; placement: string; compact?: boolean }) {
  const { typed, name, gender, setName, setGender } = useHeroName();
  const reported = useRef(false);
  const id = `hero-name-${placement}`;

  function report() {
    if (!name || reported.current) return;
    reported.current = true;
    track("book_name_entered", { story_id: storyId, properties: { placement } }); // never the name itself
  }

  return (
    <div>
      <label htmlFor={id} className={compact ? "sr-only" : "mb-2 block font-display text-lg font-semibold text-ink"}>
        {compact ? "Child\u2019s first name" : "Whose story is it?"}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          value={typed}
          onChange={(e) => setName(e.target.value)}
          onBlur={report}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          placeholder={"Child\u2019s first name"}
          autoComplete="off"
          enterKeyHint="done"
          className="h-11 min-w-0 flex-1 rounded-xl border border-ink/25 bg-cream px-3.5 text-base text-ink placeholder:text-ink/50 focus:outline-none focus:ring-2 focus:ring-brand-400"
        />
        <div role="group" aria-label="Boy or girl, for he or she in the story"
          className={`flex h-11 shrink-0 overflow-hidden rounded-xl border ${name && !gender ? "border-brand-500 ring-2 ring-brand-400" : "border-ink/25"}`}>
          {(["girl", "boy"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={gender === option}
              onClick={() => setGender(option)}
              className={`px-3.5 text-sm font-semibold transition-colors ${gender === option ? "bg-brand-500 text-white" : "bg-cream text-ink/75 hover:text-ink"}`}
            >
              {option === "girl" ? "Girl" : "Boy"}
            </button>
          ))}
        </div>
      </div>
      {!compact && (
        <p aria-live="polite" className="mt-2 text-sm text-ink/70">
          {!name ? "Type a name and watch the book change."
            : !gender ? `Is ${name} a girl or a boy?`
            : `Look inside to read ${name}\u2019s story.`}
        </p>
      )}
    </div>
  );
}
