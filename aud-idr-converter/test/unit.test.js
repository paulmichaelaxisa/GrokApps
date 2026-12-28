#!/usr/bin/env node
"use strict";

const assert = require("assert");
const C = require("../calc.js");

const M = 12023.25; // SPEC.md worked example rate

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error("FAIL:", name);
    console.error("  ", err.message);
  }
}

// 1. SPEC.md §4.1 Screen 1 worked example (A = 1,000, f = 3% only)
test("Forward Screen 1: A$1,000 with Standard AU Bank 3% FX", () => {
  const preset = C.DEFAULT_PRESETS.find((p) => p.id === "standard-au");
  const r = C.computeForward(1000, M, preset);
  assert.strictEqual(C.formatAud(r.fees), "A$30.00");
  assert.strictEqual(C.formatAud(r.totalYouPay), "A$1,030.00");
  assert.strictEqual(C.formatIdr(r.idrReceived), "Rp 12.023.250");
  assert.strictEqual(C.formatIdrRate(r.effectiveRate), "Rp 11.673,06");
  assert.strictEqual(C.formatAud(r.extraCost), "A$30.00");
  assert.strictEqual(C.formatPct(r.extraPct * 100, 1), "3.0%");
});

// 2. SPEC.md §4.1 Screen 6 worked example (A = 1,000, f = 3%, F = 5, s = 1%, r = 21.99%, d = 30, daily simple)
test("Forward Screen 6: A$1,000 with AU Cash Advance + 1% spread", () => {
  const preset = Object.assign({}, C.DEFAULT_PRESETS.find((p) => p.id === "au-cash-advance"), {
    spreadPct: 1
  });
  const r = C.computeForward(1000, M, preset);
  assert.strictEqual(C.formatIdr(r.idrReceived), "Rp 11.903.018");
  assert.strictEqual(C.formatAud(r.pctFee), "A$30.00");
  assert.strictEqual(C.formatAud(r.fixedFeeAud), "A$5.00");
  assert.strictEqual(C.formatAud(r.fees), "A$35.00");
  assert.strictEqual(C.formatAud(r.principal), "A$1,035.00");
  assert.strictEqual(C.formatAud(r.interest), "A$18.71");
  assert.strictEqual(C.formatAud(r.totalYouPay), "A$1,053.71");
  assert.strictEqual(C.formatAud(r.valueReceived), "A$990.00");
  assert.strictEqual(C.formatAud(r.spreadCostAud), "A$10.00");
  assert.strictEqual(C.formatAud(r.extraCost), "A$63.71");
  assert.strictEqual(C.formatPct(r.extraPct * 100, 2), "6.44%");
  assert.strictEqual(C.formatIdrRate(r.effectiveRate), "Rp 11.296,33");
});

// 3. SPEC.md §4.2 Screen 3 worked example (X = 1,500,000, f = 3%, F = 5, s = 0, r = 21.99%, d = 30, daily simple)
test("Reverse Screen 3: Rp 1.500.000 with AU Cash Advance", () => {
  const preset = C.DEFAULT_PRESETS.find((p) => p.id === "au-cash-advance");
  const r = C.computeReverse(1500000, M, preset);
  assert.strictEqual(C.formatAud(r.midCost), "A$124.76");
  assert.strictEqual(C.formatAud(r.pctFee), "A$3.74");
  assert.strictEqual(C.formatAud(r.fees), "A$8.74");
  assert.strictEqual(C.formatAud(r.interest), "A$2.41");
  assert.strictEqual(C.formatAud(r.totalYouPay), "A$135.91");
  assert.strictEqual(C.formatAud(r.extraCost), "A$11.16");
  assert.strictEqual(C.formatPct(r.extraPct * 100, 1), "8.9%");
  assert.strictEqual(C.formatIdrRate(r.effectiveRate), "Rp 11.036,40");
});

// 4. SPEC.md §4.3 Monthly compound example
test("Monthly compound interest: A$1,000, 3% fee, 21.99% p.a., 3 months", () => {
  const preset = {
    feesEnabled: true,
    fxFeePct: 3,
    fixedFee: 0,
    fixedFeeCurrency: "AUD",
    spreadPct: 0,
    interestEnabled: true,
    interestRatePct: 21.99,
    interestPeriod: 3,
    interestUnit: "months",
    interestMode: "monthly"
  };
  const r = C.computeForward(1000, M, preset);
  assert.strictEqual(C.formatAud(r.interest), "A$57.67");
});

// 5. Daily simple with Months unit & Monthly compound with Days unit
test("Cross-unit interest conversions (daily/months & monthly/days)", () => {
  const dailyMonths = C.computeForward(1000, M, {
    feesEnabled: false,
    interestEnabled: true,
    interestRatePct: 12,
    interestPeriod: 6,
    interestUnit: "months",
    interestMode: "daily"
  });
  // 6 months = 6 * 365 / 12 days => 1000 * 0.12 * 0.5 = 60.00
  assert.strictEqual(C.formatAud(dailyMonths.interest), "A$60.00");

  const monthlyDays = C.computeForward(1000, M, {
    feesEnabled: false,
    interestEnabled: true,
    interestRatePct: 12,
    interestPeriod: 365,
    interestUnit: "days",
    interestMode: "monthly"
  });
  // 365 days = 12 months => 1000 * ((1.01)^12 - 1) = 126.83
  assert.strictEqual(C.formatAud(monthlyDays.interest), "A$126.83");
});

// 6. Fixed fee in IDR
test("Fixed/ATM fee entered in Rp converts to AUD via mid-market rate", () => {
  const r = C.computeForward(100, 12000, {
    feesEnabled: true,
    fxFeePct: 0,
    fixedFee: 60000,
    fixedFeeCurrency: "IDR",
    spreadPct: 0,
    interestEnabled: false
  });
  assert.strictEqual(C.formatAud(r.fixedFeeAud), "A$5.00");
  assert.strictEqual(C.formatAud(r.totalYouPay), "A$105.00");
});

// 7. Reverse with spread
test("Reverse conversion with FX spread", () => {
  const r = C.computeReverse(1200000, 12000, {
    feesEnabled: true,
    fxFeePct: 0,
    fixedFee: 0,
    fixedFeeCurrency: "AUD",
    spreadPct: 2,
    interestEnabled: false
  });
  // mid = 100, converted = 100 / 0.98 = 102.0408
  assert.strictEqual(C.formatAud(r.midCost), "A$100.00");
  assert.strictEqual(C.formatAud(r.convertedAud), "A$102.04");
  assert.strictEqual(C.formatAud(r.spreadCostAud), "A$2.04");
  assert.strictEqual(C.formatAud(r.totalYouPay), "A$102.04");
});

// 8. Compare presets ranking & ties (SPEC.md §4.4)
test("Compare presets ranks ascending, computes savings, preserves tie order", () => {
  const cmp = C.comparePresets(1000, "AUD_TO_IDR", M, C.DEFAULT_PRESETS);
  assert.strictEqual(cmp.items.length, 4);
  assert.strictEqual(cmp.cheapest.preset.id, "fee-free");
  assert.strictEqual(cmp.dearest.preset.id, "au-cash-advance");
  assert.strictEqual(C.formatAud(cmp.savings), "A$53.71");
  assert.strictEqual(C.formatAud(cmp.items[1].diffVsCheapest), "A$5.00");
  assert.strictEqual(C.formatAud(cmp.items[2].diffVsCheapest), "A$30.00");
  assert.strictEqual(C.formatAud(cmp.items[3].diffVsCheapest), "A$53.71");

  // Tie preservation
  const tied = C.comparePresets(1000, "AUD_TO_IDR", M, [
    Object.assign({}, C.DEFAULT_PRESETS[0], { id: "a", name: "First 0%" }),
    Object.assign({}, C.DEFAULT_PRESETS[0], { id: "b", name: "Second 0%" })
  ]);
  assert.strictEqual(tied.items[0].preset.id, "a");
  assert.strictEqual(tied.items[1].preset.id, "b");
  assert.strictEqual(tied.savings, 0);
});

// 9. Rounding settings (SPEC.md §5)
test("Display rounding: Rp 1.000 and AUD 5c cash rounding", () => {
  assert.strictEqual(C.formatIdr(12023250, { idrRounding: "off" }), "Rp 12.023.250");
  assert.strictEqual(C.formatIdr(12023250, { idrRounding: "1000" }), "Rp 12.023.000");
  assert.strictEqual(C.formatIdr(12023500, { idrRounding: "1000" }), "Rp 12.024.000");
  assert.strictEqual(C.formatAud(135.91, { audRounding: "1c" }), "A$135.91");
  assert.strictEqual(C.formatAud(135.91, { audRounding: "5c" }), "A$135.90");
  assert.strictEqual(C.formatAud(135.93, { audRounding: "5c" }), "A$135.95");
});

// 10. Number formatting & Unicode minus
test("Formatting uses Unicode minus U+2212 and Indonesian dot/comma grouping", () => {
  assert.strictEqual(C.formatAud(-12.5), "−A$12.50");
  assert.strictEqual(C.formatIdr(-120232), "−Rp 120.232");
  assert.strictEqual(C.formatIdrRate(12023.25), "Rp 12.023,25");
  assert.strictEqual(C.formatPct(3), "3%");
  assert.strictEqual(C.formatPct(2.5), "2.5%");
  assert.strictEqual(C.formatPct(21.99), "21.99%");
});

// 11. Input parsing (comma & dot decimal for AUD; ignore separators for IDR; reject negatives)
test("Input parsers handle AUD dot/comma, IDR grouping, and reject negatives", () => {
  assert.strictEqual(C.parseAudInput("1,000.50"), 1000.5);
  assert.strictEqual(C.parseAudInput("100,50"), 100.5);
  assert.strictEqual(C.parseAudInput("100,5"), 100.5);
  assert.strictEqual(C.parseAudInput("1,000"), 1000);
  assert.strictEqual(C.parseAudInput("-50"), null);
  assert.strictEqual(C.parseAudInput("abc"), null);

  assert.strictEqual(C.parseIdrInput("1.500.000"), 1500000);
  assert.strictEqual(C.parseIdrInput("1,500,000"), 1500000);
  assert.strictEqual(C.parseIdrInput("-1000"), null);

  assert.strictEqual(C.parseRateInput("11.850,00"), 11850);
  assert.strictEqual(C.parseRateInput("12023.25"), 12023.25);
  assert.strictEqual(C.parseRateInput("0"), null);
});

// 12. Edge cases (SPEC.md §7)
test("Edge cases: 0 amount, spread clamping, interest period 0, large fixed fee, very large numbers", () => {
  assert.strictEqual(C.computeForward(0, M, C.DEFAULT_PRESETS[0]), null);
  assert.strictEqual(C.computeReverse(0, M, C.DEFAULT_PRESETS[0]), null);
  assert.strictEqual(C.computeForward(100, 0, C.DEFAULT_PRESETS[0]), null);

  assert.strictEqual(C.clampSpreadPct(-5), 0);
  assert.strictEqual(C.clampSpreadPct(100), 99);
  assert.strictEqual(C.clampSpreadPct(150), 99);

  // Interest period 0 -> A$0.00
  const zeroPeriod = C.computeForward(1000, M, {
    feesEnabled: true,
    fxFeePct: 3,
    fixedFee: 0,
    fixedFeeCurrency: "AUD",
    spreadPct: 0,
    interestEnabled: true,
    interestRatePct: 21.99,
    interestPeriod: 0,
    interestUnit: "days",
    interestMode: "daily"
  });
  assert.strictEqual(zeroPeriod.interest, 0);

  // Fixed fee larger than small purchase
  const smallPurchase = C.computeForward(3, M, {
    feesEnabled: true,
    fxFeePct: 0,
    fixedFee: 5,
    fixedFeeCurrency: "AUD",
    spreadPct: 0,
    interestEnabled: false
  });
  assert.strictEqual(smallPurchase.fixedFeeLarge, true);
  assert.strictEqual(C.formatAud(smallPurchase.totalYouPay), "A$8.00");

  // Very large value (>= Rp 1 billion)
  const big = C.computeForward(1000000, M, C.DEFAULT_PRESETS[0]);
  assert.strictEqual(C.formatIdr(big.idrReceived), "Rp 12.023.250.000");
});

// 13. Summary text includes disclaimer
test("Summary text contains key figures and estimates disclaimer", () => {
  const preset = C.DEFAULT_PRESETS[2];
  const r = C.computeForward(1000, M, preset);
  const txt = C.buildSummaryText(r, preset, "Mid-market 1 AUD = Rp 12.023,25");
  assert.ok(txt.includes("A$1,030.00"));
  assert.ok(txt.includes("Rp 12.023.250"));
  assert.ok(txt.includes("Estimates only. Check your bank or card statement for actual charges."));
});

console.log("Unit tests: " + passed + " passed, " + failed + " failed");
if (failed > 0) process.exit(1);
