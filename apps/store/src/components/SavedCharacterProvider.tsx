"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clearMatchingHeroDraft } from "./HeroName";
import type { SavedHero } from "@/lib/savedHero";

type CharacterContext = {
  hero: SavedHero | null;
  applySavedCharacter: (next: SavedHero | null) => void;
  refreshSavedCharacter: () => void;
};

const Context = createContext<CharacterContext | null>(null);
const CHANNEL = "flippingsmiles-saved-character-updates";

export function SavedCharacterProvider({ initial, children }: { initial: SavedHero | null; children: React.ReactNode }) {
  const router = useRouter();
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [local, setLocal] = useState<{ hero: SavedHero | null } | null>(null);
  const hero = local ? local.hero : initial;

  useEffect(() => {
    if (local && (local.hero?.revision ?? null) === (initial?.revision ?? null)) setLocal(null);
  }, [local, initial?.revision]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      if (event.data === "forget" && hero) clearMatchingHeroDraft(hero.heroName);
      setLocal(null);
      router.refresh();
    };
    return () => { channel.close(); channelRef.current = null; };
  }, [hero, router]);

  function applySavedCharacter(next: SavedHero | null) {
    setLocal({ hero: next });
    if (!next && hero) clearMatchingHeroDraft(hero.heroName);
    channelRef.current?.postMessage(next ? "change" : "forget");
  }

  function refreshSavedCharacter() {
    setLocal(null);
    router.refresh();
  }

  return <Context.Provider value={{ hero, applySavedCharacter, refreshSavedCharacter }}>{children}</Context.Provider>;
}

export function useSavedCharacter() {
  const context = useContext(Context);
  if (!context) throw new Error("Saved character controls require the Store layout.");
  return context;
}
