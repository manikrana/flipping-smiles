const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");
const sharp = require("sharp");

const id = "20000000-0000-4000-8000-000000000001";
const token = "30000000-0000-4000-8000-000000000001";
const core = {
  parseOrderId: (value) => value === id || value === token ? value : null,
  REVIEW_BUCKET: "review-media", REVIEW_PHOTO_LIMIT: 2,
  REVIEW_PHOTO_MAX_BYTES: 2 * 1024 * 1024, REVIEW_VIDEO_MAX_BYTES: 5 * 1024 * 1024,
};

function load(relative, dependencies) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, relative), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, (key) => dependencies[key] ?? require(key));
  return exports;
}

function fixture({ eligible = true, duplicate = false, uncertain = false } = {}) {
  const uploaded = [], removed = [], submitted = [];
  const database = {
    storage: { from: (bucket) => {
      assert.equal(bucket, "review-media");
      return {
        upload: async (key, contents, opts) => { uploaded.push({ key, contents, opts }); return {}; },
        remove: async (paths) => { removed.push(...paths); return {}; },
      };
    } },
    rpc: async (_, args) => { submitted.push(args); return { data: !duplicate, error: uncertain }; },
  };
  const api = load("../src/app/review/[token]/actions.ts", {
    "@kitabee/core": core,
    "@/lib/supabase/server": { createServerClient: () => database },
    "@/lib/bookReviews": {
      getOpenReviewRequest: async () => eligible ? { payment_intent_id: "pi_test" } : null,
      getReviewBooks: async () => [{ id, reviewed: false }],
    },
  });
  const form = new FormData();
  for (const [field, value] of Object.entries({
    rating: "2", display_name: "A.", body: "The book is lovely. Delivery took longer than expected.", publish_consent: "on",
  })) form.set(field, value);
  return { api, form, uploaded, removed, submitted };
}

test("accepts a low rating and a written review without uploads", async () => {
  const { api, form, uploaded, submitted } = fixture();
  assert.deepEqual(await api.submitBookReview(token, id, form), {});
  assert.equal(uploaded.length, 0);
  assert.equal(submitted[0].p_rating, 2);
});

test("blocks invalid links and missing publishing consent before uploading", async () => {
  const { api, form, uploaded, submitted } = fixture({ eligible: false });
  form.append("photos", new Blob(["file"], { type: "image/jpeg" }), "book.jpg");
  assert.match((await api.submitBookReview(token, id, form)).error, /permission/);
  form.set("media_consent", "on");
  assert.match((await api.submitBookReview(token, id, form)).error, /expired/);
  assert.equal(uploaded.length + submitted.length, 0);
});

test("re-encodes an approved photo and cleans a duplicate submission's media", async () => {
  const { api, form, uploaded, removed, submitted } = fixture({ duplicate: true });
  const book = await sharp({ create: { width: 8, height: 8, channels: 3, background: "plum" } }).jpeg().toBuffer();
  form.set("media_consent", "on");
  form.append("photos", new Blob([book], { type: "image/jpeg" }), "book.jpg");
  assert.match((await api.submitBookReview(token, id, form)).error, /already been reviewed/);
  assert.equal((await sharp(uploaded[0].contents).metadata()).format, "webp");
  assert.deepEqual(submitted[0].p_photo_paths, [uploaded[0].key]);
  assert.deepEqual(removed, [uploaded[0].key]);
});

test("rejects an invalid MP4 before storage", async () => {
  const { api, form, uploaded } = fixture();
  form.set("media_consent", "on");
  form.set("video", new Blob(["not a video"], { type: "video/mp4" }), "book.mp4");
  assert.match((await api.submitBookReview(token, id, form)).error, /MP4/);
  assert.equal(uploaded.length, 0);
});

test("public results sign only media approved for display", async () => {
  const clauses = [];
  const shared = { rating: 4, display_name: "A.", body: "Book review", video_path: null };
  const query = {
    select: () => query,
    order: () => query,
    eq: (...values) => { clauses.push(values); return query; },
    limit: async () => ({ data: [
      { ...shared, id: "first", show_media: false, photo_paths: ["hidden.webp"] },
      { ...shared, id: "second", show_media: true, photo_paths: ["public.webp"] },
    ] }),
  };
  const { getPublishedReviews } = load("../src/lib/bookReviews.ts", {
    "@kitabee/core": core,
    "@/lib/supabase/server": { createServerClient: () => ({
      from: () => query,
      storage: { from: () => ({
        createSignedUrls: async (paths) => {
          assert.deepEqual(paths, ["public.webp"]);
          return { data: [{ path: "public.webp", signedUrl: "approved-url" }] };
        },
      }) },
    }) },
  });
  const reviews = await getPublishedReviews(id);
  assert.deepEqual(clauses, [["status", "published"], ["story_id", id]]);
  assert.deepEqual(reviews.map((review) => review.photos), [[], ["approved-url"]]);
});
