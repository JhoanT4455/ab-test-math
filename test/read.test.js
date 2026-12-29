import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, compareMany, exactP, verdict, verdictMany, sampleRatio, sampleSize } from '../src/index.js';

// Reference values: Python standard library (statistics.NormalDist for the z test and the ranges,
// math.comb and fractions for the exact test). None of them comes from this library.
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);
const group = (visitors, orders) => ({ visitors, orders });
const check = (result, name) => result.checks.find(item => item.name === name);

test('compare returns the exact p value next to the z test', () => {
  const result = compare(group(5000, 150), group(5000, 190));
  close(result.pValue, 0.027303538868500343, 1e-9);
  close(result.exactP, 0.031258514644888616, 1e-9);
  close(result.z, 2.207150611743674, 1e-9);
});

test('compare gives the range of the relative lift', () => {
  const [low, high] = compare(group(5000, 150), group(5000, 190)).liftInterval;
  close(low, 0.026272888769753866, 1e-9); close(high, 0.5633701932512067, 1e-9);
  const small = compare(group(1000, 30), group(1000, 60)).liftInterval;
  close(small[0], 0.3017904499152524, 1e-9); close(small[1], 2.0726911541411317, 1e-9);
});

test('compare has no lift and no lift range when a version has no orders', () => {
  const result = compare(group(200, 0), group(200, 5));
  assert.equal(result.lift, null);
  assert.equal(result.liftInterval, null);
});

test('compare can test one direction only: is B better?', () => {
  const a = group(5000, 150), b = group(5000, 190);
  const result = compare(a, b, { sides: 1 });
  close(result.pValue, 0.013651769434250172, 1e-9);
  close(result.exactP, 0.015629257322444308, 1e-9);
  close(result.interval[0], 0.00203954429557457, 1e-9); close(result.interval[1], 0.013960455704425431, 1e-9);
  close(result.liftInterval[0], 0.06159160508971606, 1e-9); close(result.liftInterval[1], 0.5113575095658855, 1e-9);
  close(compare(b, a, { sides: 1 }).pValue, 1 - 0.013651769434250172, 1e-9);
  assert.throws(() => compare(a, b, { sides: 3 }), RangeError);
});

test('exactP can test one direction only', () => {
  close(exactP(group(1000, 30), group(1000, 60), { sides: 1 }), 0.0008103095093693463, 1e-9);
  close(exactP(group(9000, 560), group(9000, 450), { sides: 1 }), 0.9998397803186303, 1e-9);
  assert.throws(() => exactP(group(10, 1), group(10, 2), { sides: 0 }), RangeError);
});

test('compareMany corrects for several versions with Holm', () => {
  const control = group(9000, 450);
  const rows = compareMany(control, [group(9000, 560), group(9000, 455), group(9000, 510)]);
  close(rows[2].exactP, 0.050282463622833756, 1e-9);
  [0.0012315126510315814, 0.8914833314978032, 0.10056492724566751].forEach((want, i) => close(rows[i].adjustedP, want, 1e-9));
  assert.deepEqual(rows.map(row => row.significant), [true, false, false]);
  // Three comparisons share one error budget, so every range is wider than it would be alone.
  assert.ok(rows[0].interval[0] < compare(control, group(9000, 560)).interval[0]);
});

test('compareMany with one version changes nothing', () => {
  const [row] = compareMany(group(5000, 150), [group(5000, 190)]);
  close(row.adjustedP, 0.031258514644888616, 1e-9);
  assert.equal(row.significant, true);
});

test('compareMany needs at least one version to compare', () => {
  assert.throws(() => compareMany(group(100, 10), []), RangeError);
});

test('sampleRatio stops below 0.001 and asks to watch below 0.01', () => {
  assert.equal(sampleRatio([10000, 10100]).status, 'ok');
  assert.equal(sampleRatio([10000, 10420]).status, 'watch');
  assert.equal(sampleRatio([10000, 10420]).ok, true);
  assert.equal(sampleRatio([10000, 11000]).status, 'broken');
  assert.equal(sampleRatio([10000, 11000]).ok, false);
  assert.equal(sampleRatio([10000, 10420], { threshold: 0.01 }).status, 'broken');
});

test('sampleRatio says "too few" for small counts instead of a verdict', () => {
  assert.equal(sampleRatio([6, 3]).status, 'too few');
  assert.equal(sampleRatio([40, 20]).status, 'too few');
  assert.equal(sampleRatio([40, 20]).reliable, false);
});

test('verdict needs the planned sample', () => {
  const a = group(9000, 450), b = group(9000, 560);
  assert.throws(() => verdict(a, b), RangeError);
  assert.throws(() => verdict(a, b, {}), RangeError);
  assert.throws(() => verdict(a, b, { needed: NaN }), RangeError);
  assert.throws(() => verdict(a, b, { needed: [8000] }), RangeError);
});

test('verdict decides with the exact test, not with the approximation', () => {
  // 100/10 against 100/20: the z test says 0.048, the exact test says 0.073.
  assert.equal(verdict(group(100, 10), group(100, 20), { needed: 100 }).verdict, 'no winner');
});

test('verdict lists every check in order', () => {
  const result = verdict(group(9000, 450), group(9000, 560), { needed: 8000, days: 21 });
  assert.deepEqual(result.checks.map(item => item.name), ['split', 'sample', 'days', 'orders']);
  assert.deepEqual(result.checks.map(item => item.status), ['pass', 'pass', 'pass', 'pass']);
  assert.equal(result.verdict, 'B wins');
  assert.deepEqual(result.warnings, []);
});

test('verdict waits for the minimum number of days', () => {
  const result = verdict(group(9000, 450), group(9000, 560), { needed: 8000, days: 9 });
  assert.equal(result.verdict, 'keep running');
  assert.equal(check(result, 'days').status, 'wait');
});

test('verdict warns when the days are not full weeks, without blocking', () => {
  const result = verdict(group(9000, 450), group(9000, 560), { needed: 8000, days: 17 });
  assert.equal(result.verdict, 'B wins');
  assert.equal(check(result, 'days').status, 'warn');
  assert.equal(result.warnings.length, 1);
});

test('verdict says so when the days were not given', () => {
  assert.equal(check(verdict(group(9000, 450), group(9000, 560), { needed: 8000 }), 'days').status, 'skip');
});

test('verdict stops on a split below 0.001 and only warns below 0.01', () => {
  const warned = verdict(group(10000, 500), group(10420, 620), { needed: 8000 });
  assert.equal(check(warned, 'split').status, 'warn');
  assert.equal(warned.verdict, 'B wins');
  const broken = verdict(group(9000, 450), group(12000, 800), { needed: 8000 });
  assert.equal(check(broken, 'split').status, 'fail');
  assert.equal(broken.verdict, 'invalid');
});

test('verdict follows the planned split', () => {
  const a = group(8000, 400), b = group(2000, 130);
  assert.equal(verdict(a, b, { needed: [8000, 2000], split: [4, 1] }).verdict, 'B wins');
  assert.equal(verdict(a, b, { needed: 2000 }).verdict, 'invalid');
});

test('verdict does not call a tiny sample broken', () => {
  const result = verdict(group(20, 2), group(40, 9), { needed: 10 });
  assert.equal(check(result, 'split').status, 'wait');
  assert.equal(result.verdict, 'keep running');
});

test('verdict warns about fewer than 100 orders in a version', () => {
  const a = group(400, 8), b = group(400, 19);
  const result = verdict(a, b, { needed: 300 });
  assert.equal(check(result, 'orders').status, 'warn');
  assert.equal(result.verdict, 'B wins');
  assert.equal(check(verdict(a, b, { needed: 300, minOrders: 5 }), 'orders').status, 'pass');
});

test('verdict with one direction can only name B', () => {
  const low = group(9000, 450), high = group(9000, 560);
  assert.equal(verdict(low, high, { needed: 8000, sides: 1 }).verdict, 'B wins');
  assert.equal(verdict(high, low, { needed: 8000, sides: 1 }).verdict, 'no winner');
});

test('verdict reports the progress and the smallest lift the sample could find', () => {
  close(verdict(group(1000, 30), group(1000, 60), { needed: 8000 }).progress, 0.125, 1e-12);
  const done = verdict(group(9000, 450), group(9000, 455), { needed: 8000 });
  assert.equal(done.progress, 1);
  close(done.detectable, 0.19000498778643019, 1e-6);
});

test('sampleSize rejects numbers that arrive as text', () => {
  assert.throws(() => sampleSize({ baseline: 0.05, lift: '0.2' }), RangeError);
  assert.throws(() => sampleSize({ baseline: '0.05', lift: 0.2 }), RangeError);
});

test('verdictMany reads a control against several versions, with the correction', () => {
  const control = group(9000, 450);
  const read = verdictMany([control, group(9000, 560), group(9000, 455), group(9000, 510)], { needed: 8000, days: 21 });
  assert.equal(read.verdict, 'B wins');
  assert.equal(read.best, 1);
  assert.deepEqual(read.versions.map(row => row.significant), [true, false, false]);
  assert.deepEqual(read.checks.map(item => item.status), ['pass', 'pass', 'pass', 'pass']);
  assert.equal(verdictMany([control, group(9000, 455), group(9000, 560)], { needed: 8000 }).verdict, 'C wins');
});

test('verdictMany keeps the control when every version is clearly worse', () => {
  const worse = verdictMany([group(9000, 560), group(9000, 450), group(9000, 455)], { needed: 8000 });
  assert.equal(worse.verdict, 'A wins');
  assert.equal(worse.best, 0);
  const mixed = verdictMany([group(9000, 510), group(9000, 560), group(9000, 450)], { needed: 8000 });
  assert.equal(mixed.verdict, 'no winner');
  assert.equal(mixed.best, null);
});

test('verdictMany with two versions says the same as verdict', () => {
  for (const [a, b] of [[group(9000, 450), group(9000, 560)], [group(9000, 560), group(9000, 450)], [group(9000, 450), group(9000, 455)], [group(100, 10), group(100, 20)]]) {
    assert.equal(verdictMany([a, b], { needed: 100 }).verdict, verdict(a, b, { needed: 100 }).verdict);
  }
});

test('verdictMany runs the same data checks', () => {
  const versions = [group(9000, 450), group(9000, 560), group(9000, 455)];
  assert.throws(() => verdictMany(versions), RangeError);
  assert.throws(() => verdictMany([group(9000, 450)], { needed: 8000 }), RangeError);
  assert.equal(verdictMany(versions, { needed: 20000 }).verdict, 'keep running');
  assert.equal(verdictMany([group(9000, 450), group(9000, 560), group(13000, 700)], { needed: 8000 }).verdict, 'invalid');
  assert.equal(verdictMany([group(8000, 400), group(2000, 130), group(2000, 105)], { needed: [8000, 2000, 2000], split: [4, 1, 1] }).checks[0].status, 'pass');
});
