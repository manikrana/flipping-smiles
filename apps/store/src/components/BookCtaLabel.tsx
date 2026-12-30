"use client";

import { useHeroName } from "./HeroName";
import { bookCta } from "@/lib/bookCta";

export function BookCtaLabel() {
  return <>{bookCta(useHeroName().name)}</>;
}
