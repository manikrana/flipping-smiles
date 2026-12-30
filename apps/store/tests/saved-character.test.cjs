const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

function load(source, dependencies = {}) {
  const filename = path.join(__dirname, "../src", source);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  const moduleRequire = (name) => dependencies[name] ?? require(name);
  const env = { SUPABASE_SERVICE_ROLE_KEY: "test-only-signing-key" };
  new Function("exports", "require", "process", outputText)(exports, moduleRequire, { env });
  return exports;
}

function fixture({ sign = true } = {}) {
  const jar = new Map();
  const saved = load("lib/savedHero.ts", {
    react: { cache: (fn) => fn },
    "next/headers": { cookies: async () => ({
      get: (key) => jar.has(key) ? { value: jar.get(key) } : undefined,
      set: (key, value, options) => { assert.equal(options.httpOnly, true); jar.set(key, value); },
      delete: (key) => jar.delete(key),
      has: (key) => jar.has(key),
    }) },
    "@/lib/supabase/server": { createServerClient: () => ({
      from: () => {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: { cartoon_image_url: "portrait.png" } }),
        };
        return query;
      },
    }) },
    "@/lib/supabase/assets": { signAssets: async () => sign ? { "portrait.png": "signed-portrait" } : {} },
  });
  const actions = load("app/savedCharacterActions.ts", { "@/lib/savedHero": saved });
  function newDraft(id = "first", name = "Maya") {
    return { characterId: id, proof: saved.characterSelectionProof(id), name, gender: "girl", age: 6 };
  }
  async function remember(draft = newDraft()) {
    return actions.updateSavedCharacter({ ...draft, action: "remember", revision: null });
  }
  return { jar, saved, change: actions.updateSavedCharacter, newDraft, remember };
}

test("a generated portrait is usable for the book before the customer opts in", async () => {
  const { saved, jar, newDraft, remember } = fixture();
  const draft = newDraft();
  assert.equal(await saved.canUseCharacter(draft.characterId, draft.proof), true);
  assert.equal(await saved.getSavedHero(), null);
  assert.equal(jar.size, 0);
  assert.equal((await remember(draft)).profile.heroName, "Maya");
  assert.equal((await saved.getSavedHero()).heroName, "Maya");
  assert.equal(await saved.canUseCharacter(draft.characterId), true);
});

test("renaming keeps the portrait and rejects a stale edit", async () => {
  const { saved, change, remember } = fixture();
  await remember();
  const old = await saved.getSavedHero();
  assert.ok((await change({ action: "rename", revision: old.revision, name: "  " })).error);
  assert.equal((await change({ action: "rename", revision: old.revision, name: "  Maia " })).profile.heroName, "Maia");
  const current = await saved.getSavedHero();
  assert.equal(current.heroName, "Maia");
  assert.equal(current.characterId, old.characterId);
  assert.ok((await change({ action: "rename", revision: old.revision, name: "Stale" })).error);
  assert.equal((await saved.getSavedHero()).heroName, "Maia");
});

test("canceling or failing a replacement leaves the old profile in place", async () => {
  const { saved, change, remember, newDraft } = fixture();
  await remember();
  const old = await saved.getSavedHero();
  const replacement = newDraft("another");
  assert.equal((await saved.getSavedHero()).characterId, old.characterId);
  assert.ok((await change({ ...replacement, action: "replace", proof: "invalid", revision: old.revision })).error);
  assert.equal((await saved.getSavedHero()).characterId, old.characterId);
  assert.equal((await change({ ...replacement, action: "replace", revision: old.revision })).profile.characterId, "another");
  assert.equal((await saved.getSavedHero()).characterId, "another");
  assert.equal(await saved.canUseCharacter(old.characterId), false);
});

test("forgetting removes the shortcut without invalidating a book's selected draft", async () => {
  const { saved, change, remember, newDraft } = fixture();
  const first = newDraft();
  await remember(first);
  const old = await saved.getSavedHero();
  assert.deepEqual(await change({ action: "forget", revision: old.revision }), { profile: null });
  assert.equal(await saved.getSavedHero(), null);
  assert.equal(await saved.canUseCharacter(first.characterId, first.proof), true);
  assert.ok((await change({ ...newDraft("stale"), action: "replace", revision: old.revision })).error);
  assert.equal(await saved.getSavedHero(), null);
});

test("a missing image can still be forgotten or replaced", async () => {
  const { saved, change, remember } = fixture({ sign: false });
  await remember();
  const profile = await saved.getSavedHero();
  assert.equal(profile.cartoonUrl, null);
  assert.deepEqual(await change({ action: "forget", revision: profile.revision }), { profile: null });
  assert.equal(await saved.getSavedHero(), null);
});

test("the browser ignores a legacy profile, an altered profile, and an expired profile", async () => {
  const { jar, saved, remember } = fixture();
  jar.set("flippingsmiles_hero", JSON.stringify({ characterId: "legacy", heroName: "Old" }));
  assert.equal(await saved.getSavedHero(), null);
  await remember();
  const key = "flippingsmiles_saved_character";
  const encoded = jar.get(key);
  const [payload, signature] = encoded.split(".");
  const changed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  changed.data.members[0].characterId = "unrelated";
  jar.set(key, Buffer.from(JSON.stringify(changed)).toString("base64url") + "." + signature);
  assert.equal(await saved.getSavedHero(), null);
  jar.set(key, encoded);
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 31 * 24 * 60 * 60 * 1000;
    assert.equal(await saved.getSavedHero(), null);
  } finally {
    Date.now = realNow;
  }
});
