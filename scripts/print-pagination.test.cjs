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

const pagination = loadSource("packages/core/src/gelatoBook.ts");
const core = {
  ...pagination,
  ...loadSource("packages/core/src/gelatoShipping.ts", { "./gelatoBook": pagination }),
};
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

test("Christmas upgrade requires a better holiday estimate and caps the difference against the paid rate", () => {
  const standard = {
    service: "standard", methodUid: "ground", cents: 699, minDate: "2026-12-23", maxDate: "2026-12-26",
  };
  const express = {
    service: "express", methodUid: "express", cents: 1499, minDate: "2026-12-18", maxDate: "2026-12-20",
  };
  const now = new Date("2026-12-12T20:00:00Z");
  const choose = (rates, cap = 800, buffer = 2, paid = standard) =>
    core.chooseHolidayUpgrade(paid, rates, cap, now, buffer);
  assert.deepEqual(choose([standard, express]), {
    ...express, deliveryWindow: { minDate: "2026-12-20", maxDate: "2026-12-24" },
  });
  assert.equal(choose([standard, express], 799), undefined);
  assert.equal(choose([standard, express], null), undefined);
  assert.equal(choose([standard]), undefined);
  assert.equal(choose([standard, express], 800, 2, express), undefined);
  assert.equal(choose([{ ...standard, minDate: "2026-12-18", maxDate: "2026-12-20" }, express]), undefined);
  assert.equal(choose([standard, { ...express, maxDate: undefined }]), undefined);
  const laterExpress = { ...express, maxDate: "2026-12-22" };
  assert.equal(choose([standard, laterExpress]), undefined);
  assert.equal(choose([standard, laterExpress], 800, 0).deliveryWindow.maxDate, "2026-12-24");
  assert.equal(choose([standard, { ...express, maxDate: "2026-12-23" }], 800, 0), undefined);
  assert.deepEqual(core.holidayDeliveryWindow({ minDate: "2026-12-24", maxDate: "2026-12-24" }, now, 0), {
    minDate: "2026-12-24", maxDate: "2026-12-29",
  });
  assert.deepEqual(core.holidayDeliveryWindow({ minDate: "2026-12-30", maxDate: "2026-12-30" }, now, 0), {
    minDate: "2026-12-30", maxDate: "2027-01-04",
  });
  assert.equal(choose([{ ...standard, cents: 999 }, express], 799), undefined);
  assert.equal(core.chooseHolidayUpgrade(standard, [standard, express], 800, new Date("2026-12-26"), 0), undefined);
});

test("Store offers a free upgrade at the Standard price and Studio saves only an accepted upgrade", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-12T20:00:00Z").getTime() });
  for (const [name, value] of Object.entries({ GELATO_API_KEY: "test-key", GELATO_HOLIDAY_UPGRADE_MAX_CENTS: "800" })) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const address = {
    name: "Test Buyer", address: "100 Example Street", address2: "",
    city: "San Francisco", state: "CA", zip: "94103", country: "US",
  };
  const delivery = {
    email: "buyer@example.com", phone: null, shipping: { ...address, line1: address.address },
  };
  const baseMethod = { currency: "USD", minDeliveryDays: 4, maxDeliveryDays: 6 };
  let expressPrice = 14.99;
  let quoteResponseStatus = 200;
  let quoteRequests = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(new URL(url).pathname, "/v4/orders:quote");
    quoteRequests++;
    if (quoteResponseStatus !== 200) return new Response(null, { status: quoteResponseStatus });
    const body = JSON.parse(options.body);
    return Response.json({
      quotes: [{
        itemReferenceIds: [body.products[0].itemReferenceId],
        shipmentMethods: [
          { ...baseMethod, name: "Ground", shipmentMethodUid: "ground", price: 6.99, type: "normal",
            minDeliveryDate: "2026-12-24", maxDeliveryDate: "2026-12-26" },
          { ...baseMethod, name: "Express", shipmentMethodUid: "express", price: expressPrice, type: "express",
            minDeliveryDate: "2026-12-18", maxDeliveryDate: "2026-12-20" },
        ],
      }],
    });
  });
  const { quoteCartShipping } = loadSource("apps/store/src/lib/gelatoShipping.ts", { "@kitabee/core": core });
  const [standard, express] = await quoteCartShipping([{ id: "book", innerPageCount: 36 }], { address, email: delivery.email, phone: "" });
  assert.equal(standard.cents, 699);
  assert.equal(standard.upgradeLines, 1);
  assert.equal(standard.lines[0].holidayUpgradeEligible, true);
  assert.equal(express.cents, 1499);
  assert.equal(express.upgradeLines, 0);
  assert.equal(express.deliveryWindow.maxDate, "2026-12-24");
  assert.equal(standard.deliveryWindow.maxDate, "2026-12-30");

  const sent = [];
  const saves = [];
  let selected = standard.lines[0];
  let rejected = false;
  const single = async () => ({ data: {
    status: "pdf_ready", pdf_url: "pdf", pdf_page_count: 36, shipping_quote: selected,
    delivery_details_in_stripe: true,
  } });
  const { getPrintExpressQuote, sendToPrint } = loadSource("apps/studio/src/app/orders/[id]/actions.ts", {
    "@kitabee/core": core,
    "next/headers": { cookies: async () => ({ get: () => ({ value: process.env.SITE_PASSWORD }) }) },
    "@/lib/gelato": { submitToGelato: async (request) => {
      sent.push(request.shipmentMethodUid);
      if (rejected) throw new Error("Gelato did not accept");
      return { id: "gelato-book" };
    } },
    "@/lib/supabase/assets": { signAsset: async () => "https://example.com/book.pdf" },
    "@/lib/stripeDelivery": { getStripeDelivery: async () => delivery },
    "@/lib/orderFulfillment": {},
    "next/cache": { revalidatePath() {} },
    "next/server": { after() {} },
    "@/lib/supabase/server": { createServerClient: () => ({
      from(table) {
        if (table === "order_pages") {
          return { select: () => ({ eq: () => ({ order: async () => ({
            data: [{ generation_status: "done", identity_verified: true, generation_quality: "passed" }],
          }) }) }) };
        }
        if (table === "order_fulfillment_jobs") return { upsert: async () => ({}) };
        assert.equal(table, "orders");
        return {
          select: () => ({ eq: () => ({ single }) }),
          update(values) {
            saves.push(values);
            return { eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "book" } }) }) }) }) };
          },
        };
      },
    }) },
  });

  await sendToPrint("book");
  assert.equal(sent.at(-1), "express");
  assert.equal(saves.at(-1).shipping_quote.cents, 699);
  assert.equal(saves.at(-1).shipping_quote.holidayUpgrade.cents, 1499);
  assert.equal(saves.at(-1).shipping_quote.holidayUpgrade.maxDate, "2026-12-22");
  assert.equal(saves.at(-1).gelato_order_id, "gelato-book");

  expressPrice = 15;
  await sendToPrint("book");
  assert.equal(sent.at(-1), "ground");
  assert.equal(saves.at(-1).shipping_quote.holidayUpgrade, null);

  quoteResponseStatus = 503;
  t.mock.method(console, "warn", () => {});
  await sendToPrint("book");
  assert.equal(sent.at(-1), "ground");

  quoteResponseStatus = 200;
  expressPrice = 14.99;
  rejected = true;
  const saveCount = saves.length;
  await assert.rejects(sendToPrint("book"), /Gelato did not accept/);
  assert.equal(saves.length, saveCount);

  rejected = false;
  selected = express.lines[0];
  const quotesBeforeExpress = quoteRequests;
  await sendToPrint("book");
  assert.equal(quoteRequests, quotesBeforeExpress);
  assert.equal(sent.at(-1), "express");
  assert.equal(saves.at(-1).shipping_quote, undefined);

  // Manually upgrade orders that had no automatic offer at checkout.
  selected = { ...standard.lines[0], holidayUpgradeEligible: undefined };
  const { quote: manualQuote } = await getPrintExpressQuote("book");
  assert.equal(manualQuote.extraCents, 800);
  assert.equal(manualQuote.deliveryWindow.maxDate, "2026-12-22");
  const manual = { methodUid: manualQuote.methodUid, cents: manualQuote.cents };
  const submissionsBefore = sent.length;

  expressPrice = 14.98;
  assert.match((await sendToPrint("book", manual)).error, /quote changed/);
  expressPrice = 15;
  assert.match((await sendToPrint("book", manual)).error, /exceeds/);
  quoteResponseStatus = 503;
  assert.match((await sendToPrint("book", manual)).error, /fresh Express quote/);
  assert.equal(sent.length, submissionsBefore);

  quoteResponseStatus = 200;
  expressPrice = 14.99;
  await sendToPrint("book", manual);
  assert.equal(sent.at(-1), "express");
  assert.equal(saves.at(-1).shipping_quote.cents, 699);
  assert.equal(saves.at(-1).shipping_quote.expressUpgrade.cents, 1499);
  assert.equal(saves.at(-1).shipping_quote.expressUpgrade.deliveryWindow.maxDate, "2026-12-22");
});
