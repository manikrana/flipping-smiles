// Stand-in child for previews that have no real order. Uses the book's own
// sample name (stories.sample_hero_name, also shown on the storefront) so
// lines break the way they will for a real name, not for "{{hero_name}}".
export function sampleHeroName(story: { sample_hero_name?: string | null }): string {
  return story.sample_hero_name?.trim() || "Hero";
}

export function personalizeSample(text: string, heroName: string, gender: "boy" | "girl"): string {
  const girl = gender === "girl";
  return text
    .replace(/{{hero_name}}/g, heroName)
    .replace(/{{hero_he}}/g, girl ? "she" : "he")
    .replace(/{{hero_him}}/g, girl ? "her" : "him")
    .replace(/{{hero_his}}/g, girl ? "her" : "his")
    .replace(/{{hero_himself}}/g, girl ? "herself" : "himself");
}
