import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const logic = require("../ZC-DFA10B29822C_script.js");

test("equal split reconciles 100 / 3 into 33.34, 33.33, 33.33", () => {
  const result = logic.calculateSplit({
    occasion: "Dinner",
    bill: "100",
    tax: "0",
    taxType: "percent",
    tip: "0",
    tipType: "percent",
    people: "3",
    names: ["A", "B", "C"],
    currency: "USD",
    mode: "equal"
  });

  assert.equal(result.ok, true);
  assert.equal(result.totalCents, 10000);
  assert.deepEqual(
    result.participants.map((p: { cents: number }) => p.cents),
    [3334, 3333, 3333]
  );
  assert.equal(result.reconciled, true);
  assert.equal(logic.formatCents(result.participants[0].cents, "USD"), "$33.34");
  assert.equal(logic.formatCents(result.totalCents, "USD"), "$100.00");
});

test("rejects empty, zero, negative, and >2 decimal bill amounts", () => {
  for (const bad of ["", "   ", "0", "0.00", "-10", "-0.01", "12.345", "abc", "10.1.2"]) {
    const res = logic.calculateSplit({
      bill: bad,
      tax: "0",
      taxType: "percent",
      tip: "0",
      tipType: "percent",
      people: "2",
      mode: "equal"
    });
    assert.equal(res.ok, false, `Expected failure for bill="${bad}"`);
  }
});

test("rejects invalid participant counts", () => {
  for (const bad of ["", "0", "-3", "2.5", "abc", "51"]) {
    const res = logic.calculateSplit({
      bill: "50",
      tax: "0",
      taxType: "percent",
      tip: "0",
      tipType: "percent",
      people: bad,
      mode: "equal"
    });
    assert.equal(res.ok, false, `Expected failure for people="${bad}"`);
  }
});

test("computes percentage and fixed tax/tip cleanly without float drift", () => {
  const pct = logic.calculateSplit({
    bill: "100.00",
    tax: "8",
    taxType: "percent",
    tip: "15",
    tipType: "percent",
    people: "4",
    currency: "INR",
    mode: "equal"
  });
  assert.equal(pct.ok, true);
  assert.equal(pct.taxCents, 800);
  assert.equal(pct.tipCents, 1500);
  assert.equal(pct.totalCents, 12300);
  assert.equal(logic.formatCents(pct.totalCents, "INR"), "₹123.00");

  const fixed = logic.calculateSplit({
    bill: "45.50",
    tax: "4.25",
    taxType: "amount",
    tip: "5.25",
    tipType: "amount",
    people: "2",
    currency: "EUR",
    mode: "equal"
  });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.totalCents, 5500);
  assert.equal(logic.formatCents(fixed.totalCents, "EUR"), "€55.00");
});

test("random split always sums exactly to total cents", () => {
  for (let i = 0; i < 40; i++) {
    const res = logic.calculateSplit({
      bill: "100.00",
      tax: "8.25",
      taxType: "percent",
      tip: "10",
      tipType: "amount",
      people: "6",
      mode: "random"
    });
    assert.equal(res.ok, true);
    const sum = res.participants.reduce((a: number, p: { cents: number }) => a + p.cents, 0);
    assert.equal(sum, res.totalCents);
    assert.equal(res.reconciled, true);
  }
});

test("lucky draw assigns full total to exactly one participant", () => {
  const res = logic.calculateSplit(
    {
      bill: "87.65",
      tax: "0",
      taxType: "percent",
      tip: "10",
      tipType: "percent",
      people: "5",
      mode: "lucky"
    },
    () => 0.41
  );
  assert.equal(res.ok, true);
  const winners = res.participants.filter((p: { isWinner: boolean }) => p.isWinner);
  assert.equal(winners.length, 1);
  assert.equal(winners[0].cents, res.totalCents);
  const sum = res.participants.reduce((a: number, p: { cents: number }) => a + p.cents, 0);
  assert.equal(sum, res.totalCents);
});
