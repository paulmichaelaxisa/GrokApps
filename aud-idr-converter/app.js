/* AUD <-> IDR Currency Converter — Interactive Phone-First App */
(function () {
  "use strict";

  var C = window.AudIdrCalc;
  var STORAGE_KEY = "aud_idr_converter_v1";
  var STALE_MS = 24 * 60 * 60 * 1000;

  var ICONS = {
    swap: '<path d="M4 8h15"/><path d="m15.5 4.5 3.5 3.5-3.5 3.5"/><path d="M20 16H5"/><path d="m8.5 12.5-3.5 3.5 3.5 3.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    chev: '<path d="m9 18 6-6-6-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    offline: '<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".7" fill="currentColor"/><path d="m3 3 18 18"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    tConv: '<path d="M4 7h13l-3-3"/><path d="M20 17H7l3 3"/>',
    tFees: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M7 15h4"/>',
    tCmp: '<path d="M6 20V10"/><path d="M12 20V4"/><path d="M18 20v-7"/>',
    tSet: '<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h4"/><path d="M12 17h8"/><circle cx="10" cy="17" r="2"/>'
  };

  function icon(name, size, sw) {
    return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDateShort(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
  }

  function makeInitials(name) {
    var words = String(name || "PR").trim().split(/\s+/);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(name || "PR").slice(0, 2).toUpperCase();
  }

  function defaultState() {
    return {
      screen: "convert", // convert | fees | compare | settings | breakdown
      prevScreen: "convert",
      direction: "AUD_TO_IDR", // AUD_TO_IDR | IDR_TO_AUD
      audAmount: 1000,
      idrAmount: 1500000,
      amountRaw: null, // non-null while user is typing
      presets: C.clonePresets(),
      activePresetId: "standard-au",
      editingPresetId: null,
      editingDraft: null,
      isNewPreset: false,
      pickerOpen: false,
      manualEnabled: false,
      manualRate: null,
      manualInputRaw: "",
      liveRate: null,
      liveAt: null,
      cachedRate: null,
      cachedAt: null,
      rateStatus: "loading", // loading | live | offline | empty
      idrRounding: "off", // off | 1000
      audRounding: "1c", // 1c | 5c
      focusManualNext: false
    };
  }

  var state = defaultState();
  var toastTimer = null;

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (Array.isArray(saved.presets) && saved.presets.length > 0) {
        state.presets = saved.presets;
      }
      if (saved.activePresetId && findPreset(saved.activePresetId)) {
        state.activePresetId = saved.activePresetId;
      }
      if (saved.direction === "IDR_TO_AUD" || saved.direction === "AUD_TO_IDR") {
        state.direction = saved.direction;
      }
      if (typeof saved.audAmount === "number" && saved.audAmount >= 0) {
        state.audAmount = saved.audAmount;
      }
      if (typeof saved.idrAmount === "number" && saved.idrAmount >= 0) {
        state.idrAmount = saved.idrAmount;
      }
      state.manualEnabled = !!saved.manualEnabled;
      if (typeof saved.manualRate === "number" && saved.manualRate > 0) {
        state.manualRate = saved.manualRate;
        state.manualInputRaw = C.formatIdrRate(saved.manualRate);
      }
      if (typeof saved.cachedRate === "number" && saved.cachedRate > 0) {
        state.cachedRate = saved.cachedRate;
        state.cachedAt = saved.cachedAt || Date.now();
        state.rateStatus = "offline";
      }
      if (saved.idrRounding === "off" || saved.idrRounding === "1000") {
        state.idrRounding = saved.idrRounding;
      }
      if (saved.audRounding === "1c" || saved.audRounding === "5c") {
        state.audRounding = saved.audRounding;
      }
    } catch (e) {
      // ignore corrupted storage
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        presets: state.presets,
        activePresetId: state.activePresetId,
        direction: state.direction,
        audAmount: state.audAmount,
        idrAmount: state.idrAmount,
        manualEnabled: state.manualEnabled,
        manualRate: state.manualRate,
        cachedRate: state.cachedRate,
        cachedAt: state.cachedAt,
        idrRounding: state.idrRounding,
        audRounding: state.audRounding
      }));
    } catch (e) {
      // ignore quota errors
    }
  }

  function findPreset(id) {
    for (var i = 0; i < state.presets.length; i++) {
      if (state.presets[i].id === id) return state.presets[i];
    }
    return null;
  }

  function getActivePreset() {
    var p = findPreset(state.activePresetId);
    if (!p) {
      p = findPreset("fee-free") || state.presets[0] || C.DEFAULT_PRESETS[0];
      state.activePresetId = p.id;
    }
    return p;
  }

  /**
   * Priority per SPEC.md §6:
   * manual override (if on & valid) -> live mid-market -> cached last live rate -> null
   */
  function getEffectiveRateInfo() {
    if (state.manualEnabled && Number.isFinite(state.manualRate) && state.manualRate > 0) {
      return {
        rate: state.manualRate,
        mode: "manual",
        dateLabel: "Manual",
        stale: false
      };
    }
    if (Number.isFinite(state.liveRate) && state.liveRate > 0) {
      return {
        rate: state.liveRate,
        mode: "live",
        dateLabel: formatDateShort(state.liveAt),
        stale: false
      };
    }
    if (Number.isFinite(state.cachedRate) && state.cachedRate > 0) {
      var age = state.cachedAt ? (Date.now() - state.cachedAt) : 0;
      return {
        rate: state.cachedRate,
        mode: "offline",
        dateLabel: formatDateShort(state.cachedAt),
        stale: age > STALE_MS
      };
    }
    return {
      rate: null,
      mode: "empty",
      dateLabel: "",
      stale: false
    };
  }

  function getRounding() {
    return {
      audRounding: state.audRounding,
      idrRounding: state.idrRounding
    };
  }

  function getCurrentAmount() {
    return state.direction === "AUD_TO_IDR" ? state.audAmount : state.idrAmount;
  }

  function getCurrentResult() {
    var rateInfo = getEffectiveRateInfo();
    if (!rateInfo.rate) return null;
    var preset = getActivePreset();
    if (state.direction === "AUD_TO_IDR") {
      return C.computeForward(state.audAmount, rateInfo.rate, preset);
    }
    return C.computeReverse(state.idrAmount, rateInfo.rate, preset);
  }

  function showToast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("show");
    }, 2000);
  }

  async function fetchLiveRate(silent) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      state.rateStatus = state.cachedRate ? "offline" : "empty";
      render();
      if (!silent) showToast("Offline — using cached rate");
      return false;
    }

    var endpoints = [
      {
        url: "https://open.er-api.com/v6/latest/AUD",
        extract: function (data) {
          return data && data.rates && Number(data.rates.IDR);
        }
      },
      {
        url: "https://api.frankfurter.app/latest?from=AUD&to=IDR",
        extract: function (data) {
          return data && data.rates && Number(data.rates.IDR);
        }
      }
    ];

    for (var i = 0; i < endpoints.length; i++) {
      try {
        var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 6500) : null;
        var resp = await fetch(endpoints[i].url, controller ? { signal: controller.signal } : undefined);
        if (timer) clearTimeout(timer);
        if (!resp.ok) continue;
        var data = await resp.json();
        var rate = endpoints[i].extract(data);
        if (Number.isFinite(rate) && rate > 0) {
          var now = Date.now();
          state.liveRate = rate;
          state.liveAt = now;
          state.cachedRate = rate;
          state.cachedAt = now;
          state.rateStatus = "live";
          saveState();
          render();
          if (!silent) showToast("Rate updated");
          return true;
        }
      } catch (err) {
        // try next endpoint
      }
    }

    state.rateStatus = state.cachedRate ? "offline" : "empty";
    render();
    if (!silent) showToast(state.cachedRate ? "Offline — using cached rate" : "Could not load live rate");
    return false;
  }

  /* Auto-shrink: start at 36px (or 34px), step down by 1px to min 22px until text fits */
  function autoShrinkElement(el, startPx) {
    if (!el) return;
    var parent = el.parentElement;
    if (!parent) return;
    var maxW = parent.clientWidth;
    if (maxW <= 0) return;

    var size = startPx || 36;
    el.style.fontSize = size + "px";

    if (el.tagName === "INPUT") {
      // Measure text width using a hidden canvas or span
      var val = el.value || el.placeholder || "";
      var measurer = document.getElementById("amt-measurer");
      if (!measurer) {
        measurer = document.createElement("span");
        measurer.id = "amt-measurer";
        measurer.style.cssText = "position:fixed;left:-9999px;top:-9999px;visibility:hidden;white-space:nowrap;font-weight:700;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;";
        document.body.appendChild(measurer);
      }
      measurer.textContent = val;
      while (size > 22) {
        measurer.style.fontSize = size + "px";
        if (measurer.offsetWidth <= maxW - 4) break;
        size -= 1;
      }
      el.style.fontSize = size + "px";
    } else {
      while (size > 22 && el.scrollWidth > maxW) {
        size -= 1;
        el.style.fontSize = size + "px";
      }
    }
  }

  function applyAutoShrink() {
    var start = state.direction === "IDR_TO_AUD" ? 34 : 36;
    autoShrinkElement(document.getElementById("amount-input"), start);
    autoShrinkElement(document.getElementById("result-amt"), start);
  }

  function openFeesEditor(presetId, isNew) {
    state.prevScreen = state.screen;
    state.isNewPreset = !!isNew;
    if (isNew) {
      state.editingPresetId = null;
      state.editingDraft = {
        id: "custom-" + Date.now(),
        code: "PR",
        name: "My Card",
        avatarBg: "#EEF2FF",
        avatarFg: "#4338CA",
        isExample: false,
        feesEnabled: true,
        fxFeePct: 3,
        fixedFee: 0,
        fixedFeeCurrency: "AUD",
        spreadPct: 0,
        interestEnabled: false,
        interestRatePct: 21.99,
        interestPeriod: 30,
        interestUnit: "days",
        interestMode: "daily",
        fxCustomMode: false,
        intCustomMode: false
      };
    } else {
      var target = findPreset(presetId) || getActivePreset();
      state.editingPresetId = target.id;
      var draft = Object.assign({}, target);
      draft.fxCustomMode = [0, 2.5, 3, 3.5].indexOf(Number(draft.fxFeePct)) === -1;
      draft.intCustomMode = [20.99, 21.99].indexOf(Number(draft.interestRatePct)) === -1;
      state.editingDraft = draft;
    }
    state.screen = "fees";
    render();
  }

  function renderTabBar(activeTab) {
    var tabs = [
      { id: "convert", label: "Convert", ic: "tConv" },
      { id: "fees", label: "Fees", ic: "tFees" },
      { id: "compare", label: "Compare", ic: "tCmp" },
      { id: "settings", label: "Settings", ic: "tSet" }
    ];
    return '<nav class="tabbar" aria-label="Main navigation">' + tabs.map(function (t) {
      var on = t.id === activeTab;
      return '<button type="button" class="' + (on ? "on" : "") + '" data-tab="' + t.id + '" aria-current="' + (on ? "page" : "false") + '">' +
        icon(t.ic, 23, 1.9) + '<span>' + t.label + '</span></button>';
    }).join("") + '</nav>';
  }

  function renderRateBar(rateInfo) {
    if (rateInfo.mode === "manual") {
      return '<div class="rate-bar">' +
        '<span class="pill manual" data-testid="rate-pill"><span class="dot amber"></span>Manual rate 1 AUD = ' + esc(C.formatIdrRate(rateInfo.rate)) + '</span>' +
        '<button type="button" class="link-btn" data-action="use-live-rate">Use live rate</button>' +
        '</div>';
    }
    if (rateInfo.mode === "live") {
      return '<div class="rate-bar">' +
        '<button type="button" class="rate-pill-btn" data-action="refresh-rate" title="Tap to refresh live rate">' +
        '<span class="pill live" data-testid="rate-pill"><span class="dot"></span>Mid-market 1 AUD = ' + esc(C.formatIdrRate(rateInfo.rate)) + '</span>' +
        '</button>' +
        '<span class="rate-meta">' + esc(rateInfo.dateLabel) + '</span>' +
        '</div>';
    }
    if (rateInfo.mode === "offline") {
      return '<div class="rate-bar">' +
        '<button type="button" class="rate-pill-btn" data-action="refresh-rate" title="Tap to retry live rate">' +
        '<span class="pill offline" data-testid="rate-pill"><span class="dot amber"></span>Offline · cached rate · ' + esc(rateInfo.dateLabel) + '</span>' +
        '</button>' +
        '</div>' +
        (rateInfo.stale ? '<div class="stale-banner" data-testid="stale-note">Rate may be out of date</div>' : '');
    }
    return '<div class="rate-bar">' +
      '<button type="button" class="pill offline" data-action="enter-rate" data-testid="rate-pill">Enter a rate</button>' +
      '<span class="rate-meta">No live rate yet</span>' +
      '</div>';
  }

  /* ==================== SCREEN 1 & 3: CONVERT ==================== */
  function renderConvertScreen() {
    var isFwd = state.direction === "AUD_TO_IDR";
    var rateInfo = getEffectiveRateInfo();
    var preset = getActivePreset();
    var rOpts = getRounding();
    var res = getCurrentResult();

    var chips = isFwd
      ? [
          { val: 100, label: "A$100" },
          { val: 500, label: "A$500" },
          { val: 1000, label: "A$1,000" },
          { val: 5000, label: "A$5,000" }
        ]
      : [
          { val: 100000, label: "Rp 100.000" },
          { val: 500000, label: "Rp 500.000" },
          { val: 1500000, label: "Rp 1.500.000" },
          { val: 5000000, label: "Rp 5.000.000" }
        ];

    var currentVal = getCurrentAmount();
    var displayInput = state.amountRaw !== null
      ? state.amountRaw
      : (currentVal > 0
          ? (isFwd ? C.formatAud(currentVal, { raw: true }) : C.formatIdr(currentVal, { raw: true }))
          : "");

    var resultText = "—";
    if (res) {
      resultText = isFwd
        ? C.formatIdr(res.idrReceived, rOpts)
        : C.formatAud(res.totalYouPay, rOpts);
    }

    var trueCostHtml = renderTrueCostBody(res, preset, rateInfo, rOpts, isFwd);

    return '<header class="hd">' +
      '<div><h1>' + (isFwd ? 'AUD ⇄ IDR' : 'IDR ⇄ AUD') + '</h1>' +
      '<div class="sub">' + (isFwd ? 'Currency converter' : 'Price check · reverse direction') + '</div></div>' +
      '<button type="button" class="iconbtn" data-tab="settings" aria-label="Settings">' + icon("gear", 20) + '</button>' +
      '</header>' +
      '<main class="content">' +
      renderRateBar(rateInfo) +
      '<div class="conv" id="conv-cards">' +
        '<div class="card amtcard">' +
          '<div class="top"><span class="lbl">' + (isFwd ? 'You send' : 'Price in Indonesia') + '</span>' +
          '<span class="hint">' + (isFwd ? 'Australian dollars' : 'Indonesian rupiah') + '</span></div>' +
          '<div class="big">' +
            '<div class="amt-wrap">' +
              '<input id="amount-input" class="amt-input" type="text" inputmode="' + (isFwd ? 'decimal' : 'numeric') + '" autocomplete="off" spellcheck="false" ' +
              'aria-label="' + (isFwd ? 'Amount in Australian dollars' : 'Price in Indonesian rupiah') + '" ' +
              'placeholder="' + (isFwd ? 'A$0.00' : 'Rp 0') + '" value="' + esc(displayInput) + '" />' +
            '</div>' +
            '<span class="ccy"><span class="flag ' + (isFwd ? 'au' : 'id') + '">' + (isFwd ? 'AU' : 'ID') + '</span>' + (isFwd ? 'AUD' : 'IDR') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="conv-gap"></div>' +
        '<div class="card amtcard ' + (isFwd ? 'em-border' : 'am-border') + '">' +
          '<div class="top"><span class="lbl">' + (isFwd ? 'Recipient gets' : 'True cost to you') + '</span>' +
          '<span class="hint">' + (isFwd ? 'at bank rate' : 'incl. fees &amp; interest') + '</span></div>' +
          '<div class="big">' +
            '<div class="amt-wrap"><span id="result-amt" class="amt ' + (isFwd ? 'em' : 'am') + '">' + esc(resultText) + '</span></div>' +
            '<span class="ccy"><span class="flag ' + (isFwd ? 'id' : 'au') + '">' + (isFwd ? 'ID' : 'AU') + '</span>' + (isFwd ? 'IDR' : 'AUD') + '</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="swap" data-action="swap" aria-label="Swap direction">' + icon("swap", 22, 2.1) + '</button>' +
      '</div>' +
      '<div class="chips' + (isFwd ? '' : ' idr-chips') + '" role="group" aria-label="Quick amounts">' +
        chips.map(function (c) {
          var on = Math.abs(currentVal - c.val) < 1e-6;
          return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-chip="' + c.val + '">' + esc(c.label) + '</button>';
        }).join("") +
      '</div>' +
      '<button type="button" class="card row preset-bar" data-action="open-picker">' +
        '<div class="preset-bar-left"><span class="pill fee">Preset</span>' +
          '<div class="preset-bar-text"><div class="preset-bar-name">' + esc(preset.name) + '</div>' +
          '<div class="preset-bar-sub">' + esc(C.describePresetShort(preset)) + '</div></div>' +
        '</div>' +
        '<span style="color:var(--faint)">' + icon("chev", 18) + '</span>' +
      '</button>' +
      '<section class="card tc" id="true-cost-card">' + trueCostHtml + '</section>' +
      '</main>' +
      renderTabBar("convert") +
      (state.pickerOpen ? renderPresetPickerSheet() : '');
  }

  function renderTrueCostBody(res, preset, rateInfo, rOpts, isFwd) {
    var head = '<div class="h"><b>True cost</b>' +
      '<button type="button" class="link-btn" data-action="open-breakdown" style="padding:0;min-height:32px">Full breakdown ' + icon("chev", 15, 2.2) + '</button></div>';

    if (!res) {
      return head +
        '<div class="row"><span class="k">' + (isFwd ? 'Mid-market value' : 'Mid-market cost') + '</span><span class="v">—</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Bank fees</span><span class="v mu">—</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Interest</span><span class="v mu">' + (preset.interestEnabled ? '—' : 'Off') + '</span></div>' +
        '<div class="tot' + (isFwd ? '' : ' reverse') + '">' +
          '<div class="row"><span class="k">Total you pay</span><span class="v">—</span></div>' +
          '<div class="row" style="margin-top:6px"><span class="k">' + (isFwd ? 'Recipient gets' : 'For a price of') + '</span><span class="v">—</span></div>' +
        '</div>' +
        '<div class="row" style="margin-top:9px"><span class="k">Effective rate<small>incl. fees and interest</small></span><span class="v">—</span></div>' +
        '<div class="row" style="margin-top:6px"><span class="k">Extra over mid-market</span><span class="v">—</span></div>';
    }

    var feeDetailParts = [];
    if (res.cfg.fxFeePct > 0) feeDetailParts.push(C.formatPct(res.cfg.fxFeePct) + " FX" + (res.fixedFeeAud > 0 ? " " + C.formatAud(res.pctFee, rOpts) : " fee"));
    if (res.fixedFeeAud > 0) {
      feeDetailParts.push(
        res.fixedFeeCurrency === "IDR"
          ? C.formatIdr(res.fixedFeeRaw, { raw: true }) + " ATM"
          : C.formatAud(res.fixedFeeAud, rOpts) + " ATM"
      );
    }
    var feeCaption = feeDetailParts.length ? feeDetailParts.join(" + ") : "No bank fees";

    var rowsHtml = "";
    if (isFwd) {
      rowsHtml =
        '<div class="row"><span class="k">Mid-market value</span><span class="v">' + esc(C.formatIdr(res.midValueIdr, rOpts)) + '</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Bank fees <span class="mu" style="font-weight:500">· ' + esc(feeCaption) + '</span></span>' +
          '<span class="v ' + (res.fees > 0 ? 'am' : 'em') + '">' + esc(C.formatAud(res.fees, rOpts)) + '</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Interest' + (res.interest > 0 ? '<small>' + esc(res.interestMeta.caption) + '</small>' : '') + '</span>' +
          '<span class="v ' + (res.interest > 0 ? 'am' : 'mu') + '">' + (preset.interestEnabled ? esc(C.formatAud(res.interest, rOpts)) : 'Off') + '</span></div>' +
        '<div class="tot">' +
          '<div class="row"><span class="k">Total you pay</span><span class="v">' + esc(C.formatAud(res.totalYouPay, rOpts)) + '</span></div>' +
          '<div class="row" style="margin-top:6px"><span class="k">Recipient gets</span><span class="v em">' + esc(C.formatIdr(res.idrReceived, rOpts)) + '</span></div>' +
        '</div>';
    } else {
      rowsHtml =
        '<div class="row"><span class="k">Mid-market cost<small>' + esc(C.formatIdr(res.amountIdr, rOpts)) + ' ÷ ' + esc(C.formatIdrRate(res.midRate)) + '</small></span><span class="v">' + esc(C.formatAud(res.midCost, rOpts)) + '</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Bank fees<small>' + esc(feeCaption) + '</small></span><span class="v ' + (res.fees > 0 ? 'am' : 'em') + '">' + esc(C.formatAud(res.fees, rOpts)) + '</span></div>' +
        '<div class="hr"></div>' +
        '<div class="row"><span class="k">Interest' + (res.interest > 0 ? '<small>' + esc(res.interestMeta.caption) + '</small>' : '') + '</span>' +
          '<span class="v ' + (res.interest > 0 ? 'am' : 'mu') + '">' + (preset.interestEnabled ? esc(C.formatAud(res.interest, rOpts)) : 'Off') + '</span></div>' +
        '<div class="tot reverse">' +
          '<div class="row"><span class="k">Total you pay</span><span class="v">' + esc(C.formatAud(res.totalYouPay, rOpts)) + '</span></div>' +
          '<div class="row" style="margin-top:6px"><span class="k">For a price of</span><span class="v">' + esc(C.formatIdr(res.amountIdr, rOpts)) + '</span></div>' +
        '</div>';
    }

    var warnHtml = res.fixedFeeLarge
      ? '<div class="warn-note" data-testid="fixed-fee-warning">Fixed fee is large relative to this amount</div>'
      : '';

    return head + rowsHtml + warnHtml +
      '<div class="row" style="margin-top:9px"><span class="k">Effective rate<small>incl. fees and interest</small></span><span class="v">1 AUD = ' + esc(C.formatIdrRate(res.effectiveRate)) + '</span></div>' +
      '<div class="row" style="margin-top:6px"><span class="k">Extra over mid-market</span><span class="v ' + (res.extraCost > 0.005 ? 'am' : 'em') + '">' +
      esc(C.formatAud(res.extraCost, rOpts)) + ' · ' + esc(C.formatPct(res.extraPct * 100, 1)) + '</span></div>';
  }

  function renderPresetPickerSheet() {
    var activeId = getActivePreset().id;
    return '<div class="sheet-backdrop" data-action="close-picker">' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="Choose preset">' +
        '<div class="sheet-head"><h2>Choose preset</h2><button type="button" class="link-btn" data-action="close-picker">Done</button></div>' +
        state.presets.map(function (p) {
          var isAct = p.id === activeId;
          return '<div class="pr">' +
            '<button type="button" class="pr-main" data-pick-preset="' + esc(p.id) + '">' +
              '<span class="av" style="background:' + esc(p.avatarBg) + ';color:' + esc(p.avatarFg) + '">' + esc(p.code) + '</span>' +
              '<div><b>' + esc(p.name) + '</b><small>' + esc(C.describePresetShort(p)) + '</small></div>' +
            '</button>' +
            (isAct ? '<span class="act">Active</span>' : '') +
            '<button type="button" class="edit-btn" data-edit-preset="' + esc(p.id) + '" aria-label="Edit ' + esc(p.name) + '">' + icon("pencil", 18) + '</button>' +
          '</div>';
        }).join("") +
        '<div style="margin-top:12px"><button type="button" class="btn ghost" data-action="new-preset">+ Add custom preset</button></div>' +
      '</div>' +
    '</div>';
  }

  /* ==================== SCREEN 2: BANK FEES & INTEREST ==================== */
  function renderFeesScreen() {
    var d = state.editingDraft;
    if (!d) {
      openFeesEditor(getActivePreset().id, false);
      return "";
    }
    var rateInfo = getEffectiveRateInfo();
    var M = rateInfo.rate || 12023.25;
    var rOpts = getRounding();

    var fxPills = [0, 2.5, 3, 3.5];
    var isFxCustom = !!d.fxCustomMode;
    var intPills = [20.99, 21.99];
    var isIntCustom = !!d.intCustomMode;

    var spreadVal = Number(d.spreadPct) || 0;
    var spreadClamped = C.clampSpreadPct(spreadVal);
    var spreadOutOfRange = d._spreadInvalid || spreadVal < 0 || spreadVal >= 100;
    var bankRate = M * (1 - spreadClamped / 100);
    var fxWarning = Number(d.fxFeePct) > 100;

    // Preview interest against current conversion amount
    var previewAmount = state.direction === "AUD_TO_IDR" ? (state.audAmount || 1000) : (state.idrAmount || 1500000);
    var previewRes = state.direction === "AUD_TO_IDR"
      ? C.computeForward(previewAmount, M, d)
      : C.computeReverse(previewAmount, M, d);

    var formulaText = "";
    if (previewRes) {
      var pStr = C.formatAud(previewRes.principal, rOpts);
      var aprStr = C.formatPct(d.interestRatePct);
      if (d.interestMode === "monthly") {
        var mVal = d.interestUnit === "months" ? d.interestPeriod : Number((d.interestPeriod / (365 / 12)).toFixed(2));
        formulaText = pStr + " × ((1 + " + aprStr + " ÷ 12)^" + mVal + " − 1)";
      } else {
        var dVal = d.interestUnit === "days" ? d.interestPeriod : Math.round(d.interestPeriod * 365 / 12);
        formulaText = pStr + " × " + aprStr + " × " + dVal + " ÷ 365";
      }
    }

    var showNameField = state.isNewPreset || state.prevScreen === "settings";
    var canDelete = !state.isNewPreset && d.id !== "fee-free" && state.presets.length > 1;

    return '<header class="hd detail">' +
      '<div class="ttl">' +
        '<button type="button" class="iconbtn" data-action="fees-back" aria-label="Back">' + icon("back", 20, 2) + '</button>' +
        '<div><h1>' + (state.isNewPreset ? 'New preset' : 'Bank fees &amp; interest') + '</h1>' +
        '<div class="sub">' + (state.isNewPreset ? 'Custom bank or card' : 'Editing preset · ' + esc(d.name)) + '</div></div>' +
      '</div>' +
    '</header>' +
    '<main class="content">' +
      (showNameField
        ? '<div class="card sec" style="margin-top:4px">' +
            '<div class="fl" style="margin-top:0"><span>Preset name</span></div>' +
            '<div class="field"><input id="draft-name" type="text" maxlength="40" value="' + esc(d.name) + '" placeholder="e.g. Travel Card" /></div>' +
          '</div>'
        : '') +
      '<div class="card sec" style="margin-top:' + (showNameField ? '10px' : '4px') + '">' +
        '<div class="sh">' +
          '<div class="t"><span class="badge" style="background:var(--am-bg);color:var(--am-d)">%</span><b>Bank &amp; FX fees</b></div>' +
          '<button type="button" role="switch" aria-checked="' + (d.feesEnabled ? 'true' : 'false') + '" aria-label="Enable bank and FX fees" class="tg' + (d.feesEnabled ? ' on' : '') + '" data-draft-toggle="feesEnabled"></button>' +
        '</div>' +
        '<div class="' + (d.feesEnabled ? '' : 'sec-disabled') + '">' +
          '<div class="fl"><span>Foreign transaction fee</span><span class="mu" style="font-weight:500">example presets</span></div>' +
          '<div class="opts">' +
            fxPills.map(function (v) {
              var on = !isFxCustom && Math.abs(Number(d.fxFeePct) - v) < 1e-6;
              return '<button type="button" class="opt' + (on ? ' on' : '') + '" data-fx-pill="' + v + '">' + C.formatPct(v) + '</button>';
            }).join("") +
            '<button type="button" class="opt' + (isFxCustom ? ' on' : '') + '" data-fx-pill="custom">Custom</button>' +
          '</div>' +
          (isFxCustom
            ? '<div class="field" style="margin-top:8px"><input id="draft-fx-custom" type="text" inputmode="decimal" value="' + esc(d.fxFeePct) + '" aria-label="Custom foreign transaction fee percentage" /><span class="suffix">% FX fee</span></div>' +
              (fxWarning ? '<div class="field-msg">Warning: fee percentage is over 100%</div>' : '')
            : '') +
          '<div class="fl"><span>Fixed / ATM fee</span>' +
            '<div class="seg" role="group" aria-label="Fixed fee currency">' +
              '<button type="button" class="' + (d.fixedFeeCurrency === "AUD" ? 'on' : '') + '" data-fixed-ccy="AUD">A$</button>' +
              '<button type="button" class="' + (d.fixedFeeCurrency === "IDR" ? 'on' : '') + '" data-fixed-ccy="IDR">Rp</button>' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<span class="prefix">' + (d.fixedFeeCurrency === "AUD" ? 'A$' : 'Rp') + '</span>' +
            '<input id="draft-fixed" type="text" inputmode="decimal" value="' + esc(d.fixedFee) + '" aria-label="Fixed or ATM fee amount" />' +
            '<span class="suffix">per withdrawal</span>' +
          '</div>' +
          '<div class="fl"><span>Exchange rate markup / spread</span><span class="mu" style="font-weight:500">vs mid-market</span></div>' +
          '<div class="field' + (spreadOutOfRange ? ' invalid' : '') + '">' +
            '<input id="draft-spread" type="text" inputmode="decimal" value="' + esc(d.spreadPct) + '" aria-label="Exchange rate spread percentage" />' +
            '<span class="suffix" id="draft-bank-rate">% · bank rate ' + esc(C.formatIdrRate(bankRate)) + '</span>' +
          '</div>' +
          (spreadOutOfRange ? '<div class="field-msg err">Spread must be between 0% and 99% (clamped)</div>' : '') +
        '</div>' +
      '</div>' +

      '<div class="card sec">' +
        '<div class="sh">' +
          '<div class="t"><span class="badge" style="background:#EEF2FF;color:#4338CA">%</span><b>Interest rate</b></div>' +
          '<button type="button" role="switch" aria-checked="' + (d.interestEnabled ? 'true' : 'false') + '" aria-label="Enable interest rate" class="tg' + (d.interestEnabled ? ' on' : '') + '" data-draft-toggle="interestEnabled"></button>' +
        '</div>' +
        '<div class="' + (d.interestEnabled ? '' : 'sec-disabled') + '">' +
          '<div class="fl"><span>Annual interest rate</span><span class="mu" style="font-weight:500">% p.a.</span></div>' +
          '<div class="opts">' +
            intPills.map(function (v) {
              var on = !isIntCustom && Math.abs(Number(d.interestRatePct) - v) < 1e-6;
              return '<button type="button" class="opt' + (on ? ' on' : '') + '" data-int-pill="' + v + '">' + C.formatPct(v, 2) + '</button>';
            }).join("") +
            '<button type="button" class="opt' + (isIntCustom ? ' on' : '') + '" data-int-pill="custom">Custom</button>' +
          '</div>' +
          (isIntCustom
            ? '<div class="field" style="margin-top:8px"><input id="draft-int-custom" type="text" inputmode="decimal" value="' + esc(d.interestRatePct) + '" aria-label="Custom annual interest rate" /><span class="suffix">% p.a.</span></div>'
            : '') +
          '<div class="fl"><span>Time period</span>' +
            '<div class="seg" role="group" aria-label="Interest time unit">' +
              '<button type="button" class="' + (d.interestUnit === "days" ? 'on' : '') + '" data-int-unit="days">Days</button>' +
              '<button type="button" class="' + (d.interestUnit === "months" ? 'on' : '') + '" data-int-unit="months">Months</button>' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<input id="draft-period" type="text" inputmode="numeric" value="' + esc(d.interestPeriod) + '" aria-label="Interest period" />' +
            '<span class="suffix">' + (d.interestUnit === "months" ? 'months' : 'days') + '</span>' +
          '</div>' +
          '<div class="fl"><span>Interest mode</span></div>' +
          '<div class="modes">' +
            '<button type="button" class="mode' + (d.interestMode === "daily" ? ' on' : '') + '" data-int-mode="daily"><b>Daily simple</b><small>Credit card / cash advance</small></button>' +
            '<button type="button" class="mode' + (d.interestMode === "monthly" ? ' on' : '') + '" data-int-mode="monthly"><b>Monthly compound</b><small>Instalment / loan</small></button>' +
          '</div>' +
          '<div class="live-int" id="live-interest-box">' +
            '<div>' +
              '<div style="font-size:12px;font-weight:700;color:var(--am-d);letter-spacing:.05em;text-transform:uppercase">Interest on ' + esc(previewRes ? C.formatAud(previewRes.principal, rOpts) : '—') + '</div>' +
              '<div class="note" style="margin-top:2px">' + esc(formulaText || 'Enter an amount') + '</div>' +
            '</div>' +
            '<div style="text-align:right;white-space:nowrap">' +
              '<div style="font-size:18px;font-weight:700;color:var(--am-d)">' + esc(previewRes ? C.formatAud(previewRes.interest, rOpts) : '—') + '</div>' +
              '<div style="font-size:12.5px;font-weight:600;color:var(--am-d)">' + esc(previewRes ? C.formatIdr(previewRes.interestIdr, rOpts) : '—') + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div style="margin-top:12px;display:flex;flex-direction:column;gap:8px">' +
        '<button type="button" class="btn" data-action="apply-fees">' + (state.isNewPreset ? 'Save preset' : 'Apply to conversion') + '</button>' +
        (canDelete ? '<button type="button" class="btn danger" data-action="delete-preset">Delete preset</button>' : '') +
      '</div>' +
    '</main>';
  }

  /* ==================== SCREEN 4: COMPARE OPTIONS ==================== */
  function renderCompareScreen() {
    var rateInfo = getEffectiveRateInfo();
    var rOpts = getRounding();
    var isFwd = state.direction === "AUD_TO_IDR";
    var amount = getCurrentAmount();
    var cmp = rateInfo.rate ? C.comparePresets(amount, state.direction, rateInfo.rate, state.presets) : null;

    var headLeftLabel = isFwd ? "You send" : "Price in Indonesia";
    var headLeftVal = amount > 0
      ? (isFwd ? C.formatAud(amount, rOpts) : C.formatIdr(amount, rOpts))
      : "—";
    var headRightLabel = isFwd ? "Mid-market value" : "Mid-market cost";
    var headRightVal = (amount > 0 && rateInfo.rate)
      ? (isFwd ? C.formatIdr(amount * rateInfo.rate, rOpts) : C.formatAud(amount / rateInfo.rate, rOpts))
      : "—";

    var cardsHtml = "";
    var saveHtml = "";

    if (!cmp) {
      cardsHtml = '<div class="card" style="padding:20px;margin-top:12px;text-align:center"><p class="note">Enter an amount and exchange rate to compare presets.</p></div>';
    } else {
      cardsHtml = cmp.items.map(function (item) {
        var tagHtml = item.isCheapest
          ? '<span class="tag">Cheapest</span>'
          : '<span style="font-size:13px;font-weight:700;color:var(--am-d);white-space:nowrap">+' + esc(C.formatAud(item.diffVsCheapest, rOpts)) + '</span>';

        return '<button type="button" class="card pc' + (item.isCheapest ? ' best' : '') + '" data-select-from-compare="' + esc(item.preset.id) + '">' +
          '<div class="row">' +
            '<div class="n"><span class="rank">' + item.rank + '</span>' +
              '<div><b>' + esc(item.preset.name) + '</b><div style="font-size:12px;color:var(--muted);font-weight:500;margin-top:1px">' + esc(C.describePresetShort(item.preset)) + '</div></div>' +
            '</div>' +
            tagHtml +
          '</div>' +
          '<div class="cmp-grid">' +
            '<div><span>Total you pay</span><b>' + esc(C.formatAud(item.totalYouPay, rOpts)) + '</b></div>' +
            '<div><span>Fees + interest</span><b class="' + (item.isCheapest && item.feesAndInterest === 0 ? 'em' : 'am') + '">' + esc(C.formatAud(item.feesAndInterest, rOpts)) + '</b></div>' +
            '<div><span>Effective rate</span><b>' + esc(C.formatIdrRate(item.effectiveRate)) + '</b></div>' +
          '</div>' +
          '<div class="bar"><i style="width:' + item.barPct.toFixed(1) + '%"></i></div>' +
        '</button>';
      }).join("");

      saveHtml = '<div class="save">' +
        '<div><div style="font-size:12px;font-weight:600;opacity:.75">' + esc(cmp.cheapest.preset.name) + ' vs ' + esc(cmp.dearest.preset.name) + '</div>' +
        '<div style="font-size:15px;font-weight:700;margin-top:2px">You save</div></div>' +
        '<div style="font-size:26px;font-weight:800;letter-spacing:-.02em;color:#6EE7B7">' + esc(C.formatAud(cmp.savings, rOpts)) + '</div>' +
      '</div>';
    }

    return '<header class="hd">' +
      '<div><h1>Compare options</h1><div class="sub">Same amount, ' + state.presets.length + ' preset' + (state.presets.length === 1 ? '' : 's') + '</div></div>' +
      '<button type="button" class="iconbtn" data-tab="settings" aria-label="Settings">' + icon("gear", 20) + '</button>' +
    '</header>' +
    '<main class="content">' +
      '<div class="card row cmp-head">' +
        '<div><div class="lbl">' + headLeftLabel + '</div><div class="amt">' + esc(headLeftVal) + '</div></div>' +
        '<div style="text-align:right"><div class="lbl">' + headRightLabel + '</div><div class="amt em">' + esc(headRightVal) + '</div></div>' +
      '</div>' +
      cardsHtml +
      saveHtml +
    '</main>' +
    renderTabBar("compare");
  }

  /* ==================== SCREEN 5: PRESETS & SETTINGS ==================== */
  function renderSettingsScreen() {
    var activeId = getActivePreset().id;
    var cachedDesc = state.cachedRate
      ? "Saved " + C.formatIdrRate(state.cachedRate) + " · " + formatDateShort(state.cachedAt)
      : "No cached rate saved yet";
    var isStale = state.cachedAt && (Date.now() - state.cachedAt > STALE_MS);

    return '<header class="hd">' +
      '<div><h1>Presets &amp; settings</h1><div class="sub">Saved banks, cards &amp; rates</div></div>' +
      '<button type="button" class="iconbtn dark" data-action="new-preset" aria-label="Add preset">' + icon("plus", 20, 2.2) + '</button>' +
    '</header>' +
    '<main class="content">' +
      '<div class="sec-title" style="padding-top:2px"><b>Saved presets</b><span class="note">Example presets · tap pencil to edit</span></div>' +
      '<div class="card set-card">' +
        state.presets.map(function (p) {
          var isAct = p.id === activeId;
          return '<div class="pr">' +
            '<button type="button" class="pr-main" data-activate-preset="' + esc(p.id) + '">' +
              '<span class="av" style="background:' + esc(p.avatarBg) + ';color:' + esc(p.avatarFg) + '">' + esc(p.code) + '</span>' +
              '<div><b>' + esc(p.name) + '</b><small>' + esc(C.describePresetShort(p)) + '</small></div>' +
            '</button>' +
            (isAct ? '<span class="act">Active</span>' : '') +
            '<button type="button" class="edit-btn" data-edit-preset="' + esc(p.id) + '" aria-label="Edit ' + esc(p.name) + '">' + icon("pencil", 18) + '</button>' +
          '</div>';
        }).join("") +
      '</div>' +

      '<div class="sec-title"><b>Exchange rate</b></div>' +
      '<div class="card set-card">' +
        '<div class="st row">' +
          '<div><div style="font-size:14.5px;font-weight:600">Manual rate override</div><div class="note">Use a money-changer board rate or go offline</div></div>' +
          '<button type="button" role="switch" aria-checked="' + (state.manualEnabled ? 'true' : 'false') + '" aria-label="Manual rate override" class="tg' + (state.manualEnabled ? ' on' : '') + '" data-action="toggle-manual"></button>' +
        '</div>' +
        '<div class="st">' +
          '<div class="field">' +
            '<span class="prefix">1 AUD =</span>' +
            '<input id="manual-rate-input" type="text" inputmode="decimal" style="text-align:right;font-size:16.5px" value="' + esc(state.manualInputRaw) + '" placeholder="Rp 12.000,00" aria-label="Manual IDR rate per 1 AUD" />' +
          '</div>' +
          '<div class="row" style="margin-top:6px">' +
            '<span class="note">' + (state.manualEnabled ? 'Board rate entered by you · overrides the live rate' : 'Turn on override to use a custom rate') + '</span>' +
            (state.manualEnabled ? '<button type="button" class="link-btn" style="padding:0;min-height:28px" data-action="use-live-rate">Use live rate</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="st row">' +
          '<div style="display:flex;gap:10px;align-items:center">' +
            '<span style="color:var(--muted)">' + icon(state.rateStatus === "live" ? "refresh" : "offline", 20) + '</span>' +
            '<div><div style="font-size:14.5px;font-weight:600">' + (state.rateStatus === "live" ? 'Live mid-market rate' : 'Offline · cached rate') + '</div>' +
            '<div class="note">' + esc(cachedDesc) + (isStale ? ' · Rate may be out of date' : '') + '</div></div>' +
          '</div>' +
          '<button type="button" class="pill neutral" data-action="refresh-rate">' + (state.rateStatus === "live" ? 'Refresh' : 'Cached') + '</button>' +
        '</div>' +
      '</div>' +

      '<div class="sec-title"><b>Rounding</b></div>' +
      '<div class="card set-card">' +
        '<div class="st row">' +
          '<div style="font-size:14.5px;font-weight:600">Rupiah amounts</div>' +
          '<div class="seg" role="group" aria-label="Rupiah rounding">' +
            '<button type="button" class="' + (state.idrRounding === "off" ? 'on' : '') + '" data-idr-round="off">Off</button>' +
            '<button type="button" class="' + (state.idrRounding === "1000" ? 'on' : '') + '" data-idr-round="1000">Rp 1.000</button>' +
          '</div>' +
        '</div>' +
        '<div class="st row">' +
          '<div style="font-size:14.5px;font-weight:600">Australian dollars</div>' +
          '<div class="seg" role="group" aria-label="Australian dollar rounding">' +
            '<button type="button" class="' + (state.audRounding === "1c" ? 'on' : '') + '" data-aud-round="1c">1c</button>' +
            '<button type="button" class="' + (state.audRounding === "5c" ? 'on' : '') + '" data-aud-round="5c">5c</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</main>' +
    renderTabBar("settings");
  }

  /* ==================== SCREEN 6: COST BREAKDOWN ==================== */
  function renderBreakdownScreen() {
    var rateInfo = getEffectiveRateInfo();
    var preset = getActivePreset();
    var rOpts = getRounding();
    var res = getCurrentResult();
    var isFwd = state.direction === "AUD_TO_IDR";

    var subDir = isFwd ? "AUD → IDR" : "IDR → AUD";
    var subText = subDir + " · " + preset.name + (preset.spreadPct > 0 ? " + " + C.formatPct(preset.spreadPct) + " spread" : "");

    if (!res) {
      return '<header class="hd detail">' +
        '<div class="ttl"><button type="button" class="iconbtn" data-tab="convert" aria-label="Back">' + icon("back", 20, 2) + '</button>' +
        '<div><h1>Cost breakdown</h1><div class="sub">' + esc(subText) + '</div></div></div>' +
      '</header>' +
      '<main class="content"><div class="card rc"><p class="note">Enter an amount and exchange rate to view the full breakdown.</p></div></main>' +
      renderTabBar("convert");
    }

    var dateNote = rateInfo.dateLabel ? " · " + rateInfo.dateLabel : "";
    var lines = [];

    if (isFwd) {
      lines.push({
        k: "Mid-market base",
        kSub: C.formatAud(res.amountAud, rOpts) + " × " + C.formatIdrRate(res.midRate) + dateNote,
        v: C.formatIdr(res.midValueIdr, rOpts),
        vSub: C.formatAud(res.amountAud, rOpts),
        vClass: ""
      });
      if (res.spreadPct > 0) {
        lines.push({
          k: "FX spread · " + C.formatPct(res.spreadPct, 2),
          kSub: "Bank rate " + C.formatIdrRate(res.bankRate) + " vs mid-market",
          v: C.MINUS + C.formatIdr(res.spreadCostIdr, rOpts),
          vSub: "costs " + C.formatAud(res.spreadCostAud, rOpts),
          vClass: "am"
        });
      }
      lines.push({
        k: "Bank fee · " + C.formatPct(res.cfg.fxFeePct),
        kSub: C.formatPct(res.cfg.fxFeePct) + " × " + C.formatAud(res.amountAud, rOpts),
        v: C.formatAud(res.pctFee, rOpts),
        vSub: C.formatIdr(res.pctFee * res.midRate, rOpts),
        vClass: res.pctFee > 0 ? "am" : "em"
      });
    } else {
      lines.push({
        k: "Mid-market cost",
        kSub: C.formatIdr(res.amountIdr, rOpts) + " ÷ " + C.formatIdrRate(res.midRate) + dateNote,
        v: C.formatAud(res.midCost, rOpts),
        vSub: C.formatIdr(res.amountIdr, rOpts),
        vClass: ""
      });
      if (res.spreadPct > 0) {
        lines.push({
          k: "FX spread · " + C.formatPct(res.spreadPct, 2),
          kSub: "Bank rate " + C.formatIdrRate(res.bankRate) + " vs mid-market",
          v: C.formatAud(res.spreadCostAud, rOpts),
          vSub: C.formatIdr(res.spreadCostIdr, rOpts),
          vClass: "am"
        });
      }
      lines.push({
        k: "Bank fee · " + C.formatPct(res.cfg.fxFeePct),
        kSub: C.formatPct(res.cfg.fxFeePct) + " × " + C.formatAud(res.convertedAud, rOpts),
        v: C.formatAud(res.pctFee, rOpts),
        vSub: C.formatIdr(res.pctFee * res.midRate, rOpts),
        vClass: res.pctFee > 0 ? "am" : "em"
      });
    }

    lines.push({
      k: "Flat / ATM fee",
      kSub: res.fixedFeeAud > 0 ? "Fixed fee per transaction" : "No flat fee",
      v: C.formatAud(res.fixedFeeAud, rOpts),
      vSub: C.formatIdr(res.fixedFeeAud * res.midRate, rOpts),
      vClass: res.fixedFeeAud > 0 ? "am" : "mu"
    });

    var intFormula = "";
    if (res.interest > 0) {
      var aprStr = C.formatPct(res.cfg.interestRatePct);
      if (res.cfg.interestMode === "monthly") {
        var mVal = res.cfg.interestUnit === "months" ? res.cfg.interestPeriod : Number((res.cfg.interestPeriod / (365 / 12)).toFixed(2));
        intFormula = C.formatAud(res.principal, rOpts) + " × ((1 + " + aprStr + " ÷ 12)^" + mVal + " − 1)";
      } else {
        var dVal = res.cfg.interestUnit === "days" ? res.cfg.interestPeriod : Math.round(res.cfg.interestPeriod * 365 / 12);
        intFormula = C.formatAud(res.principal, rOpts) + " × " + aprStr + " × " + dVal + " ÷ 365";
      }
    }

    lines.push({
      k: "Interest" + (res.interest > 0 ? " · " + (res.cfg.interestMode === "monthly" ? "monthly compound" : "daily simple") : ""),
      kSub: res.interest > 0 ? intFormula : (preset.interestEnabled ? "0% or 0 period" : "Off"),
      v: preset.interestEnabled ? C.formatAud(res.interest, rOpts) : "Off",
      vSub: res.interest > 0 ? C.formatIdr(res.interestIdr, rOpts) : "",
      vClass: res.interest > 0 ? "am" : "mu"
    });

    return '<header class="hd detail">' +
      '<div class="ttl"><button type="button" class="iconbtn" data-tab="convert" aria-label="Back">' + icon("back", 20, 2) + '</button>' +
      '<div><h1>Cost breakdown</h1><div class="sub">' + esc(subText) + '</div></div></div>' +
    '</header>' +
    '<main class="content">' +
      '<div class="card rc">' +
        '<div class="top">' +
          '<div><div class="lbl">' + (isFwd ? 'You send' : 'Price in Indonesia') + '</div>' +
            '<div class="amt">' + esc(isFwd ? C.formatAud(res.amountAud, rOpts) : C.formatIdr(res.amountIdr, rOpts)) + '</div></div>' +
          '<div style="text-align:right"><div class="lbl">' + (isFwd ? 'Recipient gets' : 'True cost to you') + '</div>' +
            '<div class="amt ' + (isFwd ? 'em' : 'am') + '">' + esc(isFwd ? C.formatIdr(res.idrReceived, rOpts) : C.formatAud(res.totalYouPay, rOpts)) + '</div></div>' +
        '</div>' +
        lines.map(function (ln, idx) {
          var isLast = idx === lines.length - 1;
          return '<div class="ln' + (isLast ? ' last' : '') + '">' +
            '<div class="k">' + esc(ln.k) + '<small>' + esc(ln.kSub) + '</small></div>' +
            '<div class="v"><b class="' + ln.vClass + '">' + esc(ln.v) + '</b>' + (ln.vSub ? '<small>' + esc(ln.vSub) + '</small>' : '') + '</div>' +
          '</div>';
        }).join("") +
        '<div class="extra-box">' +
          '<div class="row"><span class="k" style="font-weight:700;color:var(--ink);font-size:14.5px">Total extra cost</span>' +
            '<span class="v" style="font-size:18px;font-weight:800;color:var(--am-d)">' + esc(C.formatAud(res.extraCost, rOpts)) + '</span></div>' +
          '<div class="row" style="margin-top:3px"><span class="note">over mid-market · ' + esc(C.formatIdr(res.extraCostIdr, rOpts)) + '</span>' +
            '<span class="note" style="font-weight:700;color:var(--am-d)">' + esc(C.formatPct(res.extraPct * 100, 2)) + ' over mid-market</span></div>' +
        '</div>' +
        '<div class="eff">' +
          '<div><span>Total you pay</span><b>' + esc(C.formatAud(res.totalYouPay, rOpts)) + '</b></div>' +
          '<div><span>Effective rate</span><b>1 AUD = ' + esc(C.formatIdrRate(res.effectiveRate)) + '</b></div>' +
        '</div>' +
      '</div>' +
      '<div class="actions-row">' +
        '<button type="button" class="btn" data-action="copy-summary">' + icon("copy", 19, 2) + 'Copy summary</button>' +
        '<button type="button" class="btn ghost" data-action="share-summary">Share</button>' +
      '</div>' +
      '<p class="note" style="margin-top:9px;text-align:center">Estimates only. Check your bank or card statement for actual charges.</p>' +
    '</main>' +
    renderTabBar("convert");
  }

  /* ==================== LIVE INPUT UPDATES (NO FOCUS LOSS) ==================== */
  function updateConvertOutputsOnly() {
    var isFwd = state.direction === "AUD_TO_IDR";
    var rateInfo = getEffectiveRateInfo();
    var preset = getActivePreset();
    var rOpts = getRounding();
    var res = getCurrentResult();

    var resultEl = document.getElementById("result-amt");
    if (resultEl) {
      resultEl.textContent = res
        ? (isFwd ? C.formatIdr(res.idrReceived, rOpts) : C.formatAud(res.totalYouPay, rOpts))
        : "—";
    }
    var tcCard = document.getElementById("true-cost-card");
    if (tcCard) {
      tcCard.innerHTML = renderTrueCostBody(res, preset, rateInfo, rOpts, isFwd);
    }

    // Update chip active highlights
    var currentVal = getCurrentAmount();
    var chipEls = document.querySelectorAll("[data-chip]");
    for (var i = 0; i < chipEls.length; i++) {
      var v = Number(chipEls[i].getAttribute("data-chip"));
      chipEls[i].classList.toggle("on", Math.abs(currentVal - v) < 1e-6);
    }

    applyAutoShrink();
  }

  function updateFeesLivePreview() {
    var d = state.editingDraft;
    if (!d) return;
    var rateInfo = getEffectiveRateInfo();
    var M = rateInfo.rate || 12023.25;
    var rOpts = getRounding();
    var spreadClamped = C.clampSpreadPct(d.spreadPct || 0);
    var bankRateEl = document.getElementById("draft-bank-rate");
    if (bankRateEl) {
      bankRateEl.textContent = "% · bank rate " + C.formatIdrRate(M * (1 - spreadClamped / 100));
    }

    var previewAmount = state.direction === "AUD_TO_IDR" ? (state.audAmount || 1000) : (state.idrAmount || 1500000);
    var previewRes = state.direction === "AUD_TO_IDR"
      ? C.computeForward(previewAmount, M, d)
      : C.computeReverse(previewAmount, M, d);

    var liveBox = document.getElementById("live-interest-box");
    if (liveBox && previewRes) {
      var pStr = C.formatAud(previewRes.principal, rOpts);
      var aprStr = C.formatPct(d.interestRatePct);
      var formulaText = d.interestMode === "monthly"
        ? pStr + " × ((1 + " + aprStr + " ÷ 12)^" + (d.interestUnit === "months" ? d.interestPeriod : Number((d.interestPeriod / (365 / 12)).toFixed(2))) + " − 1)"
        : pStr + " × " + aprStr + " × " + (d.interestUnit === "days" ? d.interestPeriod : Math.round(d.interestPeriod * 365 / 12)) + " ÷ 365";
      liveBox.innerHTML =
        '<div>' +
          '<div style="font-size:12px;font-weight:700;color:var(--am-d);letter-spacing:.05em;text-transform:uppercase">Interest on ' + esc(pStr) + '</div>' +
          '<div class="note" style="margin-top:2px">' + esc(formulaText) + '</div>' +
        '</div>' +
        '<div style="text-align:right;white-space:nowrap">' +
          '<div style="font-size:18px;font-weight:700;color:var(--am-d)">' + esc(C.formatAud(previewRes.interest, rOpts)) + '</div>' +
          '<div style="font-size:12.5px;font-weight:600;color:var(--am-d)">' + esc(C.formatIdr(previewRes.interestIdr, rOpts)) + '</div>' +
        '</div>';
    }
  }

  /* ==================== MAIN RENDER & EVENTS ==================== */
  function render() {
    var root = document.getElementById("app");
    if (!root) return;
    root.classList.toggle("no-tabs", state.screen === "fees");

    var html = "";
    if (state.screen === "convert") html = renderConvertScreen();
    else if (state.screen === "fees") html = renderFeesScreen();
    else if (state.screen === "compare") html = renderCompareScreen();
    else if (state.screen === "settings") html = renderSettingsScreen();
    else if (state.screen === "breakdown") html = renderBreakdownScreen();

    root.innerHTML = html;
    bindInputListeners();

    if (state.screen === "convert") {
      applyAutoShrink();
    }
    if (state.screen === "settings" && state.focusManualNext) {
      state.focusManualNext = false;
      var inp = document.getElementById("manual-rate-input");
      if (inp) inp.focus();
    }
  }

  function bindInputListeners() {
    var amtInput = document.getElementById("amount-input");
    if (amtInput) {
      amtInput.addEventListener("focus", function () {
        var cur = getCurrentAmount();
        state.amountRaw = cur > 0 ? String(cur) : "";
        amtInput.value = state.amountRaw;
      });
      amtInput.addEventListener("input", function () {
        var raw = amtInput.value;
        var isFwd = state.direction === "AUD_TO_IDR";
        // Reject negative / non-numeric characters
        var cleaned = isFwd
          ? raw.replace(/[^0-9.,]/g, "")
          : raw.replace(/[^0-9.,\s]/g, "");
        if (cleaned !== raw) {
          amtInput.value = cleaned;
          raw = cleaned;
        }
        state.amountRaw = raw;
        if (!raw.trim()) {
          if (isFwd) state.audAmount = 0;
          else state.idrAmount = 0;
        } else {
          var parsed = isFwd ? C.parseAudInput(raw) : C.parseIdrInput(raw);
          if (parsed !== null) {
            if (isFwd) state.audAmount = parsed;
            else state.idrAmount = parsed;
          }
        }
        saveState();
        updateConvertOutputsOnly();
      });
      amtInput.addEventListener("blur", function () {
        state.amountRaw = null;
        var isFwd = state.direction === "AUD_TO_IDR";
        var cur = getCurrentAmount();
        amtInput.value = cur > 0
          ? (isFwd ? C.formatAud(cur, { raw: true }) : C.formatIdr(cur, { raw: true }))
          : "";
        applyAutoShrink();
      });
    }

    var draftName = document.getElementById("draft-name");
    if (draftName) {
      draftName.addEventListener("input", function () {
        state.editingDraft.name = draftName.value;
        state.editingDraft.code = makeInitials(draftName.value);
      });
    }

    var draftFxCustom = document.getElementById("draft-fx-custom");
    if (draftFxCustom) {
      draftFxCustom.addEventListener("input", function () {
        var cleaned = draftFxCustom.value.replace(/[^0-9.]/g, "");
        if (cleaned !== draftFxCustom.value) draftFxCustom.value = cleaned;
        var n = parseFloat(cleaned);
        state.editingDraft.fxFeePct = Number.isFinite(n) && n >= 0 ? n : 0;
        updateFeesLivePreview();
      });
    }

    var draftFixed = document.getElementById("draft-fixed");
    if (draftFixed) {
      draftFixed.addEventListener("input", function () {
        var cleaned = draftFixed.value.replace(/[^0-9.]/g, "");
        if (cleaned !== draftFixed.value) draftFixed.value = cleaned;
        var n = parseFloat(cleaned);
        state.editingDraft.fixedFee = Number.isFinite(n) && n >= 0 ? n : 0;
        updateFeesLivePreview();
      });
    }

    var draftSpread = document.getElementById("draft-spread");
    if (draftSpread) {
      draftSpread.addEventListener("input", function () {
        var cleaned = draftSpread.value.replace(/[^0-9.]/g, "");
        if (cleaned !== draftSpread.value) draftSpread.value = cleaned;
        var n = parseFloat(cleaned);
        if (!Number.isFinite(n)) {
          state.editingDraft.spreadPct = 0;
          state.editingDraft._spreadInvalid = false;
        } else if (n >= 100 || n < 0) {
          state.editingDraft.spreadPct = C.clampSpreadPct(n);
          state.editingDraft._spreadInvalid = true;
        } else {
          state.editingDraft.spreadPct = n;
          state.editingDraft._spreadInvalid = false;
        }
        updateFeesLivePreview();
      });
    }

    var draftIntCustom = document.getElementById("draft-int-custom");
    if (draftIntCustom) {
      draftIntCustom.addEventListener("input", function () {
        var cleaned = draftIntCustom.value.replace(/[^0-9.]/g, "");
        if (cleaned !== draftIntCustom.value) draftIntCustom.value = cleaned;
        var n = parseFloat(cleaned);
        state.editingDraft.interestRatePct = Number.isFinite(n) && n >= 0 ? n : 0;
        updateFeesLivePreview();
      });
    }

    var draftPeriod = document.getElementById("draft-period");
    if (draftPeriod) {
      draftPeriod.addEventListener("input", function () {
        var cleaned = draftPeriod.value.replace(/[^0-9]/g, "");
        if (cleaned !== draftPeriod.value) draftPeriod.value = cleaned;
        var n = parseInt(cleaned, 10);
        state.editingDraft.interestPeriod = Number.isFinite(n) && n >= 0 ? n : 0;
        updateFeesLivePreview();
      });
    }

    var manualInput = document.getElementById("manual-rate-input");
    if (manualInput) {
      manualInput.addEventListener("input", function () {
        var cleaned = manualInput.value.replace(/[^0-9.,]/g, "");
        if (cleaned !== manualInput.value) manualInput.value = cleaned;
        state.manualInputRaw = cleaned;
        var parsed = C.parseRateInput(cleaned);
        state.manualRate = parsed;
        if (parsed && !state.manualEnabled) {
          state.manualEnabled = true;
        }
        saveState();
      });
      manualInput.addEventListener("blur", function () {
        if (state.manualRate) {
          state.manualInputRaw = C.formatIdrRate(state.manualRate);
          manualInput.value = state.manualInputRaw;
        }
      });
    }
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSummaryForClipboard() {
    var res = getCurrentResult();
    if (!res) return "";
    var preset = getActivePreset();
    var rateInfo = getEffectiveRateInfo();
    var rateLabel = (rateInfo.mode === "manual" ? "Manual " : "Mid-market ") + "1 AUD = " + C.formatIdrRate(rateInfo.rate) + (rateInfo.dateLabel ? " (" + rateInfo.dateLabel + ")" : "");
    return C.buildSummaryText(res, preset, rateLabel, getRounding());
  }

  // Event delegation on #app
  document.addEventListener("click", function (e) {
    var target = e.target.closest("button, [data-action]");
    if (!target) return;

    // Close picker only if clicking backdrop itself
    if (target.classList.contains("sheet-backdrop") && e.target !== target) {
      return;
    }

    var tab = target.getAttribute("data-tab");
    if (tab) {
      state.pickerOpen = false;
      state.amountRaw = null;
      if (tab === "fees") {
        openFeesEditor(getActivePreset().id, false);
        return;
      }
      state.screen = tab;
      render();
      return;
    }

    var chip = target.getAttribute("data-chip");
    if (chip !== null) {
      var val = Number(chip);
      state.amountRaw = null;
      if (state.direction === "AUD_TO_IDR") state.audAmount = val;
      else state.idrAmount = val;
      saveState();
      render();
      return;
    }

    var pickId = target.getAttribute("data-pick-preset");
    if (pickId) {
      state.activePresetId = pickId;
      state.pickerOpen = false;
      saveState();
      render();
      return;
    }

    var actId = target.getAttribute("data-activate-preset");
    if (actId) {
      state.activePresetId = actId;
      saveState();
      render();
      return;
    }

    var cmpId = target.getAttribute("data-select-from-compare");
    if (cmpId) {
      state.activePresetId = cmpId;
      state.screen = "convert";
      saveState();
      render();
      showToast("Selected " + getActivePreset().name);
      return;
    }

    var editId = target.getAttribute("data-edit-preset");
    if (editId) {
      state.pickerOpen = false;
      openFeesEditor(editId, false);
      return;
    }

    var draftToggle = target.getAttribute("data-draft-toggle");
    if (draftToggle && state.editingDraft) {
      state.editingDraft[draftToggle] = !state.editingDraft[draftToggle];
      render();
      return;
    }

    var fxPill = target.getAttribute("data-fx-pill");
    if (fxPill !== null && state.editingDraft) {
      if (fxPill === "custom") {
        state.editingDraft.fxCustomMode = true;
      } else {
        state.editingDraft.fxCustomMode = false;
        state.editingDraft.fxFeePct = Number(fxPill);
      }
      render();
      return;
    }

    var fixedCcy = target.getAttribute("data-fixed-ccy");
    if (fixedCcy && state.editingDraft) {
      state.editingDraft.fixedFeeCurrency = fixedCcy;
      render();
      return;
    }

    var intPill = target.getAttribute("data-int-pill");
    if (intPill !== null && state.editingDraft) {
      if (intPill === "custom") {
        state.editingDraft.intCustomMode = true;
      } else {
        state.editingDraft.intCustomMode = false;
        state.editingDraft.interestRatePct = Number(intPill);
      }
      render();
      return;
    }

    var intUnit = target.getAttribute("data-int-unit");
    if (intUnit && state.editingDraft) {
      state.editingDraft.interestUnit = intUnit;
      render();
      return;
    }

    var intMode = target.getAttribute("data-int-mode");
    if (intMode && state.editingDraft) {
      state.editingDraft.interestMode = intMode;
      render();
      return;
    }

    var idrRound = target.getAttribute("data-idr-round");
    if (idrRound) {
      state.idrRounding = idrRound;
      saveState();
      render();
      return;
    }

    var audRound = target.getAttribute("data-aud-round");
    if (audRound) {
      state.audRounding = audRound;
      saveState();
      render();
      return;
    }

    var action = target.getAttribute("data-action");
    if (!action) return;

    if (action === "swap") {
      var convEl = document.getElementById("conv-cards");
      if (convEl) convEl.classList.add("fading");
      setTimeout(function () {
        state.amountRaw = null;
        state.direction = state.direction === "AUD_TO_IDR" ? "IDR_TO_AUD" : "AUD_TO_IDR";
        saveState();
        render();
      }, 120);
      return;
    }

    if (action === "open-picker") {
      state.pickerOpen = true;
      render();
      return;
    }

    if (action === "close-picker") {
      state.pickerOpen = false;
      render();
      return;
    }

    if (action === "open-breakdown") {
      state.screen = "breakdown";
      render();
      return;
    }

    if (action === "new-preset") {
      state.pickerOpen = false;
      openFeesEditor(null, true);
      return;
    }

    if (action === "fees-back") {
      state.editingDraft = null;
      state.screen = state.prevScreen === "settings" ? "settings" : "convert";
      render();
      return;
    }

    if (action === "apply-fees" && state.editingDraft) {
      var d = state.editingDraft;
      var clean = {
        id: d.id,
        code: d.code || makeInitials(d.name || "PR"),
        name: (d.name || "Custom Preset").trim(),
        avatarBg: d.avatarBg || "#EEF2FF",
        avatarFg: d.avatarFg || "#4338CA",
        isExample: !!d.isExample && !state.isNewPreset,
        feesEnabled: !!d.feesEnabled,
        fxFeePct: Math.max(0, Number(d.fxFeePct) || 0),
        fixedFee: Math.max(0, Number(d.fixedFee) || 0),
        fixedFeeCurrency: d.fixedFeeCurrency === "IDR" ? "IDR" : "AUD",
        spreadPct: C.clampSpreadPct(d.spreadPct || 0),
        interestEnabled: !!d.interestEnabled,
        interestRatePct: Math.max(0, Number(d.interestRatePct) || 0),
        interestPeriod: Math.max(0, Number(d.interestPeriod) || 0),
        interestUnit: d.interestUnit === "months" ? "months" : "days",
        interestMode: d.interestMode === "monthly" ? "monthly" : "daily"
      };

      if (state.isNewPreset) {
        state.presets.push(clean);
        state.activePresetId = clean.id;
      } else {
        for (var i = 0; i < state.presets.length; i++) {
          if (state.presets[i].id === clean.id) {
            state.presets[i] = clean;
            break;
          }
        }
        state.activePresetId = clean.id;
      }
      state.editingDraft = null;
      state.screen = "convert";
      saveState();
      render();
      showToast("Applied to conversion");
      return;
    }

    if (action === "delete-preset" && state.editingDraft) {
      var delId = state.editingDraft.id;
      state.presets = state.presets.filter(function (p) { return p.id !== delId; });
      if (state.activePresetId === delId) {
        var ff = findPreset("fee-free") || state.presets[0];
        state.activePresetId = ff ? ff.id : "fee-free";
      }
      state.editingDraft = null;
      state.screen = "settings";
      saveState();
      render();
      showToast("Preset deleted");
      return;
    }

    if (action === "toggle-manual") {
      state.manualEnabled = !state.manualEnabled;
      if (state.manualEnabled && !state.manualRate) {
        var fallback = state.liveRate || state.cachedRate || 12000;
        state.manualRate = fallback;
        state.manualInputRaw = C.formatIdrRate(fallback);
      }
      saveState();
      render();
      return;
    }

    if (action === "use-live-rate") {
      state.manualEnabled = false;
      saveState();
      render();
      fetchLiveRate(true);
      return;
    }

    if (action === "enter-rate") {
      state.manualEnabled = true;
      state.focusManualNext = true;
      state.screen = "settings";
      saveState();
      render();
      return;
    }

    if (action === "refresh-rate") {
      fetchLiveRate(false);
      return;
    }

    if (action === "copy-summary") {
      var txt = getSummaryForClipboard();
      if (!txt) return;
      copyToClipboard(txt).then(function () {
        showToast("Copied");
      });
      return;
    }

    if (action === "share-summary") {
      var shareTxt = getSummaryForClipboard();
      if (!shareTxt) return;
      if (navigator.share) {
        navigator.share({ title: "AUD ⇄ IDR Cost Breakdown", text: shareTxt }).catch(function () {});
      } else {
        copyToClipboard(shareTxt).then(function () {
          showToast("Copied to clipboard");
        });
      }
      return;
    }
  });

  // Pull-to-refresh on touch devices at scrollTop === 0
  var touchStartY = 0;
  window.addEventListener("touchstart", function (e) {
    if (window.scrollY === 0 && e.touches.length === 1) {
      touchStartY = e.touches[0].clientY;
    } else {
      touchStartY = 0;
    }
  }, { passive: true });
  window.addEventListener("touchend", function (e) {
    if (touchStartY > 0 && window.scrollY === 0 && e.changedTouches.length === 1) {
      if (e.changedTouches[0].clientY - touchStartY > 90 && state.screen === "convert") {
        fetchLiveRate(false);
      }
    }
    touchStartY = 0;
  }, { passive: true });

  window.addEventListener("resize", function () {
    if (state.screen === "convert") applyAutoShrink();
  });

  // Expose state helper for automated testing
  window.__AUD_IDR_APP__ = {
    getState: function () { return state; },
    setState: function (patch) {
      Object.assign(state, patch);
      saveState();
      render();
    },
    render: render
  };

  loadState();
  render();
  fetchLiveRate(true);
})();
