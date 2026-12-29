import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleSize, plan, detectableLift } from '../src/index.js';

// Reference sample sizes: the same two-proportion formula, computed with Python's statistics.NormalDist.
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);

test('sampleSize matches the reference for one side, more power and a drop', () => {
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2 }), 8158);
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, sides: 1 }), 6426);
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, power: 0.9 }), 10921);
  assert.equal(sampleSize({ baseline: 0.1, lift: -0.1 }), 13495);
});

test('sampleSize asks for more visitors when more versions are compared with the control', () => {
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, versions: 3 }), 9880);
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, versions: 4 }), 10882);
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, versions: 4, correct: false }), 8158);
});

test('sampleSize rejects a plan that cannot exist', () => {
  assert.throws(() => sampleSize({ baseline: 0.05, lift: 0.2, alpha: 0 }), RangeError);
  assert.throws(() => sampleSize({ baseline: 0.05, lift: 0.2, power: 1 }), RangeError);
  assert.throws(() => sampleSize({ baseline: 0.05, lift: 0.2, sides: 3 }), RangeError);
  assert.throws(() => sampleSize({ baseline: 0.05, lift: 0.2, versions: 1 }), RangeError);
  assert.throws(() => sampleSize({ baseline: 0.05 }), RangeError);
});

test('plan turns the sample into days and full weeks', () => {
  const result = plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 1200 });
  assert.deepEqual(result.perVersion, [8158, 8158]);
  assert.equal(result.total, 16316);
  assert.equal(result.days, 14);
  assert.equal(result.weeks, 2);
  assert.equal(result.runDays, 14);
});

test('plan never ends in the middle of a week and never runs less than the minimum', () => {
  assert.equal(plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 900 }).runDays, 21); // 19 days of traffic
  const busy = plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 50000 });
  assert.equal(busy.days, 1);
  assert.equal(busy.runDays, 14);
  assert.equal(plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 50000, minDays: 7 }).runDays, 7);
});

test('plan handles three versions with the stricter bar', () => {
  const result = plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 1200, versions: 3 });
  assert.deepEqual(result.perVersion, [9880, 9880, 9880]);
  assert.equal(result.alphaPerComparison, 0.025);
  assert.equal(result.days, 25);
  assert.equal(result.runDays, 28);
});

test('plan follows an uneven split', () => {
  const cautious = plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 1000, split: [4, 1] });
  assert.deepEqual(cautious.perVersion, [19963, 4991]);
  assert.equal(cautious.total, 24954);
  assert.equal(cautious.days, 25);
  assert.deepEqual(plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 1000, split: [1, 2] }).perVersion, [6187, 12374]);
});

test('plan rejects impossible traffic and splits', () => {
  assert.throws(() => plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 0 }), RangeError);
  assert.throws(() => plan({ baseline: 0.05, lift: 0.2, dailyVisitors: 1000, versions: 3, split: [1, 1] }), RangeError);
});

test('detectableLift is the inverse of sampleSize', () => {
  close(detectableLift({ baseline: 0.05, visitors: 8158 }), 0.2, 1e-4);
  close(detectableLift({ baseline: 0.03, visitors: 53211 }), 0.1, 1e-4);
  const lift = detectableLift({ baseline: 0.02, visitors: 4000 });
  assert.ok(sampleSize({ baseline: 0.02, lift }) <= 4000 && sampleSize({ baseline: 0.02, lift: lift * 0.99 }) > 4000);
});

test('detectableLift says when no lift can be found with so few visitors', () => {
  assert.equal(detectableLift({ baseline: 0.5, visitors: 3 }), null);
  assert.throws(() => detectableLift({ baseline: 0.05, visitors: 0 }), RangeError);
});
