/* SplitMate — Vanilla JavaScript Logic
 * Offline-first, zero dependencies, integer-cent exact reconciliation,
 * persistent localStorage for form state, saved groups, and split history.
 */

(function (global) {
  "use strict";

  var STORAGE_KEY = "splitmate_state_v1";

  var CURRENCIES = {
    USD: { code: "USD", symbol: "$", label: "US Dollar ($)" },
    INR: { code: "INR", symbol: "₹", label: "Indian Rupee (₹)" },
    EUR: { code: "EUR", symbol: "€", label: "Euro (€)" },
    GBP: { code: "GBP", symbol: "£", label: "British Pound (£)" },
    JPY: { code: "JPY", symbol: "¥", label: "Japanese Yen (¥)" },
    CAD: { code: "CAD", symbol: "C$", label: "Canadian Dollar (C$)" },
    AUD: { code: "AUD", symbol: "A$", label: "Australian Dollar (A$)" },
    SGD: { code: "SGD", symbol: "S$", label: "Singapore Dollar (S$)" }
  };

  var DEFAULT_GROUPS = [
    {
      id: "grp-friends-default",
      name: "Weekend Crew",
      category: "friends",
      members: ["Aarav", "Maya", "Liam", "Sofia"]
    },
    {
      id: "grp-family-default",
      name: "Sunday Table",
      category: "family",
      members: ["Mom", "Dad", "Rohan", "Priya", "Neha"]
    }
  ];

  /* Pure integer-cent math & validation engine (also exported for unit tests) */
  function isValidDecimalString(raw, allowZero) {
    if (typeof raw !== "string") return false;
    var trimmed = raw.trim();
    if (!trimmed) return false;
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return false;
    var cents = toCents(trimmed);
    if (cents === null) return false;
    return allowZero ? cents >= 0 : cents > 0;
  }

  function toCents(raw) {
    if (typeof raw === "number") {
      if (!Number.isFinite(raw) || raw < 0) return null;
      return Math.round(raw * 100);
    }
    if (typeof raw !== "string") return null;
    var trimmed = raw.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
    var parts = trimmed.split(".");
    var whole = parseInt(parts[0], 10);
    var frac = parts[1] ? parts[1].padEnd(2, "0") : "00";
    return whole * 100 + parseInt(frac, 10);
  }

  function isValidParticipantCount(raw) {
    if (typeof raw !== "string") raw = String(raw ?? "");
    var trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return false;
    var n = parseInt(trimmed, 10);
    return Number.isInteger(n) && n >= 1 && n <= 50;
  }

  function formatCents(cents, currencyCode) {
    var curr = CURRENCIES[currencyCode] || CURRENCIES.USD;
    var safe = Number.isFinite(cents) ? Math.round(cents) : 0;
    var sign = safe < 0 ? "-" : "";
    var abs = Math.abs(safe);
    var whole = Math.floor(abs / 100);
    var frac = String(abs % 100).padStart(2, "0");
    return sign + curr.symbol + whole + "." + frac;
  }

  function formatCentsPlain(cents) {
    var safe = Number.isFinite(cents) ? Math.round(cents) : 0;
    var sign = safe < 0 ? "-" : "";
    var abs = Math.abs(safe);
    return sign + Math.floor(abs / 100) + "." + String(abs % 100).padStart(2, "0");
  }

  function computeBillTotals(billStr, taxStr, taxType, tipStr, tipType) {
    if (!isValidDecimalString(billStr, false)) {
      return { ok: false, reason: "Please enter a valid positive bill amount (up to 2 decimal places)." };
    }
    var billCents = toCents(billStr);

    var taxClean = (taxStr || "").trim();
    if (taxClean !== "" && !isValidDecimalString(taxClean, true)) {
      return { ok: false, reason: "Please enter a valid tax value (non-negative, up to 2 decimal places)." };
    }
    var taxValueCents = taxClean === "" ? 0 : toCents(taxClean);
    var taxCents = taxType === "percent"
      ? Math.round((billCents * taxValueCents) / 10000)
      : taxValueCents;

    var tipClean = (tipStr || "").trim();
    if (tipClean !== "" && !isValidDecimalString(tipClean, true)) {
      return { ok: false, reason: "Please enter a valid tip value (non-negative, up to 2 decimal places)." };
    }
    var tipValueCents = tipClean === "" ? 0 : toCents(tipClean);
    var tipCents = tipType === "percent"
      ? Math.round((billCents * tipValueCents) / 10000)
      : tipValueCents;

    return {
      ok: true,
      billCents: billCents,
      taxCents: taxCents,
      tipCents: tipCents,
      taxInputLabel: taxType === "percent" ? formatCentsPlain(taxValueCents) + "%" : "Fixed",
      tipInputLabel: tipType === "percent" ? formatCentsPlain(tipValueCents) + "%" : "Fixed",
      totalCents: billCents + taxCents + tipCents
    };
  }

  function allocateEqual(totalCents, count) {
    var base = Math.floor(totalCents / count);
    var remainder = totalCents % count;
    var shares = [];
    for (var i = 0; i < count; i++) {
      shares.push(i < remainder ? base + 1 : base);
    }
    return shares;
  }

  function allocateRandom(totalCents, count, rng) {
    var randomFn = typeof rng === "function" ? rng : Math.random;
    if (count === 1) return [totalCents];
    var weights = [];
    var weightSum = 0;
    for (var i = 0; i < count; i++) {
      var w = 0.2 + randomFn();
      weights.push(w);
      weightSum += w;
    }
    var exact = weights.map(function (w) { return (w / weightSum) * totalCents; });
    var floors = exact.map(function (v) { return Math.floor(v); });
    var used = floors.reduce(function (acc, v) { return acc + v; }, 0);
    var left = totalCents - used;

    var order = exact
      .map(function (v, idx) { return { idx: idx, frac: v - floors[idx] }; })
      .sort(function (a, b) { return b.frac - a.frac; });

    for (var j = 0; j < left; j++) {
      floors[order[j % count].idx] += 1;
    }
    return floors;
  }

  function allocateLucky(totalCents, count, rng) {
    var randomFn = typeof rng === "function" ? rng : Math.random;
    var winnerIdx = Math.floor(randomFn() * count);
    if (winnerIdx >= count) winnerIdx = count - 1;
    var shares = [];
    for (var i = 0; i < count; i++) {
      shares.push(i === winnerIdx ? totalCents : 0);
    }
    return { shares: shares, winnerIdx: winnerIdx };
  }

  function calculateSplit(input, rng) {
    var billTotals = computeBillTotals(
      input.bill,
      input.tax,
      input.taxType,
      input.tip,
      input.tipType
    );
    if (!billTotals.ok) return billTotals;

    if (!isValidParticipantCount(input.people)) {
      return { ok: false, reason: "Please enter a whole number of participants between 1 and 50." };
    }

    var count = parseInt(String(input.people).trim(), 10);
    var mode = input.mode === "random" || input.mode === "lucky" ? input.mode : "equal";
    var shares = [];
    var winnerIdx = -1;

    if (mode === "equal") {
      shares = allocateEqual(billTotals.totalCents, count);
    } else if (mode === "random") {
      shares = allocateRandom(billTotals.totalCents, count, rng);
    } else {
      var lucky = allocateLucky(billTotals.totalCents, count, rng);
      shares = lucky.shares;
      winnerIdx = lucky.winnerIdx;
    }

    var names = [];
    for (var i = 0; i < count; i++) {
      var rawName = Array.isArray(input.names) && typeof input.names[i] === "string"
        ? input.names[i].trim()
        : "";
      names.push(rawName || "Participant " + (i + 1));
    }

    var participants = shares.map(function (cents, idx) {
      return {
        name: names[idx],
        cents: cents,
        isWinner: idx === winnerIdx
      };
    });

    var sumCents = shares.reduce(function (a, b) { return a + b; }, 0);

    return {
      ok: true,
      occasion: (input.occasion || "").trim() || "Shared Expense",
      date: (input.date || "").trim() || getTodayISO(),
      location: (input.location || "").trim(),
      currency: CURRENCIES[input.currency] ? input.currency : "USD",
      mode: mode,
      taxType: input.taxType,
      tipType: input.tipType,
      taxInputLabel: billTotals.taxInputLabel,
      tipInputLabel: billTotals.tipInputLabel,
      billCents: billTotals.billCents,
      taxCents: billTotals.taxCents,
      tipCents: billTotals.tipCents,
      totalCents: billTotals.totalCents,
      sumCents: sumCents,
      reconciled: sumCents === billTotals.totalCents,
      winnerIdx: winnerIdx,
      participants: participants,
      calculatedAt: new Date().toISOString()
    };
  }

  function getTodayISO() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  var SplitMateLogic = {
    CURRENCIES: CURRENCIES,
    isValidDecimalString: isValidDecimalString,
    isValidParticipantCount: isValidParticipantCount,
    toCents: toCents,
    formatCents: formatCents,
    formatCentsPlain: formatCentsPlain,
    computeBillTotals: computeBillTotals,
    allocateEqual: allocateEqual,
    allocateRandom: allocateRandom,
    allocateLucky: allocateLucky,
    calculateSplit: calculateSplit
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SplitMateLogic;
  }
  global.SplitMateLogic = SplitMateLogic;

  /* Stop here if running outside a browser DOM (e.g., Node unit tests) */
  if (typeof document === "undefined") {
    return;
  }

  /* ===== Browser Application State ===== */
  function createDefaultFormState() {
    return {
      occasion: "",
      bill: "",
      date: getTodayISO(),
      location: "",
      currency: "USD",
      tax: "0",
      taxType: "percent",
      tip: "0",
      tipType: "percent",
      people: "4",
      names: ["", "", "", ""],
      mode: "equal"
    };
  }

  var state = {
    activeTab: "split",
    form: createDefaultFormState(),
    lastResult: null,
    groups: DEFAULT_GROUPS.slice(),
    groupFilter: "all",
    history: [],
    toastTimer: null
  };

  /* Persistence helpers */
  function loadState() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (parsed.form && typeof parsed.form === "object") {
          var base = createDefaultFormState();
          state.form = Object.assign(base, parsed.form);
          if (!Array.isArray(state.form.names)) state.form.names = [];
          if (!CURRENCIES[state.form.currency]) state.form.currency = "USD";
        }
        if (parsed.lastResult && parsed.lastResult.ok && Array.isArray(parsed.lastResult.participants)) {
          state.lastResult = parsed.lastResult;
        }
        if (Array.isArray(parsed.groups)) {
          state.groups = parsed.groups;
        }
        if (Array.isArray(parsed.history)) {
          state.history = parsed.history;
        }
      }
    } catch (_err) {
      /* Ignore storage quota or malformed JSON silently */
    }
  }

  function saveState() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        form: state.form,
        lastResult: state.lastResult,
        groups: state.groups,
        history: state.history
      }));
    } catch (_err) {
      /* Ignore storage failures safely */
    }
  }

  /* Safe DOM helpers */
  function qs(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function modeLabel(mode) {
    if (mode === "random") return "Random Split";
    if (mode === "lucky") return "Lucky Draw";
    return "Equal Split";
  }

  function categoryLabel(cat) {
    if (cat === "friends") return "Friends";
    if (cat === "family") return "Family";
    return "Custom";
  }

  function showToast(message) {
    var toast = qs("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2400);
  }

  /* Tab navigation */
  function setActiveTab(tabName) {
    var valid = ["split", "groups", "history"];
    if (valid.indexOf(tabName) === -1) tabName = "split";
    state.activeTab = tabName;

    var tabs = document.querySelectorAll(".nav-tab");
    tabs.forEach(function (btn) {
      var isSelected = btn.getAttribute("data-tab") === tabName;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
    });

    valid.forEach(function (name) {
      var panel = qs("panel-" + name);
      if (panel) panel.hidden = name !== tabName;
    });

    if (tabName === "groups") renderGroups();
    if (tabName === "history") renderHistory();
    if (typeof global.scrollTo === "function") {
      global.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  /* Form rendering & sync */
  function syncCurrencyPrefixes() {
    var curr = CURRENCIES[state.form.currency] || CURRENCIES.USD;
    qs("currency-select").value = curr.code;
    qs("bill-prefix").textContent = curr.symbol;
    qs("tax-prefix").textContent = state.form.taxType === "percent" ? "%" : curr.symbol;
    qs("tip-prefix").textContent = state.form.tipType === "percent" ? "%" : curr.symbol;
  }

  function syncToggleButtons() {
    document.querySelectorAll('[data-tax-type]').forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-tax-type") === state.form.taxType ? "true" : "false");
    });
    document.querySelectorAll('[data-tip-type]').forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-tip-type") === state.form.tipType ? "true" : "false");
    });
    document.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-mode") === state.form.mode ? "true" : "false");
    });

    var taxVal = state.form.tax.trim();
    document.querySelectorAll('[data-tax-preset]').forEach(function (btn) {
      var match = state.form.taxType === "percent" && Number(btn.getAttribute("data-tax-preset")) === Number(taxVal) && taxVal !== "";
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });

    var tipVal = state.form.tip.trim();
    document.querySelectorAll('[data-tip-preset]').forEach(function (btn) {
      var match = state.form.tipType === "percent" && Number(btn.getAttribute("data-tip-preset")) === Number(tipVal) && tipVal !== "";
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });

    var pplVal = state.form.people.trim();
    document.querySelectorAll('[data-people-preset]').forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-people-preset") === pplVal ? "true" : "false");
    });
  }

  function renderParticipantInputs() {
    var container = qs("names-container");
    container.textContent = "";
    var raw = state.form.people.trim();
    if (!isValidParticipantCount(raw)) {
      var hint = el("p", "field-hint", "Enter a valid whole number (1–50) to name participants.");
      container.appendChild(hint);
      return;
    }
    var count = parseInt(raw, 10);
    while (state.form.names.length < count) state.form.names.push("");

    for (var i = 0; i < count; i++) {
      var wrap = el("div", "name-field");
      var idx = el("span", "name-index", String(i + 1));
      idx.setAttribute("aria-hidden", "true");

      var label = el("label", "sr-only", "Participant " + (i + 1) + " name");
      label.setAttribute("for", "participant-name-" + i);

      var input = el("input", "input");
      input.type = "text";
      input.id = "participant-name-" + i;
      input.placeholder = "Participant " + (i + 1);
      input.value = state.form.names[i] || "";
      input.maxLength = 40;
      input.setAttribute("data-person-idx", String(i));
      input.addEventListener("input", handleParticipantNameInput);

      wrap.appendChild(idx);
      wrap.appendChild(label);
      wrap.appendChild(input);
      container.appendChild(wrap);
    }
  }

  function handleParticipantNameInput(event) {
    var idx = parseInt(event.target.getAttribute("data-person-idx"), 10);
    if (!Number.isNaN(idx)) {
      state.form.names[idx] = event.target.value;
      saveState();
    }
  }

  function syncFormInputs() {
    qs("occasion-input").value = state.form.occasion;
    qs("bill-input").value = state.form.bill;
    qs("date-input").value = state.form.date;
    qs("location-input").value = state.form.location;
    qs("tax-input").value = state.form.tax;
    qs("tip-input").value = state.form.tip;
    qs("people-input").value = state.form.people;
    syncCurrencyPrefixes();
    syncToggleButtons();
    renderParticipantInputs();
    renderGroupDropdown();
  }

  function renderGroupDropdown() {
    var select = qs("quick-group-select");
    if (!select) return;
    var currentVal = select.value;
    select.textContent = "";

    var placeholder = el("option", "", state.groups.length ? "Select a saved group…" : "No saved groups yet");
    placeholder.value = "";
    select.appendChild(placeholder);

    state.groups.forEach(function (grp) {
      var opt = el("option", "", grp.name + " (" + grp.members.length + " · " + categoryLabel(grp.category) + ")");
      opt.value = grp.id;
      select.appendChild(opt);
    });

    if (currentVal && state.groups.some(function (g) { return g.id === currentVal; })) {
      select.value = currentVal;
    }
  }

  /* Notice & Results Rendering */
  function setNotice(message) {
    var notice = qs("calc-notice");
    if (!message) {
      notice.textContent = "";
      notice.hidden = true;
    } else {
      notice.textContent = message;
      notice.hidden = false;
    }
  }

  function clearResultView() {
    qs("result-empty").hidden = false;
    qs("result-view").hidden = true;
    qs("print-receipt").textContent = "";
  }

  function renderResult(result) {
    if (!result || !result.ok) {
      clearResultView();
      return;
    }

    qs("result-empty").hidden = true;
    qs("result-view").hidden = false;

    var curr = result.currency;
    var metaParts = [result.occasion, result.date];
    if (result.location) metaParts.push(result.location);
    metaParts.push(modeLabel(result.mode));

    qs("result-meta").textContent = metaParts.join(" · ");
    qs("result-total").textContent = formatCents(result.totalCents, curr);

    var luckyBanner = qs("lucky-banner");
    if (result.mode === "lucky" && result.winnerIdx >= 0 && result.participants[result.winnerIdx]) {
      luckyBanner.textContent = "Lucky draw pick: " + result.participants[result.winnerIdx].name + " covers the full " + formatCents(result.totalCents, curr) + ".";
      luckyBanner.hidden = false;
    } else {
      luckyBanner.textContent = "";
      luckyBanner.hidden = true;
    }

    qs("sum-bill").textContent = formatCents(result.billCents, curr);
    qs("sum-tax-label").textContent = "Tax (" + result.taxInputLabel + ")";
    qs("sum-tax").textContent = formatCents(result.taxCents, curr);
    qs("sum-tip-label").textContent = "Tip (" + result.tipInputLabel + ")";
    qs("sum-tip").textContent = formatCents(result.tipCents, curr);

    var tbody = qs("shares-tbody");
    tbody.textContent = "";
    result.participants.forEach(function (p) {
      var tr = el("tr", p.isWinner ? "is-winner" : "");
      var tdName = el("td", "", p.name);
      if (result.mode === "lucky" && p.isWinner) {
        tdName.appendChild(el("span", "share-note", "(Draws total)"));
      }
      var tdAmt = el("td", "mono", formatCents(p.cents, curr));
      tr.appendChild(tdName);
      tr.appendChild(tdAmt);
      tbody.appendChild(tr);
    });

    var rerollBtn = qs("reroll-btn");
    if (result.mode === "random" || result.mode === "lucky") {
      rerollBtn.hidden = false;
      rerollBtn.textContent = result.mode === "lucky" ? "Redraw Lucky Pick" : "Re-roll Random";
    } else {
      rerollBtn.hidden = true;
    }

    qs("reconcile-text").textContent = "Reconciled: " + formatCents(result.sumCents, curr) + " of " + formatCents(result.totalCents, curr);

    renderPrintReceipt(result);
  }

  function renderPrintReceipt(result) {
    var root = qs("print-receipt");
    root.textContent = "";
    if (!result || !result.ok) return;

    var curr = result.currency;

    var brand = el("div", "receipt-brand");
    brand.appendChild(el("h1", "", "SplitMate"));
    brand.appendChild(el("span", "", "Official Bill Split Receipt"));
    root.appendChild(brand);

    var meta = el("dl", "receipt-meta-grid");
    var fields = [
      ["Occasion", result.occasion],
      ["Date", result.date],
      ["Location", result.location || "Not specified"],
      ["Split Mode", modeLabel(result.mode)]
    ];
    fields.forEach(function (pair) {
      var wrap = el("div");
      wrap.appendChild(el("dt", "", pair[0]));
      wrap.appendChild(el("dd", "", pair[1]));
      meta.appendChild(wrap);
    });
    root.appendChild(meta);

    var table = el("table", "receipt-table");
    var thead = el("thead");
    var hr = el("tr");
    hr.appendChild(el("th", "", "Participant"));
    hr.appendChild(el("th", "", "Amount Due"));
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el("tbody");
    result.participants.forEach(function (p) {
      var tr = el("tr");
      var label = p.name + (result.mode === "lucky" && p.isWinner ? " (Lucky Draw Payer)" : "");
      tr.appendChild(el("td", "", label));
      tr.appendChild(el("td", "mono", formatCents(p.cents, curr)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    root.appendChild(table);

    var totals = el("div", "receipt-totals");
    [
      ["Subtotal", formatCents(result.billCents, curr), false],
      ["Tax (" + result.taxInputLabel + ")", formatCents(result.taxCents, curr), false],
      ["Tip (" + result.tipInputLabel + ")", formatCents(result.tipCents, curr), false],
      ["Grand Total", formatCents(result.totalCents, curr), true],
      ["Allocated Sum", formatCents(result.sumCents, curr), false]
    ].forEach(function (row) {
      var div = el("div", "receipt-totals-row" + (row[2] ? " grand" : ""));
      div.appendChild(el("span", "", row[0]));
      div.appendChild(el("span", "mono", row[1]));
      totals.appendChild(div);
    });
    root.appendChild(totals);

    var footer = el("div", "receipt-footer");
    footer.appendChild(el("p", "", "Thank you for splitting cleanly with SplitMate. We appreciate every shared moment."));
    footer.appendChild(el("p", "", "Currency: " + CURRENCIES[curr].label + " · Amounts rounded and reconciled to the exact cent."));
    root.appendChild(footer);
  }

  /* Run calculation on explicit Calculate click */
  function runCalculation(logToHistory) {
    var result = calculateSplit(state.form);
    if (!result.ok) {
      state.lastResult = null;
      saveState();
      clearResultView();
      setNotice(result.reason);
      return;
    }

    setNotice("");
    state.lastResult = result;

    if (logToHistory) {
      var entry = Object.assign({ id: "hist-" + Date.now() + "-" + Math.floor(Math.random() * 1000) }, result);
      state.history.unshift(entry);
      if (state.history.length > 50) state.history = state.history.slice(0, 50);
    }

    saveState();
    renderResult(result);
    if (state.activeTab === "history") renderHistory();
  }

  function resetCalculator() {
    state.form = createDefaultFormState();
    state.lastResult = null;
    setNotice("");
    syncFormInputs();
    clearResultView();
    saveState();
    showToast("Fields reset.");
  }

  /* Groups Management */
  function renderGroups() {
    var list = qs("groups-list");
    list.textContent = "";

    document.querySelectorAll("[data-group-filter]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-group-filter") === state.groupFilter ? "true" : "false");
    });

    var filtered = state.groups.filter(function (grp) {
      return state.groupFilter === "all" || grp.category === state.groupFilter;
    });

    if (filtered.length === 0) {
      var empty = el("div", "empty-state");
      empty.appendChild(el("h3", "empty-title", "No groups in this category yet"));
      empty.appendChild(el("p", "empty-text", "Create a reusable group on the left to fill participant names in one click."));
      list.appendChild(empty);
      return;
    }

    filtered.forEach(function (grp) {
      var card = el("article", "item-card");

      var top = el("div", "item-card-top");
      top.appendChild(el("h3", "item-title", grp.name));
      top.appendChild(el("span", "item-meta", categoryLabel(grp.category) + " · " + grp.members.length + " people"));
      card.appendChild(top);

      card.appendChild(el("p", "item-members", grp.members.join(", ")));

      var actions = el("div", "item-actions");
      var loadBtn = el("button", "btn btn-subtle", "Use in Split");
      loadBtn.type = "button";
      loadBtn.addEventListener("click", function () {
        applyGroupToForm(grp.id);
        setActiveTab("split");
        showToast("Loaded \"" + grp.name + "\".");
      });

      var delBtn = el("button", "btn btn-danger-text", "Delete");
      delBtn.type = "button";
      delBtn.setAttribute("aria-label", "Delete group " + grp.name);
      delBtn.addEventListener("click", function () {
        state.groups = state.groups.filter(function (g) { return g.id !== grp.id; });
        saveState();
        renderGroupDropdown();
        renderGroups();
        showToast("Removed \"" + grp.name + "\".");
      });

      actions.appendChild(loadBtn);
      actions.appendChild(delBtn);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function applyGroupToForm(groupId) {
    var grp = state.groups.find(function (g) { return g.id === groupId; });
    if (!grp) return;
    state.form.people = String(grp.members.length);
    state.form.names = grp.members.slice();
    syncFormInputs();
    saveState();
  }

  function handleGroupSubmit(event) {
    event.preventDefault();
    var nameInput = qs("group-name-input");
    var catInput = qs("group-category-input");
    var membersInput = qs("group-members-input");
    var notice = qs("group-notice");

    var name = nameInput.value.trim();
    var members = membersInput.value
      .split(",")
      .map(function (m) { return m.trim(); })
      .filter(Boolean);

    if (!name || members.length === 0) {
      notice.textContent = "Enter a group name and at least one participant name separated by commas.";
      notice.hidden = false;
      return;
    }

    notice.hidden = true;
    state.groups.unshift({
      id: "grp-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      name: name,
      category: catInput.value || "custom",
      members: members.slice(0, 50)
    });

    nameInput.value = "";
    membersInput.value = "";
    saveState();
    renderGroupDropdown();
    renderGroups();
    showToast("Saved group \"" + name + "\".");
  }

  /* History Tab */
  function renderHistory() {
    var list = qs("history-list");
    list.textContent = "";
    qs("history-clear-btn").hidden = state.history.length === 0;

    if (state.history.length === 0) {
      var empty = el("div", "empty-state");
      empty.appendChild(el("h3", "empty-title", "No saved splits yet"));
      empty.appendChild(el("p", "empty-text", "Every calculation you run is stored here automatically on this device."));
      var goBtn = el("button", "btn btn-primary", "Split a Bill");
      goBtn.type = "button";
      goBtn.addEventListener("click", function () { setActiveTab("split"); });
      empty.appendChild(goBtn);
      list.appendChild(empty);
      return;
    }

    state.history.forEach(function (entry) {
      var card = el("article", "item-card");

      var top = el("div", "item-card-top");
      top.appendChild(el("h3", "item-title", entry.occasion));
      top.appendChild(el("span", "item-amount", formatCents(entry.totalCents, entry.currency)));
      card.appendChild(top);

      var metaBits = [entry.date, modeLabel(entry.mode), entry.participants.length + " people"];
      if (entry.location) metaBits.push(entry.location);
      card.appendChild(el("p", "item-meta", metaBits.join(" · ")));

      var summaryParts = entry.participants.map(function (p) {
        return p.name + ": " + formatCents(p.cents, entry.currency);
      });
      card.appendChild(el("p", "item-members mono", summaryParts.join(" · ")));

      var actions = el("div", "item-actions");
      var loadBtn = el("button", "btn btn-subtle", "Load Split");
      loadBtn.type = "button";
      loadBtn.addEventListener("click", function () {
        state.form.occasion = entry.occasion;
        state.form.date = entry.date;
        state.form.location = entry.location || "";
        state.form.currency = entry.currency;
        state.form.bill = formatCentsPlain(entry.billCents);
        state.form.taxType = entry.taxType || "amount";
        state.form.tax = entry.taxType === "percent"
          ? entry.taxInputLabel.replace("%", "")
          : formatCentsPlain(entry.taxCents);
        state.form.tipType = entry.tipType || "amount";
        state.form.tip = entry.tipType === "percent"
          ? entry.tipInputLabel.replace("%", "")
          : formatCentsPlain(entry.tipCents);
        state.form.people = String(entry.participants.length);
        state.form.names = entry.participants.map(function (p) { return p.name; });
        state.form.mode = entry.mode;
        state.lastResult = entry;
        setNotice("");
        syncFormInputs();
        renderResult(entry);
        saveState();
        setActiveTab("split");
        showToast("Loaded \"" + entry.occasion + "\".");
      });

      var printBtn = el("button", "btn btn-subtle", "Print Receipt");
      printBtn.type = "button";
      printBtn.addEventListener("click", function () {
        renderPrintReceipt(entry);
        global.print();
      });

      var delBtn = el("button", "btn btn-danger-text", "Delete");
      delBtn.type = "button";
      delBtn.setAttribute("aria-label", "Delete history item " + entry.occasion);
      delBtn.addEventListener("click", function () {
        state.history = state.history.filter(function (h) { return h.id !== entry.id; });
        saveState();
        renderHistory();
      });

      actions.appendChild(loadBtn);
      actions.appendChild(printBtn);
      actions.appendChild(delBtn);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function triggerPrint() {
    if (!state.lastResult) {
      setActiveTab("split");
      setNotice("Calculate a valid split first to print your receipt.");
      showToast("Calculate a split before printing.");
      return;
    }
    renderPrintReceipt(state.lastResult);
    global.print();
  }

  /* Bind Events */
  function bindEvents() {
    /* Tabs with keyboard arrow navigation */
    var tabButtons = Array.prototype.slice.call(document.querySelectorAll(".nav-tab"));
    tabButtons.forEach(function (btn, index) {
      btn.addEventListener("click", function () {
        setActiveTab(btn.getAttribute("data-tab"));
      });
      btn.addEventListener("keydown", function (event) {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          var dir = event.key === "ArrowRight" ? 1 : -1;
          var next = tabButtons[(index + dir + tabButtons.length) % tabButtons.length];
          next.focus();
          setActiveTab(next.getAttribute("data-tab"));
        }
      });
    });

    qs("header-print-btn").addEventListener("click", triggerPrint);
    qs("result-print-btn").addEventListener("click", triggerPrint);
    qs("reset-btn").addEventListener("click", resetCalculator);
    qs("reroll-btn").addEventListener("click", function () { runCalculation(true); });

    qs("calc-form").addEventListener("submit", function (event) {
      event.preventDefault();
      runCalculation(true);
    });

    qs("currency-select").addEventListener("change", function (event) {
      state.form.currency = event.target.value;
      syncCurrencyPrefixes();
      saveState();
    });

    qs("occasion-input").addEventListener("input", function (e) {
      state.form.occasion = e.target.value;
      saveState();
    });
    qs("date-input").addEventListener("change", function (e) {
      state.form.date = e.target.value;
      saveState();
    });
    qs("location-input").addEventListener("input", function (e) {
      state.form.location = e.target.value;
      saveState();
    });

    /* Bill, Tax, Tip inputs — clear stale result when invalid */
    qs("bill-input").addEventListener("input", function (e) {
      state.form.bill = e.target.value;
      if (e.target.value.trim() === "" || !isValidDecimalString(e.target.value, false)) {
        state.lastResult = null;
        clearResultView();
      }
      saveState();
    });

    qs("tax-input").addEventListener("input", function (e) {
      state.form.tax = e.target.value;
      syncToggleButtons();
      saveState();
    });

    qs("tip-input").addEventListener("input", function (e) {
      state.form.tip = e.target.value;
      syncToggleButtons();
      saveState();
    });

    qs("people-input").addEventListener("input", function (e) {
      state.form.people = e.target.value;
      syncToggleButtons();
      renderParticipantInputs();
      if (!isValidParticipantCount(e.target.value)) {
        state.lastResult = null;
        clearResultView();
      }
      saveState();
    });

    qs("people-dec").addEventListener("click", function () {
      var n = isValidParticipantCount(state.form.people) ? parseInt(state.form.people, 10) : 2;
      state.form.people = String(Math.max(1, n - 1));
      qs("people-input").value = state.form.people;
      syncToggleButtons();
      renderParticipantInputs();
      saveState();
    });

    qs("people-inc").addEventListener("click", function () {
      var n = isValidParticipantCount(state.form.people) ? parseInt(state.form.people, 10) : 0;
      state.form.people = String(Math.min(50, n + 1));
      qs("people-input").value = state.form.people;
      syncToggleButtons();
      renderParticipantInputs();
      saveState();
    });

    document.querySelectorAll("[data-tax-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.taxType = btn.getAttribute("data-tax-type");
        syncCurrencyPrefixes();
        syncToggleButtons();
        saveState();
      });
    });

    document.querySelectorAll("[data-tip-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.tipType = btn.getAttribute("data-tip-type");
        syncCurrencyPrefixes();
        syncToggleButtons();
        saveState();
      });
    });

    document.querySelectorAll("[data-tax-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.taxType = "percent";
        state.form.tax = btn.getAttribute("data-tax-preset");
        qs("tax-input").value = state.form.tax;
        syncCurrencyPrefixes();
        syncToggleButtons();
        saveState();
      });
    });

    document.querySelectorAll("[data-tip-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.tipType = "percent";
        state.form.tip = btn.getAttribute("data-tip-preset");
        qs("tip-input").value = state.form.tip;
        syncCurrencyPrefixes();
        syncToggleButtons();
        saveState();
      });
    });

    document.querySelectorAll("[data-people-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.people = btn.getAttribute("data-people-preset");
        qs("people-input").value = state.form.people;
        syncToggleButtons();
        renderParticipantInputs();
        saveState();
      });
    });

    document.querySelectorAll("[data-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.form.mode = btn.getAttribute("data-mode");
        syncToggleButtons();
        saveState();
      });
    });

    qs("load-group-btn").addEventListener("click", function () {
      var id = qs("quick-group-select").value;
      if (!id) {
        showToast("Choose a saved group first.");
        return;
      }
      applyGroupToForm(id);
      showToast("Group participants loaded.");
    });

    qs("group-form").addEventListener("submit", handleGroupSubmit);

    document.querySelectorAll("[data-group-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.groupFilter = btn.getAttribute("data-group-filter");
        renderGroups();
      });
    });

    qs("history-clear-btn").addEventListener("click", function () {
      state.history = [];
      saveState();
      renderHistory();
      showToast("Split history cleared.");
    });

    qs("copy-summary-btn").addEventListener("click", function () {
      if (!state.lastResult) return;
      var r = state.lastResult;
      var lines = [
        "SplitMate · " + r.occasion,
        "Date: " + r.date + (r.location ? " · " + r.location : ""),
        "Mode: " + modeLabel(r.mode),
        "Total: " + formatCents(r.totalCents, r.currency),
        ""
      ];
      r.participants.forEach(function (p) {
        lines.push(p.name + ": " + formatCents(p.cents, r.currency) + (p.isWinner ? " (Lucky Draw)" : ""));
      });
      var text = lines.join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          showToast("Summary copied to clipboard.");
        }).catch(function () {
          showToast("Summary ready to copy from the receipt.");
        });
      } else {
        showToast("Summary ready — use Print Receipt to save.");
      }
    });
  }

  /* Initialize app */
  function init() {
    loadState();
    syncFormInputs();
    if (state.lastResult && state.lastResult.ok) {
      renderResult(state.lastResult);
    } else {
      clearResultView();
    }
    bindEvents();
    setActiveTab("split");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : globalThis);
