// The website's preview rule (src/lib/verdict.ts) must give the same answers as the contract.
// Each case below is one of the contract's own unit tests (contracts/crosscheck/src/test.rs), with the
// same prices, decimals, ages, settings and expected results. Run: node scripts/test-verdict.ts (Node 22.18+).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluate, median, STATUS as S, VERDICT as V, type Feed, type Raw } from "../src/lib/verdict.ts";

const NOW = 1_000_000n;
// The contract tests' mock sources: a reports at 14 decimals, b at 8, c and the extra ones at 7.
const a = (p: bigint, t = NOW): Raw => ({ price: p, timestamp: t, decimals: 14 });
const b = (p: bigint, t = NOW): Raw => ({ price: p, timestamp: t, decimals: 8 });
const c = (p: bigint, t = NOW): Raw => ({ price: p, timestamp: t, decimals: 7 });
const feed = (heartbeats: number[], min: number, bps = 200): Feed => ({ sources: heartbeats.map((h) => ({ heartbeat: BigInt(h) })), min_sources: min, max_dev_bps: bps });
const three = feed([900, 86_400, 900], 2);
const two = feed([900, 86_400], 2);
const statuses = (r: ReturnType<typeof evaluate>) => r.readings.map((x) => x.status);

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok", name); };

// The numeric codes must be the contract's: read them from its source.
test("status_and_verdict_codes_match_lib_rs", () => {
  const rs = readFileSync(new URL("../../contracts/crosscheck/src/lib.rs", import.meta.url), "utf8");
  const codes = (name: string) => Object.fromEntries([...rs.slice(rs.indexOf(`pub enum ${name} {`)).split("}")[0].matchAll(/(\w+) = (\d+)/g)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(codes("SourceStatus"), { Ok: 0, Missing: 1, Stale: 2, Invalid: 3, Outlier: 4 });
  assert.deepEqual(codes("SourceStatus"), { ...S });
  assert.deepEqual(codes("Verdict"), { ...V });
});

test("median_of_three_normalized", () => {
  const r = evaluate(three, [a(12_133_176_153_073n), b(12_150_134n, NOW - 236n), c(1_214_000n)], NOW);
  assert.equal(r.verdict, V.Ok); assert.equal(r.median, 1_214_000n); assert.equal(r.timestamp, NOW - 236n); assert.ok(r.spread_bps < 200n);
});
test("even_count_median_is_midpoint", () => { assert.equal(median([4n, 1n, 3n, 2n]), 2n); assert.equal(median([10n, 30n]), 20n); });
test("rejects_when_one_source_is_manipulated_100x", () => {
  const r = evaluate(two, [a(10_673_000_000_000_000n), b(106_000_000n, NOW - 7_000n)], NOW);
  assert.equal(r.verdict, V.Disagreement); assert.ok(r.spread_bps > 9_000n);
});
test("three_sources_outvote_one_bad_source", () => {
  const r = evaluate(three, [a(10_673_000_000_000_000n), b(106_000_000n, NOW - 600n), c(10_610_000n)], NOW);
  assert.equal(r.verdict, V.Ok); assert.equal(r.median, 10_605_000n); assert.ok(r.spread_bps <= 200n); assert.equal(r.timestamp, NOW - 600n);
  assert.deepEqual(statuses(r), [S.Outlier, S.Ok, S.Ok]);
});
test("an_outlier_does_not_count_towards_the_minimum", () => {
  const r = evaluate(feed([900, 900, 900], 3), [a(10_673_000_000_000_000n), b(106_000_000n), c(10_600_000n)], NOW);
  assert.equal(r.verdict, V.Disagreement); assert.equal(r.readings[0].status, S.Outlier);
});
test("one_against_one_is_refused", () => {
  const r = evaluate(three, [a(10_673_000_000_000_000n), b(106_000_000n), c(10_600_000n, NOW - 5_000n)], NOW);
  assert.equal(r.readings[2].status, S.Stale); assert.equal(r.verdict, V.Disagreement);
});
test("an_even_split_is_refused", () => {
  const r = evaluate(feed([900, 900, 900, 900], 2), [a(100_000_000_000_000n), b(100_000_000n), c(20_000_000n), c(20_000_000n)], NOW);
  assert.equal(r.verdict, V.Disagreement);
});
test("two_bad_sources_among_five_are_outvoted_three_bad_are_not", () => {
  const f = feed([900, 900, 900, 900, 900], 3);
  let r = evaluate(f, [a(5_000_000_000_000_000n), b(100_000_000n), c(10_000_000n), c(10_100_000n), c(200_000n)], NOW);
  assert.equal(r.verdict, V.Ok); assert.equal(r.median, 10_000_000n); assert.equal(r.readings[0].status, S.Outlier); assert.equal(r.readings[4].status, S.Outlier);
  r = evaluate(f, [a(5_000_000_000_000_000n), b(5_000_000_000n), c(10_000_000n), c(10_100_000n), c(500_000_000n)], NOW);
  assert.equal(r.median, 500_000_000n);
});
test("heartbeat_is_per_source", () => {
  const r = evaluate(three, [a(12_100_000_000_000n, NOW - 1_200n), b(12_100_000n, NOW - 7_200n), c(1_210_000n)], NOW);
  assert.deepEqual(statuses(r).slice(0, 2), [S.Stale, S.Ok]); assert.equal(r.verdict, V.Ok); assert.equal(r.median, 1_210_000n);
});
test("too_few_fresh_sources_returns_none", () => {
  const r = evaluate(three, [a(12_100_000_000_000n, NOW - 5_000n), b(12_100_000n), undefined], NOW);
  assert.equal(r.verdict, V.TooFewFresh); assert.equal(r.readings[2].status, S.Missing);
});
test("future_and_non_positive_prices_are_invalid", () => {
  let r = evaluate(three, [a(12_100_000_000_000n, NOW + 3_600n), b(0n), c(1_210_000n)], NOW);
  assert.deepEqual(statuses(r).slice(0, 2), [S.Invalid, S.Invalid]); assert.equal(r.verdict, V.TooFewFresh);
  r = evaluate(three, [a(12_100_000_000_000n, NOW + 3_600n), b(-12_100_000n), c(1_210_000n)], NOW);
  assert.equal(r.readings[1].status, S.Invalid);
});
test("a_price_that_rounds_to_zero_is_invalid_not_a_division_by_zero", () => {
  const r = evaluate(feed([900, 900], 1), [{ price: 1n, timestamp: NOW, decimals: 18 }, undefined], NOW);
  assert.equal(r.readings[0].status, S.Invalid); assert.equal(r.verdict, V.TooFewFresh);
});
test("a_failing_source_counts_as_missing_not_a_crash", () => {
  const r = evaluate(feed([900, 900, 900], 2), [undefined, b(12_100_000n), c(1_211_000n)], NOW);
  assert.equal(r.readings[0].status, S.Missing); assert.equal(r.verdict, V.Ok);
});
test("deviation_band_edge", () => {
  const f = feed([900, 900], 2);
  assert.equal(evaluate(f, [b(100_000_000n), c(10_400_000n)], NOW).verdict, V.Ok);
  assert.notEqual(evaluate(f, [b(100_000_000n), c(10_500_000n)], NOW).verdict, V.Ok);
});
test("extreme_prices_do_not_overflow", () => {
  const r = evaluate(feed([900, 900], 2), [b((2n ** 127n - 1n) / 2n), c(1n)], NOW);
  assert.equal(r.verdict, V.Disagreement);
});
console.log(`${n} cases match the contract's unit tests`);
