const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadSource(path, replacements, extraSource = "") {
  const filename = resolve(__dirname, "../apps/studio/src", path);
  const sourceRequire = createRequire(filename);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8") + extraSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const module = { exports: {} };
  const requireSource = (id) => Object.hasOwn(replacements, id) ? replacements[id] : sourceRequire(id);
  new Function("require", "module", "exports", outputText)(requireSource, module, module.exports);
  return module.exports;
}

const sharp = createRequire(resolve(__dirname, "../apps/studio/package.json"))("sharp");
const pageOutfit = loadSource("../../../packages/core/src/pageOutfit.ts", {});
const core = {
  ...loadSource("../../../packages/core/src/sourcePhotoHair.ts", {}),
  ...loadSource("../../../packages/core/src/sceneGeometry.ts", {}),
  ...loadSource("../../../packages/core/src/heroShadow.ts", {}),
  ...pageOutfit,
  ...loadSource("../../../packages/core/src/sharedPicture.ts", { "./pageOutfit": pageOutfit }),
};
const fixture = () => sharp({
  create: { width: 240, height: 120, channels: 3, background: "lightblue" },
}).webp().toBuffer();

function hairReply(comparison = "match", scene = "Ear exposed; hair swept back", viewsComparable = true) {
  const matched = { reference: "Hair swept back", scene: "Hair swept back", comparison: "match" };
  return JSON.stringify({
    viewsComparable,
    sceneHairShape: { raisedTopBun: "absent", visibleBun: "absent", looseAtJaw: "absent", looseBesideEar: "absent" },
    crown: matched,
    imageLeftEar: { reference: "Ear exposed; hair swept back", scene, comparison },
    imageRightEar: matched,
    jawAndNape: matched,
    headBox: [100, 400, 450, 600],
  });
}

async function runGeneration(options) {
  const image = await fixture();
  const square = await sharp(image).resize(120, 120, { fit: "cover" }).webp().toBuffer();
  const sceneImages = options.sceneWidths
    ? await Promise.all(options.sceneWidths.map((width) => sharp(image).resize(width, 120).webp().toBuffer()))
    : [];
  const events = [];
  const uploaded = [];
  const logged = [];
  const genParts = [];
  const repairParts = [];
  const verdicts = [...options.hairVerdicts];
  const gems = {
    NANO_BANANA_2_MODEL: "test-image-model",
    GeminiNoImageError: class extends Error {},
    urlToInlineData: async (url) => ({
      inlineData: { data: (url === "body" && options.bodySheet ? options.bodySheet : image).toString("base64"), mimeType: "image/webp" }, url,
    }),
    extractImageBuffer: (response) => response.image,
    getGemini: () => ({
      getGenerativeModel: (config) => ({
        async generateContent(parts) {
          const prompt = parts.filter((part) => typeof part === "string").join(" ");
          let answer;
          let outputImage;
          if (config.generationConfig.responseModalities.includes("IMAGE")) {
            const isRepair = config.generationConfig.imageConfig?.aspectRatio === "1:1";
            (isRepair ? repairParts : genParts).push(parts);
            outputImage = isRepair ? square : (sceneImages.shift() ?? image);
          } else if (prompt.includes("Inspect the images independently")) {
            answer = options.stretchConfirmed
              ? "VERDICT: CONFIRMED\nEVIDENCE: Both eyes and the jaw are compressed vertically."
              : "VERDICT: CLEAR\nEVIDENCE: The pose explains the apparent foreshortening.";
          } else if (prompt.includes("Find the blank white hero")) {
            answer = JSON.stringify({
              angle: "three-quarter-right", referenceBox: [560, 510, 880, 700],
              hairContextBox: [560, 770, 900, 965], sceneHeadBox: [200, 350, 550, 600],
            });
          } else if (prompt.includes("Classify the HAIR IN THESE REFERENCES ONLY.")) {
            answer = '{"raisedTopBun":"absent","looseAtJaw":"absent","looseBesideEar":"absent"}';
          } else if (prompt.includes("Compare the hero's visible hair region by region")) {
            answer = verdicts.shift();
            assert.ok(answer, "unexpected hair check");
          } else if (prompt.includes("Find the head of the main child character")) {
            answer = '{"box_2d":[300,400,700,600]}';
          } else if (prompt.includes("Give the box of the child")) {
            answer = options.repairFails
              ? '{"broken":true,"reason":"Extra collar"}'
              : '{"box_2d":[188,188,812,812],"broken":false,"reason":"Head remains attached"}';
          } else if (prompt.includes("VERDICT: MATCH or NO_MATCH")) {
            answer = "VERDICT: MATCH\nREASON: same child";
          } else if (prompt.includes("VERDICT: PRESERVED, CHANGED,")) {
            answer = "VERDICT: PRESERVED\nREASON: same scene";
          } else if (prompt.includes("VERDICT: SINGLE or DUPLICATE")) {
            answer = "VERDICT: SINGLE\nREASON: one child";
          } else if (prompt.includes("VERDICT: SOUND, BROKEN,")) {
            answer = options.reportStretch && genParts.length === 1
              ? "VERDICT: STRETCHED\nREASON: The eyes and jaw look compressed vertically."
              : "VERDICT: SOUND\nREASON: sound";
          } else if (prompt.includes("VERDICT: CLEAR or VIOLATION")) {
            answer = "VERDICT: CLEAR\nREASON: text side is clear";
          } else {
            answer = "A";
          }
          return { response: { text: () => answer, image: outputImage } };
        },
      }),
    }),
  };
  const quality = loadSource("lib/generationQuality.ts", { "@/lib/gemini": gems });
  const history = loadSource("lib/generationHistory.ts", {
    "@/lib/gemini": gems,
    "@/lib/generationQuality": quality,
  });
  const leaseModule = loadSource("lib/generationLease.ts", {});
  const client = {
    async rpc(name, args) {
      if (name === "renew_order_generation_lease") return { data: "2099-01-01" };
      if (name === "replace_worker_preview_artwork") {
        const page = options.book.pages.find((p) => p.id === args.p_page_id);
        assert.equal(page.image_url, args.p_expected_url);
        assert.equal(page.generation_status, "done");
        Object.assign(page, { image_url: args.p_image_url, text_image_url: null });
        return { data: true };
      }
      assert.equal(name, "save_worker_order_page");
      const page = options.book.pages.find((p) => p.id === args.p_page_id);
      if (page.page_number === 3 && args.p_attempt === 1) {
        return { error: { code: "55000" } };
      }
      assert.notEqual(page.generation_status, "done", "worker must not save an existing page again");
      Object.assign(page, { generation_status: "done", image_url: args.p_image_url });
      return { data: true };
    },
    from(table) {
      if (options.book) {
        const { pages, order } = options.book;
        if (table === "orders") return {
          select: (fields) => ({ eq: () => ({ single: async () => ({
            data: fields === "character_id" ? { character_id: "character" } : order,
          }) }) }),
          update: (fields) => ({ eq: async () => { Object.assign(order, fields); return {}; } }),
        };
        if (table === "characters") return {
          select: () => ({ eq: () => ({ single: async () => ({ data: { head_sheet_url: "turnaround" } }) }) }),
        };
        if (table === "order_pages") return {
          upsert: async () => ({}),
          select: () => ({ eq: () => ({
            eq: (_column, number) => ({ single: async () => ({
              data: pages.find((p) => p.page_number === number),
            }) }),
            then: (resolve) => resolve({ data: pages }),
          }) }),
        };
        if (table === "story_page_age_variants") return {
          select: () => ({ in: () => ({ eq: async () => ({ data: [] }) }) }),
        };
        if (table === "story_cover_age_variants") return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
        };
      }
      assert.equal(table, "order_generation_history");
      return {
        select: () => ({ or: () => ({ limit: async () => ({ data: [] }) }) }),
        insert(row) {
          const result = options.archiveFails
            ? { error: "storage trace temporarily unavailable" }
            : { error: null, data: options.beforeMigration ? {} : { full_image_saved: false } };
          if (!result.error) events.push(row);
          return { select: () => ({ single: async () => result }) };
        },
        update(fields) {
          return { eq(_column, id) { Object.assign(events.find((event) => event.id === id), fields); return {}; } };
        },
      };
    },
    storage: {
      from(bucket) {
        return {
          upload(path, buffer) {
            uploaded.push({ bucket, path, buffer });
            return {};
          },
        };
      },
    },
  };
  let legacyRepairs = 0;
  const faceRefine = loadSource("lib/faceRefine.ts", { "@/lib/gemini": gems, "@kitabee/core": core });
  const { generateOrderScene, startPageGeneration } = loadSource("app/orders/generate/actions.ts", {
    "@kitabee/core": core,
    "@/lib/supabase/server": { createServerClient: () => client },
    "@/lib/supabase/assets": {
      resolveStoragePath: (path) => path,
      signAsset: async (_client, path) => options.book && (path.endsWith(".webp") || path === "saved-cover")
        ? `data:text/plain,${encodeURIComponent(path)}` : path,
    },
    "next/cache": {},
    "@/lib/supabase/types": {},
    "@/lib/composite": {},
    "@/lib/gemini": gems,
    "@/lib/faceRefine": {
      async refineHeroFace(args) {
        if (args.hairRepair) return faceRefine.refineHeroFace(args);
        legacyRepairs++;
        return args.fillInBuffer;
      },
    },
    "@/lib/geminiLog": { logGeminiCall: async (_client, call) => logged.push(call.callType) },
    "@/lib/generationQuality": { ...quality, generationQualityEnabled: () => !options.disabled },
    "@/lib/generationHistory": history,
    "@/lib/generationLease": leaseModule,
    "@/lib/layout": {
      hasPrintResolution: async (buffer) => !buffer.toString().includes("preview-low"),
    },
    "@/lib/personalize": loadSource("lib/personalize.ts", {}),
  }, "\nexport { generateOrderScene };");
  if (options.book) {
    if (options.attempt === 1) {
      await assert.rejects(startPageGeneration("test", true, { jobId: "job", attempt: 1 }), leaseModule.GenerationLeaseLost);
    } else {
      await startPageGeneration("test", true, { jobId: "job", attempt: 2 });
    }
    return genParts.map((parts) => parts.find((part) => part.url?.startsWith("scene-"))?.url);
  }
  const result = await generateOrderScene(client, "body", "template", "girl", "final.webp", undefined,
    undefined, !options.pageOutfit, { orderId: "test", kind: "page" }, options.spread ? "right" : undefined, "portrait", "turnaround", 2, options.sourcePhotoBun, options.pageOutfit);
  assert.equal(verdicts.length, 0);
  return { events, logged, uploaded, genParts, repairs: legacyRepairs + repairParts.length, result };
}

test("a replacement worker starts at the first unfinished page and keeps previous saves", async () => {
  const pages = [1, 2, 3, 4].map((page_number) => ({
    id: `page-${page_number}`, page_number,
    generation_status: page_number <= 2 ? "done" : "processing",
    image_url: page_number === 1 ? "already-saved.webp" : page_number === 2 ? "preview-low.webp" : null,
  }));
  const order = {
    status: "generating", cover_image_url: "saved-cover", costumed_sheet_url: "body",
    characters: { sheet_url: "body", cartoon_image_url: "portrait" },
    stories: { layout_type: "spread_right", cover_image_url: "cover", story_pages: [4, 3, 1, 2].map((page_number) => ({
      id: `story-${page_number}`, page_number, image_url: `scene-${page_number}`, text: "",
    })) },
  };
  const book = { order, pages };
  assert.deepEqual(await runGeneration({ book, attempt: 1, spread: true, hairVerdicts: [hairReply(), hairReply()] }), ["scene-2", "scene-3"]);
  const checkpointed = pages[1].image_url;
  assert.ok(checkpointed);
  assert.notEqual(checkpointed, "preview-low.webp");
  assert.equal(pages[2].image_url, null);
  assert.deepEqual(await runGeneration({ book, attempt: 2, spread: true, hairVerdicts: [hairReply(), hairReply()] }), ["scene-3", "scene-4"]);
  assert.equal(pages[0].image_url, "already-saved.webp");
  assert.equal(pages[1].image_url, checkpointed);
  assert.ok(pages.every((page) => page.generation_status === "done"));
  assert.equal(order.status, "preview_ready");
});

test("first-pass hair success uses one angle and skips the redraw", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply()] });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.repairs, 0);
  assert.equal(result.result.identityVerified, true);
  assert.deepEqual(result.genParts[0].flatMap((part) => part.url ?? []), ["body", "template"]);
  const ref = result.events.find((event) => event.stage === "reference");
  assert.equal(ref.reference_angle, "three-quarter-right");
  assert.equal(ref.head_saved, true);
  const referenceImage = result.uploaded.find((file) => file.path === `${ref.id}-head.webp`);
  const { width } = await sharp(referenceImage.buffer).metadata();
  assert.equal(width, 51, "reference crop uses reported bounds rather than a third of the sheet");
  assert.ok(result.events.some((event) => event.stage === "hair reference context" && event.head_saved));
  const hair = result.events.find((event) => event.stage === "hair");
  assert.equal(hair.image_saved, true);
  assert.equal(hair.full_image_saved, true);
  assert.equal(hair.head_saved, true);
  assert.equal(hair.page_number, 2);
  assert.equal((await sharp(result.uploaded.find((file) => file.path === `${hair.id}.webp`).buffer).metadata()).format, "webp");
});

test("one targeted hair repair can pass without regenerating the page", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply("mismatch", "Loose lock falls beside ear to jaw"), hairReply()] });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.repairs, 1);
  assert.equal(result.result.identityVerified, true);
  assert.ok(result.events.some((event) => event.stage === "repair candidate" && event.head_saved));
  assert.match(result.events.find((event) => event.outcome === "mismatch").reason, /Loose lock falls beside ear to jaw/);
  assert.ok(result.events.some((event) => event.stage === "repair verification" && event.outcome === "passed"));
});

test("exhausted or unclear attempts preserve a review candidate without verification", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply("mismatch", "Loose lock falls beside ear to jaw"), "unreadable response"], repairFails: true });
  assert.equal(result.genParts.length, 2);
  assert.equal(result.repairs, 1);
  assert.equal(result.result.identityVerified, false);
  assert.ok(result.events.some((event) => event.outcome === "unclear"));
  assert.equal(result.events.at(-1).outcome, "review");
  assert.equal(result.events.at(-1).image_saved, true);
});

test("history write failure does not block generation", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply()], archiveFails: true });
  assert.equal(result.result.identityVerified, true);
  assert.equal(result.events.length, 0);
});

test("leaving the feature off preserves the existing generation path", async () => {
  const result = await runGeneration({ hairVerdicts: [], disabled: true });
  assert.equal(result.result.identityVerified, true);
  assert.equal(result.repairs, 1);
  assert.equal(result.events.length, 0);
  assert.ok(!result.logged.some((type) => type === "order_hair_judge" || type === "order_head_angle"));
});

test("a pending cover, held page, or unverified PDF blocks a direct print request", async () => {
  const order = { status: "pdf_ready", pdf_url: "final.pdf", pdf_page_count: 36, cover_quality: "pending" };
  const page = { page_number: 2, generation_status: "done", identity_verified: true, generation_quality: "review" };
  let pdfChecked = false;
  const { sendToPrint } = loadSource("app/orders/[id]/actions.ts", {
    "@/lib/supabase/server": {
      createServerClient: () => ({
        from: (table) => ({
          select: () => ({ eq: () => table === "orders"
            ? { single: async () => ({ data: order }) }
            : { order: async () => ({ data: [page] }) } }),
        }),
      }),
    },
    "@/lib/supabase/assets": { signAsset: () => "https://example.com/book.pdf" },
    "@/lib/pdf": { assertVerifiedPrintPdf: async () => {
      pdfChecked = true;
      throw new Error("Export the final PDF again");
    } },
    "@/lib/gelato": { submitToGelato: () => assert.fail("Unverified file reached Gelato") },
    "next/cache": {},
    "@kitabee/core": { isGelatoInnerPageCountSupported: () => true },
    "@/lib/stripeDelivery": {},
    "@/lib/orderFulfillment": {},
    "next/server": {},
  });
  await assert.rejects(sendToPrint("test"), /cover must pass/);
  order.cover_quality = "passed";
  await assert.rejects(sendToPrint("test"), /page 2/);
  assert.equal(pdfChecked, false);
  page.generation_quality = "passed";
  await assert.rejects(sendToPrint("test"), /Export the final PDF again/);
  assert.equal(pdfChecked, true);
});

test("optional feedback records an observation and requires Studio access", async (context) => {
  const oldPassword = process.env.SITE_PASSWORD;
  context.after(() => {
    if (oldPassword === undefined) delete process.env.SITE_PASSWORD;
    else process.env.SITE_PASSWORD = oldPassword;
  });
  process.env.SITE_PASSWORD = "test-password";
  let unlocked = false;
  let saved;
  const filters = [];
  const { saveAttemptFeedback } = loadSource("app/orders/[id]/history/actions.ts", {
    "next/headers": { cookies: async () => ({ get: () => unlocked ? { value: "test-password" } : undefined }) },
    "next/cache": { revalidatePath() {} },
    "@/lib/generationHistory": { historyCutoff: () => "test-cutoff" },
    "@/lib/supabase/assets": {}, "@/lib/composite": {}, "@/lib/personalize": {}, "@/lib/supabase/types": {},
    "@/lib/supabase/server": {
      createServerClient: () => ({
        from(table) {
          assert.equal(table, "order_generation_history");
          const query = {
            update(values) { saved = values; return query; },
            eq(column, value) { filters.push([column, value]); return query; },
            gte() { return query; },
            select() { return query; },
            async maybeSingle() { return { data: { id: "attempt" } }; },
          };
          return query;
        },
      }),
    },
  });
  const form = new FormData();
  form.set("label", "hair");
  await assert.rejects(saveAttemptFeedback("order", "attempt", form), /Unlock Studio/);
  assert.equal(saved, undefined);
  unlocked = true;
  await saveAttemptFeedback("order", "attempt", form);
  assert.deepEqual(Object.keys(saved).sort(), ["reviewed_at", "reviewer_label"]);
  assert.equal(saved.reviewer_label, "hair");
  assert.deepEqual(filters, [["id", "attempt"], ["order_id", "order"]]);
});

test("the hair gate rejects mixed evidence and won't accept incomparable views", () => {
  const { readHairVerdict } = loadSource("lib/generationQuality.ts", { "@/lib/gemini": {} });
  assert.equal(readHairVerdict(hairReply("mismatch", "Loose lock covers ear")).result, "mismatch");
  assert.equal(readHairVerdict(hairReply("match", "Ear exposed", false)).result, "unclear");
  assert.equal(readHairVerdict("PASS: The angle naturally hides the buns").result, "unclear");
});

test("a newly raised bun is rejected even when all pairwise regions claim a match", () => {
  const { readHairVerdict } = loadSource("lib/generationQuality.ts", { "@/lib/gemini": {} });
  const reference = { raisedTopBun: "absent", looseAtJaw: "absent", looseBesideEar: "absent" };
  const reply = JSON.parse(hairReply());
  reply.sceneHairShape.raisedTopBun = "present";
  const result = readHairVerdict(JSON.stringify(reply), reference);
  assert.equal(result.result, "mismatch");
  assert.match(result.reason, /Raised top bun/);
  assert.equal(readHairVerdict(JSON.stringify(reply), { ...reference, raisedTopBun: "present" }).result, "pass");
});

test("unconfirmed source photos disallow high and low buns even if a generated sheet shows one", () => {
  const { readHairVerdict } = loadSource("lib/generationQuality.ts", { "@/lib/gemini": {} });
  const generatedRef = { raisedTopBun: "present", looseAtJaw: "absent", looseBesideEar: "absent" };
  const reply = JSON.parse(hairReply());
  assert.equal(readHairVerdict(JSON.stringify(reply), generatedRef, null).result, "pass");
  reply.sceneHairShape.visibleBun = "present";
  assert.equal(readHairVerdict(JSON.stringify(reply), generatedRef, null).result, "mismatch");
  assert.equal(readHairVerdict(JSON.stringify(reply), generatedRef, false).result, "mismatch");
  reply.sceneHairShape.raisedTopBun = "present";
  assert.equal(readHairVerdict(JSON.stringify(reply), generatedRef, true).result, "pass");
});

test("the source-photo classifier accepts only a clear positive", async () => {
  let answer = "VISIBLE";
  const fakeSDK = {
    GoogleGenerativeAI: class {
      getGenerativeModel() {
        return { async generateContent(parts) {
          assert.equal(parts[0], "original photo");
          return { response: { text: () => answer } };
        } };
      }
    },
  };
  const previous = process.env.GOOGLE_GEMINI_API_KEY;
  process.env.GOOGLE_GEMINI_API_KEY = "stub-test-key";
  try {
    const { hasVisibleSourcePhotoBun } = loadSource("lib/gemini.ts", {
      "@kitabee/core": core, "@google/generative-ai": fakeSDK,
    });
    assert.equal(await hasVisibleSourcePhotoBun("original photo"), true);
    answer = "UNCONFIRMED";
    assert.equal(await hasVisibleSourcePhotoBun("original photo"), false);
    answer = "Maybe visible";
    assert.equal(await hasVisibleSourcePhotoBun("original photo"), false);
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_GEMINI_API_KEY;
    else process.env.GOOGLE_GEMINI_API_KEY = previous;
  }
});

test("bad spread geometry retries before vision checks, while a near-ratio spread passes", async () => {
  const result = await runGeneration({ spread: true, sceneWidths: [160, 214], hairVerdicts: [hairReply()] });
  assert.equal(result.genParts.length, 2);
  assert.equal(result.result.identityVerified, true);
  assert.match(result.events.find(({ stage }) => stage === "scene geometry").reason, /160 × 120/);
  assert.ok(result.genParts[1].some((part) => typeof part === "string" && part.includes("Correct the previous geometry issue")));
  assert.equal(result.logged.filter((call) => call === "order_anatomy_judge_page").length, 1);
});

test("every sheet sent with a scene has the scene's shape", async () => {
  const { paddingToShape } = core;
  for (const [width, height] of [[1264, 848], [1376, 768], [1024, 1024], [3000, 1000]]) {
    const pad = paddingToShape(width, height, 2);
    const ratio = (width + pad.left + pad.right) / (height + pad.top + pad.bottom);
    assert.ok(Math.abs(ratio - 2) < 0.01, `${width}x${height} became ${ratio}`);
    assert.ok(Object.values(pad).every((side) => side >= 0), "sheets are padded, never cropped");
  }
  const bodySheet = await sharp(await fixture()).resize(192, 108, { fit: "fill" }).webp().toBuffer();
  const { genParts } = await runGeneration({ spread: true, bodySheet, hairVerdicts: [hairReply()] });
  const sheetSent = genParts[0].find((part) => part.inlineData?.mimeType === "image/png");
  const { width, height } = await sharp(Buffer.from(sheetSent.inlineData.data, "base64")).metadata();
  assert.deepEqual([width, height], [216, 108], "the 16:9 body sheet goes out as 2:1");
});

test("a squeezed page is stretched back, and a page with extra scenery is left alone", async () => {
  const { unsqueezedSize, wasSqueezed, SHAPE_THUMB } = core;
  assert.deepEqual(unsqueezedSize(5504, 3072, 2), { width: 6144, height: 3072 });
  assert.equal(unsqueezedSize(5760, 2848, 2), null, "a hair off is fine");
  assert.equal(unsqueezedSize(1264, 848, 2), null, "3:2 is still rejected by the shape check");
  assert.equal(unsqueezedSize(5504, 3072, 1.882), null, "covers are left alone");

  const bars = Array.from({ length: 12 }, (_, i) =>
    `<rect x="${i * 100}" y="${(i % 6) * 100}" width="90" height="90" fill="hsl(${i * 30},80%,50%)"/>`).join("");
  const scene = await sharp(Buffer.from(`<svg width="1200" height="600"><rect width="1200" height="600" fill="#9cf"/>${bars}</svg>`)).png().toBuffer();
  const squeezed = await sharp(scene).resize(1200, 675, { fit: "fill" }).png().toBuffer();
  const extended = await sharp(scene).extend({ top: 38, bottom: 37, background: "#9cf" }).png().toBuffer();
  const thumb = (image, fit) => sharp(image).resize({ ...SHAPE_THUMB, fit }).removeAlpha().raw().toBuffer();
  const verdict = async (image) => wasSqueezed(await thumb(scene, "fill"), await thumb(image, "fill"), await thumb(image, "cover"));
  assert.equal(await verdict(squeezed), true);
  assert.equal(await verdict(extended), false);
});

test("confirmed visible stretch retries, while normal perspective passes", async () => {
  const confirmed = await runGeneration({ reportStretch: true, stretchConfirmed: true, hairVerdicts: [hairReply(), hairReply()] });
  assert.equal(confirmed.genParts.length, 2);
  assert.ok(confirmed.events.some(({ stage, reason }) => stage === "scene geometry" && reason.includes("jaw")));
  const ambiguous = await runGeneration({ reportStretch: true, hairVerdicts: [hairReply()] });
  assert.equal(ambiguous.genParts.length, 1);
  assert.equal(ambiguous.result.identityVerified, true);
});

test("all rejected spread sizes prevent an image from being selected", async () => {
  await assert.rejects(
    runGeneration({ spread: true, sceneWidths: [160, 160], hairVerdicts: [] }),
    /Scene geometry failed after the allowed retries/,
  );
});

test("print spread preserves a round object crossing the seam", async () => {
  const { hasPrintResolution, renderSpreadScenePage } = loadSource("lib/layout.ts", {
    "@kitabee/core": core,
    "@/lib/patterns": {},
    "@/lib/composite": {},
    "@/lib/featuredBookTitle": {},
    "@/lib/printText": loadSource("lib/printText.ts", { "@kitabee/core": core, "@/lib/fontWidths": {} }),
    "@/lib/fontWidths": {},
  });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120"><rect width="180" height="120" fill="white"/><circle cx="90" cy="60" r="20" fill="black"/></svg>';
  const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await assert.rejects(renderSpreadScenePage(url, "right", 2433, 2433, 3), /Story page 3 artwork is too small/);
  const sized = (width, height) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"></svg>`);
  assert.equal(await hasPrintResolution(sized(1024, 1024)), false);
  assert.equal(await hasPrintResolution(sized(1584, 672), true), false);
  assert.equal(await hasPrintResolution(sized(4096, 4096)), true);
  assert.equal(await hasPrintResolution(sized(4096, 2048), true), true);
  const halves = await Promise.all(["left", "right"].map((half) => renderSpreadScenePage(url, half, 90, 90)));
  const { data: pixels, info } = await sharp({ create: { width: 180, height: 90, channels: 3, background: "white" } })
    .composite(halves.map(({ buffer }, i) => ({ input: buffer, left: i * 90, top: 0 }))).raw().toBuffer({ resolveWithObject: true });
  const dark = (x, y) => pixels[(y * 180 + x) * info.channels] < 128;
  const width = Array.from({ length: 180 }, (_, x) => dark(x, 45)).filter(Boolean).length;
  const height = Array.from({ length: 90 }, (_, y) => dark(90, y)).filter(Boolean).length;
  assert.ok(Math.abs(width - height) <= 1, `circle measured ${width} × ${height}`);
  assert.equal(width, 40);
  assert.ok(dark(89, 45) && dark(90, 45), "joined images share the same seam");
});

test("Studio selects a reviewed attempt without regeneration, with explicit archive consent", async (t) => {
  const previous = process.env.SITE_PASSWORD;
  process.env.SITE_PASSWORD = "local-test";
  t.after(() => {
    if (previous === undefined) delete process.env.SITE_PASSWORD;
    else process.env.SITE_PASSWORD = previous;
  });
  let unlocked = false;
  let resolution = false;
  let status = "done";
  let saved;
  let apply = true;
  let removed = [];
  const downloads = [];
  const { selectOrderPageAttempt } = loadSource("app/orders/[id]/history/actions.ts", {
    "next/headers": { cookies: async () => ({ get: () => unlocked ? { value: "local-test" } : undefined }) },
    "next/cache": { revalidatePath() {} },
    "@/lib/generationHistory": {
      HISTORY_BUCKET: "generation-history", FULL_IMAGE_SUFFIX: "-full",
      canSelectHistoryAttempt: () => true, historyCutoff: () => "test-cutoff",
    },
    "@/lib/supabase/assets": {}, "@/lib/composite": {}, "@/lib/personalize": {}, "@/lib/supabase/types": {},
    "@/lib/supabase/server": { createServerClient: () => ({
      from(table) {
        const query = { select: () => query, eq: () => query, gte: () => query, async maybeSingle() {
          const data = {
            order_generation_history: { id: "attempt", page_number: 16, image_saved: true, full_image_saved: resolution },
            orders: { status: "pdf_ready", stories: { layout_type: "spread_right" } },
            order_pages: { id: "page", image_url: "before.webp", generation_status: status },
          };
          return { data: data[table] };
        } };
        return query;
      },
      storage: { from(bucket) { return {
        async download(path) {
          assert.equal(bucket, "generation-history");
          downloads.push(path);
          return { data: new Blob(["saved artwork"]) };
        },
        async upload() { assert.equal(bucket, "assets"); return {}; },
        async remove(paths) { removed = paths; return {}; },
      }; } },
      async rpc(name, args) {
        assert.equal(name, "select_order_page_attempt");
        saved = args;
        return { data: apply };
      },
    }) },
  });

  const form = new FormData();
  assert.match((await selectOrderPageAttempt("order", "attempt", form)).error, /Unlock Studio/);
  unlocked = true;
  assert.match((await selectOrderPageAttempt("order", "attempt", form)).error, /reviewed/);
  form.set("approve", "on");
  assert.match((await selectOrderPageAttempt("order", "attempt", form)).error, /lower-resolution/);
  assert.deepEqual(downloads, []);

  form.set("allowArchive", "on");
  status = "processing";
  assert.match((await selectOrderPageAttempt("order", "attempt", form)).error, /still generating/);
  status = "done";
  assert.deepEqual(await selectOrderPageAttempt("order", "attempt", form), { ok: true });
  assert.deepEqual(downloads, ["attempt.webp"]);
  assert.equal(saved.p_expected_image, "before.webp");
  assert.equal(saved.p_text_image_path, null);
  assert.equal(saved.p_attempt_id, "attempt");

  apply = false;
  resolution = true;
  form.delete("allowArchive");
  assert.match((await selectOrderPageAttempt("order", "attempt", form)).error, /order changed/);
  assert.deepEqual(downloads, ["attempt.webp", "attempt-full.webp"]);
  assert.deepEqual(removed, [saved.p_image_path]);
});

test("generation can still save compressed history before the selection migration", async () => {
  const result = await runGeneration({ beforeMigration: true, hairVerdicts: [hairReply()] });
  assert.equal(result.result.identityVerified, true);
  const hair = result.events.find((event) => event.stage === "hair");
  assert.equal(hair.image_saved, true);
  assert.equal(hair.full_image_saved, undefined);
  assert.ok(!result.uploaded.some(({ path }) => path.endsWith("-full.webp")));
});

const requestText = (parts) => parts.filter((part) => typeof part === "string").join("\n");

test("a page outfit replaces the book costume in the request and is checked", async () => {
  const outfit = "a khaki zookeeper shirt and shorts";
  const result = await runGeneration({ hairVerdicts: [hairReply()], pageOutfit: outfit });
  const request = requestText(result.genParts[0]);
  assert.ok(request.includes(`dress the child in exactly this outfit: "${outfit}"`));
  assert.ok(request.includes(core.PAGE_OUTFIT_REFERENCE_NOTE));
  assert.ok(!request.includes("WARDROBE LOCK"));
  assert.ok(!request.includes("Add simple clothing"));
  assert.ok(result.logged.includes("order_wardrobe_judge_page"));
  assert.equal(result.result.identityVerified, true);
});

test("a page without an outfit never mentions one", async () => {
  const { genParts } = await runGeneration({ hairVerdicts: [hairReply()] });
  assert.doesNotMatch(requestText(genParts[0]), /page outfit|ZERO WARDROBE AUTHORITY: ignore every/i);
});

test("hair hidden by a helmet does not hold the page or trigger a head redraw", async () => {
  const pageOutfit = "a white astronaut suit and a clear bubble helmet";
  const hidden = await runGeneration({ hairVerdicts: ["unreadable response"], pageOutfit });
  assert.equal(hidden.result.identityVerified, true);
  const wrongHair = hairReply("mismatch", "Loose lock falls beside ear to jaw");
  const visible = await runGeneration({ hairVerdicts: [wrongHair, wrongHair], pageOutfit });
  assert.equal(visible.repairs, 0);
  assert.equal(visible.result.identityVerified, false, "hair that is visible and wrong still counts");
  assert.equal((await runGeneration({ hairVerdicts: [], disabled: true, pageOutfit })).repairs, 0);
});

test("headwear is recognised, and 'no hat' is not headwear", () => {
  for (const worn of ["a tall white baker's hat", "yellow hard hat", "round safety goggles on top of the head", "a red beret"]) {
    assert.equal(core.pageOutfitCoversHair(worn), true, worn);
  }
  for (const bare of ["yellow T-shirt and overalls, no hat", "a hoodie, not wearing a hat", "a jersey without a cap", "", null]) {
    assert.equal(core.pageOutfitCoversHair(bare), false, String(bare));
  }
  assert.equal(core.cleanPageOutfit("  a suit. \n"), "a suit");
  assert.equal(core.cleanPageOutfit("   "), null);
});

test("a book only gets the extra age versions its own range needs", () => {
  const { extraAgeBandsFor } = loadSource("../../../packages/core/src/ageBands.ts", {});
  assert.deepEqual(extraAgeBandsFor({ age_min: 2, age_max: 5 }), [], "drawn small from the start");
  assert.deepEqual(extraAgeBandsFor({ age_min: 2, age_max: 5, has_small_versions: true }), ["1-4"], "a book made the older way keeps its versions");
  assert.deepEqual(extraAgeBandsFor({ age_min: 5, age_max: 8 }), []);
  assert.deepEqual(extraAgeBandsFor({ age_min: 6, age_max: 10 }), ["9-12"]);
  assert.deepEqual(extraAgeBandsFor({ age_min: 3, age_max: 12 }), ["1-4", "9-12"]);
  assert.deepEqual(extraAgeBandsFor({}), ["1-4", "9-12"], "an unknown range keeps today's behaviour");
});

// Page 4 shows page 1's picture; page 1 was already finished by an earlier run.
async function runSharedPictureBook(firstPage, lastStoryPage = {}) {
  const pages = [1, 2, 3, 4].map((page_number) => ({
    id: `page-${page_number}`, page_number, generation_status: "processing", image_url: null,
  }));
  Object.assign(pages[0], firstPage);
  const order = {
    status: "generating", cover_image_url: "saved-cover", costumed_sheet_url: "body",
    characters: { sheet_url: "body", cartoon_image_url: "portrait" },
    stories: { layout_type: "spread_right", cover_image_url: "cover", story_pages: [1, 2, 3, 4].map((page_number) => ({
      id: `story-${page_number}`, page_number, image_url: `scene-${page_number === 4 ? 1 : page_number}`, text: `text ${page_number}`,
      ...(page_number === 4 ? lastStoryPage : {}),
    })) },
  };
  const made = await runGeneration({ book: { order, pages }, attempt: 2, spread: true, hairVerdicts: Array(8).fill(hairReply()) });
  assert.ok(pages.every((page) => page.generation_status === "done" && page.image_url));
  assert.equal(order.status, "preview_ready");
  return { made, pages };
}

test("two pages with the same picture get one finished picture per order", async () => {
  const fresh = await runSharedPictureBook({});
  assert.deepEqual(fresh.made, ["scene-1", "scene-2", "scene-3"]);
  assert.equal(fresh.pages[3].image_url, fresh.pages[0].image_url);
  assert.notEqual(fresh.pages[1].image_url, fresh.pages[0].image_url);

  const resumed = await runSharedPictureBook({ generation_status: "done", image_url: "saved.webp", identity_verified: true });
  assert.deepEqual(resumed.made, ["scene-2", "scene-3"]);
  assert.equal(resumed.pages[3].image_url, "saved.webp");
});

test("a finished picture held for review is not reused, nor one in another outfit", async () => {
  const held = await runSharedPictureBook({ generation_status: "done", image_url: "held.webp", identity_verified: false });
  assert.deepEqual(held.made, ["scene-2", "scene-3", "scene-1"]);
  assert.notEqual(held.pages[3].image_url, "held.webp");
  const { finishedPictureKey } = core;
  assert.equal(finishedPictureKey("a", " red coat. "), finishedPictureKey("a", "red coat"));
  assert.equal(finishedPictureKey("a", ""), finishedPictureKey("a", null));
  assert.notEqual(finishedPictureKey("a", "red coat"), finishedPictureKey("a", null));
  assert.notEqual(finishedPictureKey("a", null), finishedPictureKey("b", null));
});

test("the page a picture is shared with is the earliest one before it", () => {
  const pages = [
    { page_number: 9, image_url: "https://x/room.jpg?token=c" },
    { page_number: 1, image_url: "https://x/room.jpg?token=a" },
    { page_number: 5, image_url: "https://x/other.jpg?token=b" },
    { page_number: 7, image_url: null },
  ];
  assert.equal(core.pageWithSamePicture(pages, pages[0]).page_number, 1);
  assert.equal(core.pageWithSamePicture(pages, pages[1]), null);
  assert.equal(core.pageWithSamePicture(pages, pages[2]), null);
  assert.equal(core.pageWithSamePicture(pages, pages[3]), null);
});

test("a new picture or age version reaches later pages that share it, and only those", async () => {
  const story = [
    { id: "a", story_id: "s", page_number: 1, image_url: "room" },
    { id: "b", story_id: "s", page_number: 2, image_url: "zoo" },
    { id: "c", story_id: "s", page_number: 3, image_url: "room" },
    { id: "d", story_id: "other", page_number: 9, image_url: "room" },
  ];
  let versions = [{ page_id: "a", age_band: "1-4", image_url: "room-small" }, { page_id: "c", age_band: "1-4", image_url: "old" }];
  const table = { story_pages: () => story, story_page_age_variants: () => versions };
  const client = { from: (name) => {
    const filters = [];
    let action = "select"; let fields;
    const rows = () => table[name]().filter((row) => filters.every((keep) => keep(row)));
    const run = () => {
      if (action === "update") rows().forEach((row) => Object.assign(row, fields));
      if (action === "delete") { const gone = rows(); versions = versions.filter((row) => !gone.includes(row)); }
      if (action === "insert") versions.push(...fields);
      return { data: rows(), error: null };
    };
    const query = {
      select: () => query, update: (f) => { action = "update"; fields = f; return query; },
      delete: () => { action = "delete"; return query; }, insert: (f) => { action = "insert"; fields = f; return query; },
      eq: (key, value) => { filters.push((row) => row[key] === value); return query; },
      gt: (key, value) => { filters.push((row) => row[key] > value); return query; },
      in: (key, values) => { filters.push((row) => values.includes(row[key])); return query; },
      single: async () => ({ data: rows()[0], error: null }),
      then: (done) => done(run()),
    };
    return query;
  } };
  const { carryNewPicture, carryAgeVersions } = loadSource("lib/sharedPicture.ts", {});
  await carryAgeVersions(client, "a", "room");
  assert.deepEqual(versions.filter((v) => v.page_id === "c").map((v) => v.image_url), ["room-small"]);
  story[0].image_url = "room-2";
  await carryNewPicture(client, "a", "room", "room-2");
  assert.deepEqual(story.map((page) => page.image_url), ["room-2", "zoo", "room-2", "room"]);
  story[2].image_url = "own";
  await carryNewPicture(client, "c", "room-2", "own");
  assert.equal(story[0].image_url, "room-2", "a later page's own picture never changes the first one");
});

test("the spine joins title and subtitle without doubling punctuation", () => {
  const { spineText } = loadSource("../../../packages/core/src/frontCoverText.ts", {});
  assert.equal(spineText("What Will Maya Be?", "One old chest."), "What Will Maya Be? One old chest.");
  assert.equal(spineText("How Maya Became a Superhero", "Small habits."), "How Maya Became a Superhero: Small habits.");
  assert.equal(spineText("What Will Maya Be?", ""), "What Will Maya Be?");
});

test("a book for ages 5 and under is drawn small; every other book's figure is unchanged", () => {
  const ages = loadSource("../../../packages/core/src/ageBands.ts", {});
  const { heroSilhouetteInstructionFor } = loadSource("lib/heroSilhouette.ts", { "@kitabee/core": ages, "@/lib/gemini": {} });
  const small = heroSilhouetteInstructionFor({ age_min: 2, age_max: 5 });
  const usual = heroSilhouetteInstructionFor({ age_min: 5, age_max: 8 });
  assert.match(small, /THE HERO is a 4-year-old preschooler/);
  assert.doesNotMatch(small, /7- to 8-year-old/);
  assert.match(usual, /THE HERO is a 7- to 8-year-old elementary-school-age child/);
  for (const book of [{}, { age_min: 3, age_max: 8 }, { age_min: 2, age_max: 5, has_small_versions: true }]) {
    assert.equal(heroSilhouetteInstructionFor(book), usual);
  }
  assert.equal(ages.mainPictureAges({ age_min: 2, age_max: 5 }), "2-5");
  assert.equal(ages.mainPictureAges({ age_min: 2, age_max: 5, has_small_versions: true }), "5-8");
});
