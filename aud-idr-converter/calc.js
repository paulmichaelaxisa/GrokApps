/* AUD <-> IDR Currency Converter — Core Math, Formatting & Presets
 * Pure, dependency-free module usable in browser (window.AudIdrCalc) and Node (CommonJS).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AudIdrCalc = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MINUS = "−";

  var DEFAULT_PRESETS = [
    {
      id: "fee-free",
      code: "FF",
      name: "Fee-Free Card",
      avatarBg: "#ECFDF5",
      avatarFg: "#047857",
      isExample: true,
      feesEnabled: true,
      fxFeePct: 0,
      fixedFee: 0,
      fixedFeeCurrency: "AUD",
      spreadPct: 0,
      interestEnabled: false,
      interestRatePct: 21.99,
      interestPeriod: 30,
      interestUnit: "days",
      interestMode: "daily"
    },
    {
      id: "multi-currency",
      code: "MC",
      name: "Multi-Currency Transfer",
      avatarBg: "#EFF6FF",
      avatarFg: "#1D4ED8",
      isExample: true,
      feesEnabled: true,
      fxFeePct: 0.5,
      fixedFee: 0,
      fixedFeeCurrency: "AUD",
      spreadPct: 0,
      interestEnabled: false,
      interestRatePct: 21.99,
      interestPeriod: 30,
      interestUnit: "days",
      interestMode: "daily"
    },
    {
      id: "standard-au",
      code: "SB",
      name: "Standard AU Bank",
      avatarBg: "#FFF7ED",
      avatarFg: "#B45309",
      isExample: true,
      feesEnabled: true,
      fxFeePct: 3,
      fixedFee: 0,
      fixedFeeCurrency: "AUD",
      spreadPct: 0,
      interestEnabled: false,
      interestRatePct: 21.99,
      interestPeriod: 30,
      interestUnit: "days",
      interestMode: "daily"
    },
    {
      id: "au-cash-advance",
      code: "CA",
      name: "AU Cash Advance",
      avatarBg: "#FEF2F2",
      avatarFg: "#B91C1C",
      isExample: true,
      feesEnabled: true,
      fxFeePct: 3,
      fixedFee: 5,
      fixedFeeCurrency: "AUD",
      spreadPct: 0,
      interestEnabled: true,
      interestRatePct: 21.99,
      interestPeriod: 30,
      interestUnit: "days",
      interestMode: "daily"
    }
  ];

  function clonePresets(list) {
    return (list || DEFAULT_PRESETS).map(function (p) {
      return Object.assign({}, p);
    });
  }

  function roundHalfUp(value) {
    if (!Number.isFinite(value)) return 0;
    return value < 0 ? -Math.floor(-value + 0.5 + 1e-12) : Math.floor(value + 0.5 + 1e-12);
  }

  function roundToDecimals(value, dp) {
    if (!Number.isFinite(value)) return 0;
    var factor = Math.pow(10, dp);
    return roundHalfUp(value * factor) / factor;
  }

  function applyAudRounding(value, audRounding) {
    if (!Number.isFinite(value)) return 0;
    if (audRounding === "5c") {
      return roundHalfUp(value * 20) / 20;
    }
    return roundToDecimals(value, 2);
  }

  function applyIdrRounding(value, idrRounding) {
    if (!Number.isFinite(value)) return 0;
    if (idrRounding === "1000") {
      return roundHalfUp(value / 1000) * 1000;
    }
    return roundHalfUp(value);
  }

  function groupThousands(intStr, sep) {
    return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  }

  function formatAud(value, opts) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    var options = opts || {};
    var rounded = options.raw ? roundToDecimals(value, 2) : applyAudRounding(value, options.audRounding || "1c");
    var neg = rounded < 0;
    var abs = Math.abs(rounded);
    var fixed = abs.toFixed(2);
    var parts = fixed.split(".");
    var intPart = groupThousands(parts[0], ",");
    return (neg ? MINUS : "") + "A$" + intPart + "." + parts[1];
  }

  function formatIdr(value, opts) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    var options = opts || {};
    var rounded = options.raw ? roundHalfUp(value) : applyIdrRounding(value, options.idrRounding || "off");
    var neg = rounded < 0;
    var abs = Math.abs(rounded);
    var intStr = Math.round(abs).toFixed(0);
    return (neg ? MINUS : "") + "Rp " + groupThousands(intStr, ".");
  }

  function formatIdrRate(value) {
    if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return "—";
    var rounded = roundToDecimals(value, 2);
    var fixed = Math.abs(rounded).toFixed(2);
    var parts = fixed.split(".");
    return "Rp " + groupThousands(parts[0], ".") + "," + parts[1];
  }

  function formatPct(value, dp) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    if (typeof dp === "number") {
      return roundToDecimals(value, dp).toFixed(dp) + "%";
    }
    var r = roundToDecimals(value, 2);
    var s = r.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
    return s + "%";
  }

  /**
   * Parse AUD input: accepts both '.' and ',' as decimal separator.
   * Rejects negative signs; returns null for empty or invalid.
   */
  function parseAudInput(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim().replace(/^A\$/i, "").replace(/\s+/g, "");
    if (!s) return null;
    if (s.indexOf("-") !== -1 || s.indexOf(MINUS) !== -1) return null;
    // Strip currency symbols; allow only digits, comma, dot
    if (!/^[0-9.,]+$/.test(s)) return null;

    var dots = (s.match(/\./g) || []).length;
    var commas = (s.match(/,/g) || []).length;

    if (dots > 0 && commas > 0) {
      // Both present: whichever is last is decimal separator
      if (s.lastIndexOf(".") > s.lastIndexOf(",")) {
        s = s.replace(/,/g, "");
      } else {
        s = s.replace(/\./g, "").replace(",", ".");
      }
    } else if (commas === 1 && dots === 0) {
      // Single comma: if followed by 1 or 2 digits (e.g. 100,5 or 100,50), treat as decimal;
      // if followed by 3 digits (e.g. 1,000), treat as thousands separator.
      var afterComma = s.split(",")[1];
      if (afterComma.length <= 2) {
        s = s.replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (commas > 1 && dots === 0) {
      s = s.replace(/,/g, "");
    } else if (dots > 1) {
      return null;
    }

    var n = Number(s);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  }

  /**
   * Parse IDR input: ignores '.' and ',' and spaces as grouping separators.
   * Rejects negative signs.
   */
  function parseIdrInput(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim().replace(/^Rp\s*/i, "");
    if (!s) return null;
    if (s.indexOf("-") !== -1 || s.indexOf(MINUS) !== -1) return null;
    if (!/^[0-9.,\s]+$/.test(s)) return null;
    var digits = s.replace(/[.,\s]/g, "");
    if (!digits) return null;
    var n = Number(digits);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  }

  /**
   * Parse an IDR exchange rate (allows comma or dot decimals, e.g. "11.850,00" or "11850.25").
   */
  function parseRateInput(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim().replace(/^Rp\s*/i, "").replace(/\s+/g, "");
    if (!s) return null;
    if (s.indexOf("-") !== -1 || s.indexOf(MINUS) !== -1) return null;
    if (!/^[0-9.,]+$/.test(s)) return null;

    var dots = (s.match(/\./g) || []).length;
    var commas = (s.match(/,/g) || []).length;
    if (dots > 0 && commas > 0) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
        // Indonesian format: 11.850,00
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        // English format: 11,850.00
        s = s.replace(/,/g, "");
      }
    } else if (commas === 1 && dots === 0) {
      var after = s.split(",")[1];
      if (after.length <= 2) {
        s = s.replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (dots === 1 && commas === 0) {
      // Could be 11.850 (thousands) or 11850.25 (decimal)
      var parts = s.split(".");
      if (parts[1].length === 3 && parts[0].length <= 2) {
        s = parts[0] + parts[1];
      }
    } else if (dots > 1) {
      s = s.replace(/\./g, "");
    } else if (commas > 1) {
      s = s.replace(/,/g, "");
    }

    var n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  function clampSpreadPct(spreadPct) {
    var v = Number(spreadPct);
    if (!Number.isFinite(v) || v < 0) return 0;
    if (v > 99) return 99;
    return v;
  }

  function computeInterest(principal, preset) {
    if (!preset.interestEnabled || principal <= 0) {
      return { amount: 0, days: 0, months: 0, mode: "off", caption: "Off" };
    }
    var aprPct = Math.max(0, Number(preset.interestRatePct) || 0);
    var r = aprPct / 100;
    var period = Math.max(0, Number(preset.interestPeriod) || 0);
    var unit = preset.interestUnit === "months" ? "months" : "days";
    var mode = preset.interestMode === "monthly" ? "monthly" : "daily";

    if (period === 0 || r === 0) {
      return {
        amount: 0,
        days: unit === "days" ? 0 : 0,
        months: unit === "months" ? 0 : 0,
        mode: mode,
        caption: formatPct(aprPct) + " p.a. · 0 " + unit
      };
    }

    var days = unit === "days" ? period : period * (365 / 12);
    var months = unit === "months" ? period : period / (365 / 12);
    var interest = 0;

    if (mode === "daily") {
      interest = principal * r * days / 365;
    } else {
      interest = principal * (Math.pow(1 + r / 12, months) - 1);
    }

    var periodLabel = period + " " + (period === 1 ? (unit === "days" ? "day" : "month") : unit);
    var modeLabel = mode === "daily" ? "daily simple" : "monthly compound";

    return {
      amount: interest,
      days: days,
      months: months,
      mode: mode,
      caption: formatPct(aprPct) + " p.a. · " + periodLabel + " · " + modeLabel
    };
  }

  function normalizeConfig(preset) {
    var feesOn = preset.feesEnabled !== false;
    var fxFeePct = feesOn ? Math.max(0, Number(preset.fxFeePct) || 0) : 0;
    var fixedFee = feesOn ? Math.max(0, Number(preset.fixedFee) || 0) : 0;
    var fixedFeeCurrency = preset.fixedFeeCurrency === "IDR" ? "IDR" : "AUD";
    var spreadPct = feesOn ? clampSpreadPct(preset.spreadPct || 0) : 0;
    return {
      feesEnabled: feesOn,
      fxFeePct: fxFeePct,
      fixedFee: fixedFee,
      fixedFeeCurrency: fixedFeeCurrency,
      spreadPct: spreadPct,
      interestEnabled: !!preset.interestEnabled,
      interestRatePct: Math.max(0, Number(preset.interestRatePct) || 0),
      interestPeriod: Math.max(0, Number(preset.interestPeriod) || 0),
      interestUnit: preset.interestUnit === "months" ? "months" : "days",
      interestMode: preset.interestMode === "monthly" ? "monthly" : "daily"
    };
  }

  /**
   * Forward conversion: AUD -> IDR ("You send" A AUD).
   * Exact implementation of SPEC.md §4.1.
   */
  function computeForward(amountAud, midRate, preset) {
    var M = Number(midRate);
    var A = Number(amountAud);
    if (!Number.isFinite(M) || M <= 0 || !Number.isFinite(A) || A <= 0) {
      return null;
    }

    var cfg = normalizeConfig(preset || {});
    var f = cfg.fxFeePct / 100;
    var s = cfg.spreadPct / 100;
    var F = cfg.fixedFeeCurrency === "IDR" ? cfg.fixedFee / M : cfg.fixedFee;

    var bankRate = M * (1 - s);
    var idrReceived = A * M * (1 - s);
    var pctFee = A * f;
    var fees = pctFee + F;
    var principal = A + fees;
    var intRes = computeInterest(principal, cfg);
    var interest = intRes.amount;
    var totalYouPay = principal + interest;
    var midValueIdr = A * M;
    var valueReceived = idrReceived / M; // A * (1 - s)
    var spreadCostAud = A - valueReceived;
    var spreadCostIdr = midValueIdr - idrReceived;
    var extraCost = totalYouPay - valueReceived;
    var extraPct = valueReceived > 0 ? extraCost / valueReceived : 0;
    var effectiveRate = totalYouPay > 0 ? idrReceived / totalYouPay : 0;

    return {
      direction: "AUD_TO_IDR",
      amountAud: A,
      midRate: M,
      bankRate: bankRate,
      idrReceived: idrReceived,
      midValueIdr: midValueIdr,
      pctFee: pctFee,
      fixedFeeAud: F,
      fixedFeeRaw: cfg.fixedFee,
      fixedFeeCurrency: cfg.fixedFeeCurrency,
      fees: fees,
      spreadPct: cfg.spreadPct,
      spreadCostAud: spreadCostAud,
      spreadCostIdr: spreadCostIdr,
      principal: principal,
      interest: interest,
      interestIdr: interest * M,
      interestMeta: intRes,
      totalYouPay: totalYouPay,
      valueReceived: valueReceived,
      extraCost: extraCost,
      extraCostIdr: extraCost * M,
      extraPct: extraPct,
      effectiveRate: effectiveRate,
      fixedFeeLarge: F > 0 && F > A,
      cfg: cfg
    };
  }

  /**
   * Reverse conversion: IDR -> AUD ("Price in Indonesia" X IDR).
   * Exact implementation of SPEC.md §4.2.
   */
  function computeReverse(amountIdr, midRate, preset) {
    var M = Number(midRate);
    var X = Number(amountIdr);
    if (!Number.isFinite(M) || M <= 0 || !Number.isFinite(X) || X <= 0) {
      return null;
    }

    var cfg = normalizeConfig(preset || {});
    var f = cfg.fxFeePct / 100;
    var s = cfg.spreadPct / 100;
    var F = cfg.fixedFeeCurrency === "IDR" ? cfg.fixedFee / M : cfg.fixedFee;

    var bankRate = M * (1 - s);
    var midCost = X / M;
    var converted = X / (M * (1 - s));
    var spreadCostAud = converted - midCost;
    var pctFee = converted * f;
    var fees = pctFee + F;
    var principal = converted + fees;
    var intRes = computeInterest(principal, cfg);
    var interest = intRes.amount;
    var totalYouPay = principal + interest;
    var extraCost = totalYouPay - midCost;
    var extraPct = midCost > 0 ? extraCost / midCost : 0;
    var effectiveRate = totalYouPay > 0 ? X / totalYouPay : 0;

    return {
      direction: "IDR_TO_AUD",
      amountIdr: X,
      midRate: M,
      bankRate: bankRate,
      midCost: midCost,
      convertedAud: converted,
      spreadPct: cfg.spreadPct,
      spreadCostAud: spreadCostAud,
      spreadCostIdr: spreadCostAud * M,
      pctFee: pctFee,
      fixedFeeAud: F,
      fixedFeeRaw: cfg.fixedFee,
      fixedFeeCurrency: cfg.fixedFeeCurrency,
      fees: fees,
      principal: principal,
      interest: interest,
      interestIdr: interest * M,
      interestMeta: intRes,
      totalYouPay: totalYouPay,
      extraCost: extraCost,
      extraCostIdr: extraCost * M,
      extraPct: extraPct,
      effectiveRate: effectiveRate,
      fixedFeeLarge: F > 0 && F > converted,
      cfg: cfg
    };
  }

  /**
   * Compare all presets for the given amount & direction.
   * Per SPEC.md §4.4: sort ascending by totalYouPay, preserve list order on ties.
   */
  function comparePresets(amount, direction, midRate, presets) {
    if (!presets || !presets.length || !Number.isFinite(midRate) || midRate <= 0 || !Number.isFinite(amount) || amount <= 0) {
      return null;
    }

    var rows = presets.map(function (preset, index) {
      var res = direction === "IDR_TO_AUD"
        ? computeReverse(amount, midRate, preset)
        : computeForward(amount, midRate, preset);
      return {
        preset: preset,
        originalIndex: index,
        result: res,
        totalYouPay: res ? res.totalYouPay : Infinity,
        feesAndInterest: res ? (res.fees + res.interest) : 0,
        effectiveRate: res ? res.effectiveRate : 0
      };
    });

    rows.sort(function (a, b) {
      if (Math.abs(a.totalYouPay - b.totalYouPay) < 1e-9) {
        return a.originalIndex - b.originalIndex;
      }
      return a.totalYouPay - b.totalYouPay;
    });

    var best = rows[0].totalYouPay;
    var worst = rows[rows.length - 1].totalYouPay;
    var maxDiff = worst - best;

    var items = rows.map(function (row, idx) {
      var diff = row.totalYouPay - best;
      var barPct = idx === 0
        ? 4
        : (maxDiff > 1e-9 ? Math.max(8, (diff / maxDiff) * 100) : 4);
      return Object.assign({}, row, {
        rank: idx + 1,
        isCheapest: idx === 0,
        diffVsCheapest: diff,
        barPct: barPct
      });
    });

    return {
      items: items,
      cheapest: items[0],
      dearest: items[items.length - 1],
      savings: Math.max(0, maxDiff)
    };
  }

  function describePresetShort(preset) {
    var parts = [];
    var feesOn = preset.feesEnabled !== false;
    var fx = feesOn ? Number(preset.fxFeePct) || 0 : 0;
    var flat = feesOn ? Number(preset.fixedFee) || 0 : 0;
    var spread = feesOn ? clampSpreadPct(preset.spreadPct || 0) : 0;

    if (!feesOn || (fx === 0 && flat === 0 && spread === 0)) {
      parts.push("0% FX fee");
    } else {
      var feeStr = formatPct(fx) + " FX";
      if (flat > 0) {
        feeStr += " + " + (preset.fixedFeeCurrency === "IDR"
          ? formatIdr(flat, { raw: true })
          : formatAud(flat, { raw: true }).replace(/\.00$/, ""));
      }
      parts.push(feeStr);
      if (spread > 0) {
        parts.push(formatPct(spread) + " spread");
      }
    }

    if (preset.interestEnabled) {
      var unit = preset.interestUnit === "months" ? "months" : "days";
      parts.push(formatPct(preset.interestRatePct) + " p.a. · " + preset.interestPeriod + " " + unit);
    } else {
      parts.push("no interest");
    }

    if (preset.isExample) {
      parts.push("example preset");
    }
    return parts.join(" · ");
  }

  function buildSummaryText(res, preset, rateLabel, rounding) {
    if (!res) return "";
    var rOpts = rounding || { audRounding: "1c", idrRounding: "off" };
    var lines = [];
    if (res.direction === "AUD_TO_IDR") {
      lines.push("AUD → IDR Cost Breakdown (" + preset.name + ")");
      lines.push("You send: " + formatAud(res.amountAud, rOpts));
      lines.push("Recipient gets: " + formatIdr(res.idrReceived, rOpts));
      lines.push("Rate: " + rateLabel);
      lines.push("Mid-market base: " + formatIdr(res.midValueIdr, rOpts) + " (" + formatAud(res.amountAud, rOpts) + ")");
      if (res.spreadPct > 0) {
        lines.push("FX spread (" + formatPct(res.spreadPct, 2) + "): " + MINUS + formatIdr(res.spreadCostIdr, rOpts) + " (costs " + formatAud(res.spreadCostAud, rOpts) + ")");
      }
      lines.push("Bank fee (" + formatPct(res.cfg.fxFeePct) + "): " + formatAud(res.pctFee, rOpts));
      if (res.fixedFeeAud > 0) {
        lines.push("Flat / ATM fee: " + formatAud(res.fixedFeeAud, rOpts));
      }
      if (res.interest > 0) {
        lines.push("Interest (" + res.interestMeta.caption + "): " + formatAud(res.interest, rOpts));
      }
      lines.push("Total extra cost: " + formatAud(res.extraCost, rOpts) + " (" + formatPct(res.extraPct * 100, 2) + " over mid-market)");
      lines.push("Total you pay: " + formatAud(res.totalYouPay, rOpts));
      lines.push("Effective rate: 1 AUD = " + formatIdrRate(res.effectiveRate));
    } else {
      lines.push("IDR → AUD Price Check (" + preset.name + ")");
      lines.push("Price in Indonesia: " + formatIdr(res.amountIdr, rOpts));
      lines.push("True cost to you: " + formatAud(res.totalYouPay, rOpts));
      lines.push("Rate: " + rateLabel);
      lines.push("Mid-market cost: " + formatAud(res.midCost, rOpts));
      if (res.spreadPct > 0) {
        lines.push("FX spread (" + formatPct(res.spreadPct, 2) + "): " + formatAud(res.spreadCostAud, rOpts));
      }
      lines.push("Bank fee (" + formatPct(res.cfg.fxFeePct) + "): " + formatAud(res.pctFee, rOpts));
      if (res.fixedFeeAud > 0) {
        lines.push("Flat / ATM fee: " + formatAud(res.fixedFeeAud, rOpts));
      }
      if (res.interest > 0) {
        lines.push("Interest (" + res.interestMeta.caption + "): " + formatAud(res.interest, rOpts));
      }
      lines.push("Total extra cost: " + formatAud(res.extraCost, rOpts) + " (" + formatPct(res.extraPct * 100, 2) + " over mid-market)");
      lines.push("Total you pay: " + formatAud(res.totalYouPay, rOpts));
      lines.push("Effective rate: 1 AUD = " + formatIdrRate(res.effectiveRate));
    }
    lines.push("Estimates only. Check your bank or card statement for actual charges.");
    return lines.join("\n");
  }

  return {
    MINUS: MINUS,
    DEFAULT_PRESETS: DEFAULT_PRESETS,
    clonePresets: clonePresets,
    roundHalfUp: roundHalfUp,
    applyAudRounding: applyAudRounding,
    applyIdrRounding: applyIdrRounding,
    formatAud: formatAud,
    formatIdr: formatIdr,
    formatIdrRate: formatIdrRate,
    formatPct: formatPct,
    parseAudInput: parseAudInput,
    parseIdrInput: parseIdrInput,
    parseRateInput: parseRateInput,
    clampSpreadPct: clampSpreadPct,
    computeInterest: computeInterest,
    computeForward: computeForward,
    computeReverse: computeReverse,
    comparePresets: comparePresets,
    describePresetShort: describePresetShort,
    buildSummaryText: buildSummaryText
  };
});
