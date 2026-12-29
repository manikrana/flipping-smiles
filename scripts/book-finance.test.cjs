const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const ts = require("typescript");

const { outputText } = ts.transpileModule(
  readFileSync(resolve(__dirname, "../apps/studio/src/lib/bookFinance.ts"), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
);
const finance = { exports: {} };
new Function("exports", outputText)(finance.exports);
const { financeMonth, financeDateRange, allocateCents, estimateStripeFee, bookMargin, monthlyOperatingEstimate } = finance.exports;

const book = { gross: 4598, fee: 163, refund: 0, print: 1900, ai: 375 };

test("finance months start at midnight Pacific across a daylight saving transition", () => {
  const now = new Date("2026-04-01T06:59:00Z");
  const march = financeMonth(undefined, now);
  assert.equal(march.month, "2026-03");
  assert.equal(march.start, "2026-03-01T08:00:00.000Z");
  assert.equal(march.end, "2026-04-01T07:00:00.000Z");
  assert.equal(financeMonth("2026-04", now).month, march.month);
});

test("cart fees and refunds are allocated without losing or duplicating cents", () => {
  const amounts = [1999, 2999, 0];
  const fee = estimateStripeFee(4998);
  assert.equal(fee, 175);
  assert.deepEqual(allocateCents(fee, amounts), [70, 105, 0]);
  assert.deepEqual(allocateCents(4998, amounts), amounts);
  assert.equal(allocateCents(5, [0, 0, 0]).reduce((sum, value) => sum + value, 0), 5);
});

test("missing print costs keep per-book contribution and monthly profit pending", () => {
  const pending = { ...book, print: null };
  assert.equal(bookMargin(pending), null);
  assert.equal(monthlyOperatingEstimate([book, pending], 500), null);
  assert.equal(bookMargin({ ...book, ai: null }), null);
});

test("operating estimate deducts actual recorded refunds, all monthly Gemini and upkeep once", () => {
  const refunded = { ...book, refund: 1025 };
  assert.equal(bookMargin(refunded), 1135);
  assert.equal(monthlyOperatingEstimate([refunded, book], 900), 145);
  assert.equal(monthlyOperatingEstimate([], 175), -3175);
});

test("custom date ranges include the through date without applying monthly overhead", () => {
  const now = new Date("2026-04-01T12:00:00Z");
  const range = financeDateRange({ period: "custom", from: "2026-03-08", to: "2026-03-08" }, now);
  assert.equal(range.start, "2026-03-08T08:00:00.000Z");
  assert.equal(range.end, "2026-03-09T07:00:00.000Z");
  assert.equal(range.isMonth, false);
  assert.equal(financeDateRange({ period: "previous" }, now).month, "2026-03");
  assert.equal(financeDateRange({ period: "custom", from: "2026-02-30", to: "2026-03-08" }, now).invalidRange, true);
});
