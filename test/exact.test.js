import test from 'node:test';
import assert from 'node:assert/strict';
import { exactP, adjust } from '../src/index.js';

// Reference p values: Fisher's exact test, two-sided, summed with exact integers (Python math.comb and fractions).
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);
const group = (visitors, orders) => ({ visitors, orders });

test('exactP matches the exact sums, from 8 visitors to 10,000', () => {
  const cases = [
    [4, 3, 4, 1, 0.4857142857142857], [10, 8, 6, 1, 0.03496503496503497], [100, 10, 100, 20, 0.07342758972137638],
    [500, 20, 500, 38, 0.02073158331318607], [1000, 30, 1000, 60, 0.0016206190187386927], [5000, 150, 5000, 190, 0.031258514644888616],
    [200, 0, 200, 5, 0.06093950240841398],
  ];
  for (const [va, oa, vb, ob, want] of cases) close(exactP(group(va, oa), group(vb, ob)), want, 1e-9);
});

test('exactP is 1 when both versions are equal, and the order of the versions does not matter', () => {
  assert.equal(exactP(group(50, 5), group(50, 5)), 1);
  close(exactP(group(500, 20), group(700, 41)), exactP(group(700, 41), group(500, 20)), 1e-12);
});

test('exactP rejects impossible input', () => {
  assert.throws(() => exactP(group(10, 11), group(10, 1)), RangeError);
  assert.throws(() => exactP(group(0, 0), group(10, 1)), RangeError);
});

test('adjust with Holm keeps the order of the list and never lowers a p value', () => {
  const adjusted = adjust([0.01, 0.04, 0.03]);
  [0.03, 0.06, 0.06].forEach((want, i) => close(adjusted[i], want, 1e-12));
});

test('adjust with Bonferroni multiplies by the number of comparisons', () => {
  const adjusted = adjust([0.01, 0.04, 0.03], 'bonferroni');
  [0.03, 0.12, 0.09].forEach((want, i) => close(adjusted[i], want, 1e-12));
});

test('adjust stops at 1 and leaves a single p value alone', () => {
  assert.deepEqual(adjust([0.5, 0.6]), [1, 1]);
  assert.deepEqual(adjust([0.04]), [0.04]);
  assert.deepEqual(adjust([]), []);
});

test('adjust rejects an unknown method and impossible p values', () => {
  assert.throws(() => adjust([0.01], 'magic'), RangeError);
  assert.throws(() => adjust([1.2]), RangeError);
});
