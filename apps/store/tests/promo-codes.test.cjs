const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(name) {
  const source = readFileSync(resolve(__dirname, "../src/lib", name), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function("module", "exports", "process", outputText)(module, module.exports, process);
  return module.exports;
}
const { getPromoCode } = load("promoCodes.ts");
const { payableCart, priceCart } = load("cartPricing.ts");

test("the owner code comes only from settings, and MR100 is gone", () => {
  delete process.env.OWNER_PROMO_CODE;
  assert.equal(getPromoCode("MR100"), null);
  assert.equal(getPromoCode(""), null);
  assert.equal(getPromoCode("OWNER"), null);
  process.env.OWNER_PROMO_CODE = "short";
  assert.equal(getPromoCode("short"), null, "too easy to guess");
  process.env.OWNER_PROMO_CODE = " Test-Code-1234 ";
  assert.deepEqual(getPromoCode("test-code-1234"), { code: "TEST-CODE-1234", percentOff: 100, coversShipping: true });
  assert.equal(getPromoCode("hny10").amountOffCents, 1000);
  delete process.env.OWNER_PROMO_CODE;
});

test("the owner code leaves only the minimum payment; other codes still pay shipping", () => {
  const amounts = [4798, 4499];
  const free = priceCart(amounts, { percentOff: 100 });
  const owner = payableCart(free.linePayments, [900, 400], true);
  assert.deepEqual(owner, { paid: [50, 0], shippingCharged: [0, 0], totalCents: 50 });
  const ten = priceCart(amounts, { amountOffCents: 1000 });
  const shared = payableCart(ten.linePayments, [900, 400]);
  assert.equal(shared.totalCents, 9297 - 1000 + 1300);
  assert.deepEqual(shared.shippingCharged, [900, 400]);
  assert.equal(payableCart(ten.linePayments, null).totalCents, 8297);
});
