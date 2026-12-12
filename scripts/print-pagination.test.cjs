const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, resolve } = require("node:path");
const test = require("node:test");
const ts = require("typescript");

// Load the production TypeScript with the same aliases Next supplies, and
// substitute only the dependencies that would call services or render art.
function loadSource(path, replacements = {}) {
  const filename = resolve(__dirname, "..", path);
  const sourceRequire = createRequire(filename);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const loaded = { exports: {} };
  const requireSource = (id) => Object.hasOwn(replacements, id) ? replacements[id] : sourceRequire(id);
  new Function("require", "module", "exports", "__dirname", outputText)(
    requireSource, loaded, loaded.exports, dirname(filename),
  );
  return loaded.exports;
}

const core = loadSource("packages/core/src/gelatoBook.ts");
const requireFromStudio = createRequire(resolve(__dirname, "../apps/studio/package.json"));

test("publishing checks the saved layout and blocks books beyond the print limit", async () => {
  let story = { layout_type: "spread_left", end_page_image_url: null, story_pages: [] };
  const changes = [];
  const { setStoryStatus } = loadSource("apps/studio/src/app/stories/book/actions.ts", {
    "@kitabee/core": core,
    "@/lib/gelato": core,
    "@/lib/supabase/assets": {},
    "@/lib/gemini": {},
    "@/lib/heroSilhouette": {},
    "@/lib/geminiLog": {},
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/server": {
      createServerClient: () => ({
        from(table) {
          assert.equal(table, "stories");
          return {
            select: () => ({ eq: () => ({ single: async () => ({ data: story, error: null }) }) }),
            update(values) {
              return { eq: async () => { changes.push(values.status); return { error: null }; } };
            },
          };
        },
      }),
    },
  });

  assert.match((await setStoryStatus("story", "ready")).error, /Add at least one/);
  story = { ...story, story_pages: Array.from({ length: 97 }, (_, i) => ({ id: i })) };
  assert.match((await setStoryStatus("story", "ready")).error, /198 interior pages.*196/);
  assert.deepEqual(changes, []);

  story.story_pages.pop();
  assert.deepEqual(await setStoryStatus("story", "ready"), { ok: true });
  assert.deepEqual(await setStoryStatus("story", "draft"), { ok: true });
  assert.deepEqual(changes, ["ready", "draft"]);
});

test("checkout, the exported PDF, and the Gelato print request agree on pagination", async (t) => {
  const previousKey = process.env.GELATO_API_KEY;
  process.env.GELATO_API_KEY = "test-key";
  t.after(() => {
    if (previousKey === undefined) delete process.env.GELATO_API_KEY;
    else process.env.GELATO_API_KEY = previousKey;
  });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.pathname.endsWith("/cover-dimensions")) {
      requests.push(["cover", Number(endpoint.searchParams.get("pageCount"))]);
      return Response.json({});
    }
    const body = JSON.parse(options.body);
    if (endpoint.pathname === "/v4/orders:quote") {
      const [line] = body.products;
      requests.push(["quote", line.pageCount]);
      return Response.json({
        quotes: [{
          itemReferenceIds: [line.itemReferenceId],
          shipmentMethods: [{
            currency: "USD", name: "Standard", shipmentMethodUid: "standard", price: 6.99,
            type: "normal", minDeliveryDays: 4, maxDeliveryDays: 6,
          }],
        }],
      });
    }
    assert.equal(endpoint.pathname, "/v3/orders");
    requests.push(["print", body.items[0].pageCount]);
    return Response.json({ id: "test-gelato-order" });
  });

  const { PDFDocument } = requireFromStudio("pdf-lib");
  const jpeg = await requireFromStudio("sharp")({
    create: { width: 8, height: 8, channels: 3, background: "white" },
  }).jpeg().toBuffer();
  const render = async () => ({ buffer: jpeg, width: 2433, height: 2433 });
  const gelato = loadSource("apps/studio/src/lib/gelato.ts", { "@kitabee/core": core });
  const defaults = loadSource("apps/studio/src/lib/supabase/types.ts");
  const { buildPageList, countBookInteriorPages, generatePdf } = loadSource("apps/studio/src/lib/pdf.ts", {
    "@kitabee/core": core,
    "@/lib/gelato": gelato,
    "@/lib/supabase/types": defaults,
    "@/lib/layout": {
      PRINT_DPI: 300, PAGE_SIZE_PX: 2433,
      renderCoverSpread: async () => ({ buffer: jpeg, width: 5409, height: 2906 }), renderEndpaperPage: render,
      renderImageOrBlankPage: render, renderTitlePage: render, renderDedicationPage: render,
      renderSpreadScenePage: render, renderSpreadTextPage: render, renderReviewDividerPage: render,
    },
  });
  const { quoteCartShipping } = loadSource("apps/store/src/lib/gelatoShipping.ts", {
    "@kitabee/core": core,
    "./cartPricing": loadSource("apps/store/src/lib/cartPricing.ts"),
  });

  const pagination = core.getGelatoBookPagination({ layoutType: "spread_left", storyPageCount: 16, hasEndPage: false });
  assert.deepEqual(pagination, { innerPageCount: 36, blankPageCount: 1, orderPageCount: 40 });
  assert.equal(core.estimateInnerPageCount({ layoutType: "spread_left", storyPageCount: 16, hasEndPage: false }), 36);
  const pages = buildPageList({
    layoutType: "spread_left", coverLayout: defaults.DEFAULT_COVER_LAYOUT, coverImageUrl: "cover",
    title: "Test book", heroName: "Test", gender: "girl",
    pages: Array.from({ length: 16 }, () => ({
      imageUrl: "scene", text: "Story text", heroName: "Test", verticalAlign: "bottom",
    })),
  });
  assert.equal(pages.filter(({ kind }) => kind === "blank").length, 1);
  const innerPageCount = countBookInteriorPages(pages);
  assert.equal(innerPageCount, pagination.innerPageCount);
  const pdf = await PDFDocument.load(await generatePdf({ pages }));
  assert.equal(pdf.getPageCount(), 39); // 36 interior pages, one cover spread, and two endpapers.
  const proof = await PDFDocument.load(await generatePdf({ pages: [{ kind: "review-divider", title: "Review" }, ...pages] }));
  assert.equal(proof.getPageCount(), pdf.getPageCount() + 1);

  const { createReadingPdf } = loadSource("apps/store/src/lib/readingPdf.ts");
  const readingPdf = await PDFDocument.load(await createReadingPdf(await pdf.save()));
  assert.equal(readingPdf.getPageCount(), 20); // Same cover, then 19 pairs of facing pages.
  assert.deepEqual(readingPdf.getPage(0).getSize(), pdf.getPage(0).getSize());
  for (const spread of readingPdf.getPages().slice(1)) {
    assert.equal(spread.getWidth(), pdf.getPage(1).getWidth() * 2);
    assert.equal(spread.getHeight(), pdf.getPage(1).getHeight());
  }

  const address = {
    name: "Test Buyer", address: "100 Example Street", address2: "",
    city: "San Francisco", state: "CA", zip: "94103", country: "US",
  };
  const [shipping] = await quoteCartShipping([{ id: "book", innerPageCount: pagination.innerPageCount }], {
    address, email: "buyer@example.com", phone: "",
  });
  assert.equal(shipping.lines[0].innerPageCount, innerPageCount);
  const printRequest = {
    orderId: "book", pdfUrl: "https://example.com/book.pdf", pageCount: innerPageCount,
    shipmentMethodUid: shipping.lines[0].methodUid,
    delivery: { email: "buyer@example.com", phone: null, shipping: { ...address, line1: address.address } },
  };
  await gelato.submitToGelato(printRequest);
  await assert.rejects(gelato.submitToGelato({ ...printRequest, pageCount: 35 }), /even interior page count/);
  await assert.rejects(quoteCartShipping([{ id: "book", innerPageCount: 35 }], {
    address, email: "buyer@example.com", phone: "",
  }), /even interior page count/);
  assert.deepEqual(requests, [["cover", 36], ["cover", 36], ["quote", 40], ["print", pdf.getPageCount() - 3]]);
});
