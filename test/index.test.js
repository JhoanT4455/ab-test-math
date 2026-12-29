import test from 'node:test';
import assert from 'node:assert/strict';
import { normalCdf, normalQuantile, sampleSize, sampleRatio, compare, verdict } from '../src/index.js';
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} is not near ${b}`);

test('normal distribution matches known values', () => {
  near(normalCdf(0), 0.5, 1e-6); near(normalCdf(1.959964), 0.975, 1e-5); near(normalQuantile(0.975), 1.959964, 1e-4);
});
test('sample size for 5% to 6% is close to the textbook 8,158', () => near(sampleSize({ baseline: 0.05, lift: 0.2 }), 8158, 5));
test('a smaller lift needs more visitors', () => assert.ok(sampleSize({ baseline: 0.03, lift: 0.05 }) > sampleSize({ baseline: 0.03, lift: 0.1 })));
test('sample ratio flags a broken split and accepts a normal one', () => {
  assert.equal(sampleRatio(10000, 10100).ok, true); assert.equal(sampleRatio(10000, 11000).ok, false);
});
test('compare is symmetric', () => {
  const a = { visitors: 5000, orders: 150 }, b = { visitors: 5000, orders: 190 };
  near(compare(a, b).pValue, compare(b, a).pValue, 1e-12);
});
test('verdict stops an early read, even when the difference looks big', () =>
  assert.equal(verdict({ visitors: 1000, orders: 30 }, { visitors: 1000, orders: 60 }, { needed: 8000 }).verdict, 'keep running'));
test('verdict covers the other cases', () => {
  const v = (a, b) => verdict(a, b, { needed: 8000 }).verdict;
  assert.equal(v({ visitors: 9000, orders: 450 }, { visitors: 9000, orders: 560 }), 'B wins');
  assert.equal(v({ visitors: 9000, orders: 560 }, { visitors: 9000, orders: 450 }), 'A wins');
  assert.equal(v({ visitors: 9000, orders: 450 }, { visitors: 9000, orders: 455 }), 'no winner');
  assert.equal(v({ visitors: 9000, orders: 450 }, { visitors: 12000, orders: 800 }), 'invalid');
});
test('impossible input throws', () => {
  assert.throws(() => compare({ visitors: 10, orders: 11 }, { visitors: 10, orders: 1 }), RangeError);
  assert.throws(() => sampleSize({ baseline: 0.6, lift: 1 }), RangeError);
});
