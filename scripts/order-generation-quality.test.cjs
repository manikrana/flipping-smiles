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
const core = {
  ...loadSource("../../../packages/core/src/sourcePhotoHair.ts", {}),
  ...loadSource("../../../packages/core/src/sceneQuality.ts", {}),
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
  const events = [];
  const uploaded = [];
  const logged = [];
  const genParts = [];
  const repairParts = [];
  const verdicts = [...options.hairVerdicts];
  const gems = {
    NANO_BANANA_2_MODEL: "test-image-model",
    GeminiNoImageError: class extends Error {},
    urlToInlineData: async (url) => ({ inlineData: { data: image.toString("base64"), mimeType: "image/webp" }, url }),
    extractImageBuffer: () => image,
    getGemini: () => ({
      getGenerativeModel: (config) => ({
        async generateContent(parts) {
          const prompt = parts.filter((part) => typeof part === "string").join(" ");
          let answer;
          if (config.generationConfig.responseModalities.includes("IMAGE")) {
            (config.generationConfig.imageConfig?.aspectRatio === "1:1" ? repairParts : genParts).push(parts);
            answer = "";
          } else if (prompt.includes("Independently verify this single reported defect")) {
            answer = options.clearAnatomy && prompt.includes("hands fused")
              ? "VERDICT: CLEAR\nEVIDENCE: The hands have separate outlines and one grips a staff."
              : prompt.includes("below the shoulder")
                ? "VERDICT: CONFIRMED\nEVIDENCE: Hair visibly hangs below the shoulder where the reference stops at the ears."
                : "VERDICT: CONFIRMED\nEVIDENCE: The stated severe defect is visible.";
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
              ? '{"box_2d":[188,188,812,812],"broken":true,"reason":"Extra collar"}'
              : '{"box_2d":[188,188,812,812],"broken":false,"reason":"Head remains attached"}';
          } else if (prompt.includes("VERDICT: MATCH or NO_MATCH")) {
            answer = "VERDICT: MATCH\nREASON: same child";
          } else if (prompt.includes("VERDICT: PRESERVED or CHANGED")) {
            answer = "VERDICT: PRESERVED\nREASON: same scene";
          } else if (prompt.includes("VERDICT: SINGLE or DUPLICATE")) {
            answer = "VERDICT: SINGLE\nREASON: one child";
          } else if (prompt.includes("VERDICT: SOUND or BROKEN")) {
            answer = options.clearAnatomy
              ? "VERDICT: BROKEN\nREASON: hands fused to staff\nREGION: [120,410,480,700]"
              : "VERDICT: SOUND\nREASON: sound";
          } else {
            answer = "A";
          }
          return { response: { text: () => answer } };
        },
      }),
    }),
  };
  const quality = loadSource("lib/generationQuality.ts", { "@/lib/gemini": gems });
  const history = loadSource("lib/generationHistory.ts", {
    "@/lib/gemini": gems,
    "@/lib/generationQuality": quality,
  });
  const client = {
    from(table) {
      assert.equal(table, "order_generation_history");
      return {
        insert(row) {
          if (options.archiveFails) return { error: "storage trace temporarily unavailable" };
          events.push(row);
          return { error: null };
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
  const defectVerification = loadSource("lib/sceneDefectVerification.ts", { "@/lib/gemini": gems, "@kitabee/core": core });
  const faceRefine = loadSource("lib/faceRefine.ts", {
    "@/lib/gemini": gems, "@kitabee/core": core, "@/lib/sceneDefectVerification": defectVerification,
  });
  const { generateOrderScene } = loadSource("app/orders/generate/actions.ts", {
    "@kitabee/core": core,
    "@/lib/supabase/server": {},
    "@/lib/supabase/assets": { signAsset: async (_client, path) => path },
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
    "@/lib/sceneDefectVerification": defectVerification,
  }, "\nexport { generateOrderScene };");
  const result = await generateOrderScene(client, "body", "template", "girl", "final.webp", undefined,
    undefined, true, { orderId: "test", kind: "page" }, undefined, "portrait", "turnaround", 2, options.sourcePhotoBun);
  assert.equal(verdicts.length, 0);
  return { events, logged, uploaded, genParts, repairs: legacyRepairs + repairParts.length, result };
}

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
  assert.equal(hair.head_saved, true);
  assert.equal(hair.page_number, 2);
  assert.equal((await sharp(result.uploaded.find((file) => file.path === `${hair.id}.webp`).buffer).metadata()).format, "webp");
});

test("one targeted hair repair can pass without regenerating the page", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply("mismatch", "Hair hangs below the shoulder rather than ending near the ear"), hairReply()] });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.repairs, 1);
  assert.equal(result.result.identityVerified, true);
  assert.ok(result.events.some((event) => event.stage === "repair candidate" && event.head_saved));
  assert.match(result.events.find((event) => event.outcome === "mismatch").reason, /below the shoulder/);
  assert.ok(result.events.some((event) => event.stage === "repair verification" && event.outcome === "passed"));
});

test("exhausted confirmed defects preserve a review candidate without verification", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply("mismatch", "Hair hangs below the shoulder rather than ending near the ear"), hairReply("mismatch", "The same haircut change is still present")], repairFails: true });
  assert.equal(result.genParts.length, 2);
  assert.equal(result.repairs, 1);
  assert.equal(result.result.identityVerified, false);
  assert.ok(result.events.some((event) => event.outcome === "confirmed"));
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

test("a pending cover or a held page blocks a direct print request", async () => {
  const order = { status: "pdf_ready", pdf_url: "final.pdf", cover_quality: "pending" };
  const { sendToPrint } = loadSource("app/orders/[id]/actions.ts", {
    "@/lib/supabase/server": {
      createServerClient: () => ({
        from: (table) => ({
          select: () => ({ eq: () => table === "orders"
            ? { single: async () => ({ data: order }) }
            : { order: async () => ({ data: [{ page_number: 2, generation_status: "done", identity_verified: true, generation_quality: "review" }] }) } }),
        }),
      }),
    },
    "@/lib/supabase/assets": { signAsset: () => assert.fail("Held order reached print file signing") },
    "@/lib/gelato": {},
    "next/cache": {},
    "@kitabee/core": {},
    "@/lib/stripeDelivery": {},
    "@/lib/orderFulfillment": {},
    "next/server": {},
  });
  await assert.rejects(sendToPrint("test"), /cover must pass/);
  order.cover_quality = "passed";
  await assert.rejects(sendToPrint("test"), /page 2/);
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
  assert.equal(readHairVerdict(hairReply("mismatch", "Hair hangs below the shoulder")).result, "mismatch");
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

test("minor ear and jaw changes are recorded without a repair or scene retry", async () => {
  const reply = JSON.parse(hairReply("minor", "One loose lock at the ear"));
  reply.sceneHairShape.looseAtJaw = "present";
  const result = await runGeneration({ hairVerdicts: [JSON.stringify(reply)] });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.repairs, 0);
  assert.equal(result.result.identityVerified, true);
  assert.match(result.events.find((event) => event.outcome === "warning").reason, /Loose hair at the jaw or neck/);
});

test("a real bun still blocks even if the only other change is minor", () => {
  const { readHairVerdict } = loadSource("lib/generationQuality.ts", { "@/lib/gemini": {} });
  const reply = JSON.parse(hairReply("minor", "One loose lock at the ear"));
  reply.sceneHairShape.visibleBun = "present";
  assert.equal(readHairVerdict(JSON.stringify(reply), undefined, null).result, "mismatch");
});

test("an unconfirmed anatomy complaint accepts the original scene without buying another image", async () => {
  const result = await runGeneration({ hairVerdicts: [hairReply()], clearAnatomy: true });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.repairs, 0);
  assert.equal(result.result.identityVerified, true);
  assert.match(result.events.find((event) => event.stage === "anatomy verification").reason, /separate outlines/);
  assert.equal(result.logged.filter((call) => call === "order_defect_confirmation_judge").length, 1);
});

test("an unreadable hair report goes to history without buying another image", async () => {
  const result = await runGeneration({ hairVerdicts: ["malformed"] });
  assert.equal(result.genParts.length, 1);
  assert.equal(result.result.identityVerified, true);
  assert.equal(result.events.find((event) => event.stage === "hair").outcome, "warning");
});

test("only a specific first-pass concern and a confirmed severe finding can block", async () => {
  let response = "VERDICT: CONFIRMED\nEVIDENCE: A third arm ends in a separate hand at the hero's shoulder.";
  let calls = 0;
  let imageParts = 0;
  const verifier = loadSource("lib/sceneDefectVerification.ts", {
    "@kitabee/core": core,
    "@/lib/gemini": {
      NANO_BANANA_2_MODEL: "test",
      getGemini: () => ({ getGenerativeModel: () => ({ async generateContent(parts) {
        calls++;
        imageParts = parts.filter((part) => part.inlineData).length;
        return { response: { text: () => response } };
      } }) }),
    },
  });
  const scene = await fixture();
  for (const kind of Object.keys(core.SCENE_DEFECT_STANDARDS)) {
    const input = { kind, scene, positive: "OK", negative: "SEVERE" };
    await verifier.decideSceneCheck({ ...input, reply: "bad response" });
    await verifier.decideSceneCheck({ ...input, reply: "VERDICT: OK\nREASON: no defect" });
  }
  assert.equal(calls, 0);
  const input = {
    kind: "anatomy", scene, positive: "SOUND", negative: "BROKEN",
    reply: "VERDICT: BROKEN\nREASON: A third arm appears at the shoulder.\nREGION: [100,400,450,600]",
  };
  assert.equal((await verifier.decideSceneCheck(input)).pass, false);
  assert.equal(imageParts, 2);
  for (const inconclusive of ["VERDICT: CONFIRMED", "VERDICT: UNCLEAR\nEVIDENCE: the wrist is hidden", "malformed"]) {
    response = inconclusive;
    assert.equal((await verifier.decideSceneCheck(input)).pass, true);
  }
});
