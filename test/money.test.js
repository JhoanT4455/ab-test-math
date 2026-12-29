import test from 'node:test';
import assert from 'node:assert/strict';
import { weeksTable, moneyImpact, programImpact, presets, sampleSize, bayesVerdict } from '../src/index.js';

// Reference values: Python standard library (detectable lifts by an own bisection, ranges with statistics.NormalDist,
// chances with the Simpson grid of bayes.test.js). The money itself is plain arithmetic, written out below.
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);
const group = (visitors, orders) => ({ visitors, orders });
const a = group(5000, 150), b = group(5000, 190);
const monthlyVisitors = (10000 / 28) * 30;

test('weeksTable shows the smallest lift each week of running can find', () => {
  const rows = weeksTable({ weeklyVisitors: 20000, weeklyOrders: 600 });
  assert.deepEqual(rows.map(row => row.weeks), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(rows.map(row => row.days), [7, 14, 21, 28, 35, 42]);
  assert.deepEqual(rows.map(row => row.visitorsPerVersion), [10000, 20000, 30000, 40000, 50000, 60000]);
  [0.237859033004055, 0.16554983406854143, 0.13422353888947158, 0.1157540588834013, 0.10323718123882321, 0.09404288640543912]
    .forEach((want, i) => close(rows[i].detectableLift, want, 1e-6));
});

test('weeksTable follows alpha and the number of versions', () => {
  const loose = weeksTable({ weeklyVisitors: 20000, weeklyOrders: 600, alpha: 0.1, weeks: 2 });
  assert.equal(loose.length, 2);
  close(loose[0].detectableLift, 0.20982630348815678, 1e-6); close(loose[1].detectableLift, 0.1462972190546158, 1e-6);
  const three = weeksTable({ weeklyVisitors: 20000, weeklyOrders: 600, versions: 3, weeks: 3 });
  [0.32664090260163847, 0.2261125110725343, 0.1828829852891597].forEach((want, i) => close(three[i].detectableLift, want, 1e-6));
  assert.equal(three[0].visitorsPerVersion, 6666);
});

test('weeksTable sorts each week into a band', () => {
  const rows = weeksTable({ weeklyVisitors: 20000, weeklyOrders: 600 });
  assert.deepEqual(rows.map(row => row.band), ['coarse', 'coarse', 'coarse', 'coarse', 'coarse', 'medium']);
  assert.equal(weeksTable({ weeklyVisitors: 400000, weeklyOrders: 12000, weeks: 1 })[0].band, 'medium');
  assert.equal(weeksTable({ weeklyVisitors: 2000000, weeklyOrders: 60000, weeks: 1 })[0].band, 'fine');
  const tiny = weeksTable({ weeklyVisitors: 40, weeklyOrders: 30, weeks: 1 })[0];
  assert.equal(tiny.detectableLift, null);
  assert.equal(tiny.band, 'none');
});

test('weeksTable rejects impossible traffic', () => {
  assert.throws(() => weeksTable({ weeklyVisitors: 0, weeklyOrders: 0 }), RangeError);
  assert.throws(() => weeksTable({ weeklyVisitors: 100, weeklyOrders: 200 }), RangeError);
  assert.throws(() => weeksTable({ weeklyVisitors: 20000, weeklyOrders: 600, weeks: 0 }), RangeError);
});

test('moneyImpact turns the difference into money per month, as a range', () => {
  const money = moneyImpact(a, b, { days: 28, orderValue: 60 });
  close(money.monthlyVisitors, monthlyVisitors, 1e-12);
  close(money.perMonth.measured, 0.008 * monthlyVisitors * 60, 1e-9);
  close(money.perMonth.low, 0.000897678966260489 * monthlyVisitors * 60, 1e-9);
  close(money.perMonth.high, 0.015102321033739511 * monthlyVisitors * 60, 1e-9);
  close(money.ordersPerMonth.measured, 0.008 * monthlyVisitors, 1e-9);
});

test('moneyImpact adds up the months and says what it assumes', () => {
  const money = moneyImpact(a, b, { days: 28, orderValue: 60 });
  assert.equal(money.months, 6);
  close(money.total.measured, 6 * 0.008 * monthlyVisitors * 60, 1e-9);
  close(moneyImpact(a, b, { days: 28, orderValue: 60, months: 12 }).total.low, 12 * 0.000897678966260489 * monthlyVisitors * 60, 1e-9);
  assert.ok(money.assumptions.length >= 3);
});

test('moneyImpact scales up when only a share of the traffic was in the test', () => {
  const half = moneyImpact(a, b, { days: 28, orderValue: 60, trafficShare: 0.5 });
  close(half.monthlyVisitors, 2 * monthlyVisitors, 1e-12);
  close(moneyImpact(a, b, { days: 28, orderValue: 60, monthlyVisitors: 50000 }).perMonth.measured, 0.008 * 50000 * 60, 1e-9);
});

test('moneyImpact gives the chance of a loss and of reaching a target', () => {
  const money = moneyImpact(a, b, { days: 28, orderValue: 60, target: 0.002 * monthlyVisitors * 60 });
  close(money.chanceOfLoss, 1 - 0.9864166252374029, 1e-6);
  close(money.chanceOfTarget, 0.951227738557861, 1e-6);
  assert.equal(moneyImpact(a, b, { days: 28, orderValue: 60 }).chanceOfTarget, null);
});

test('moneyImpact shows a range that crosses zero when the test is flat', () => {
  const flat = moneyImpact(group(9000, 450), group(9000, 455), { days: 14, orderValue: 40 });
  assert.ok(flat.perMonth.low < 0 && flat.perMonth.high > 0);
});

test('moneyImpact needs the days and the order value', () => {
  assert.throws(() => moneyImpact(a, b, { orderValue: 60 }), RangeError);
  assert.throws(() => moneyImpact(a, b, { days: 28 }), RangeError);
  assert.throws(() => moneyImpact(a, b, { days: 28, orderValue: 60, trafficShare: 1.5 }), RangeError);
  assert.throws(() => moneyImpact(a, b, { days: 28, orderValue: '60' }), RangeError);
});

test('programImpact adds up the winners of a test program month by month', () => {
  const wins = [{ month: 1, perMonth: 1000 }, { month: 3, perMonth: 2000 }];
  const program = programImpact(wins, { months: 6, discount: 0.25, lifetime: 3, decay: 0 });
  assert.deepEqual(program.perMonth, [750, 750, 2250, 1500, 1500, 0]);
  assert.deepEqual(program.cumulative, [750, 1500, 3750, 5250, 6750, 6750]);
  assert.equal(program.total, 6750);
});

test('programImpact lets a win fade after launch', () => {
  const wins = [{ month: 1, perMonth: 1000 }, { month: 3, perMonth: 2000 }];
  const program = programImpact(wins, { months: 6, discount: 0.25, lifetime: 3, decay: 0.5 });
  assert.deepEqual(program.perMonth, [750, 375, 1687.5, 750, 375, 0]);
  assert.equal(program.total, 3937.5);
});

test('programImpact rejects impossible settings', () => {
  assert.throws(() => programImpact([{ month: 0, perMonth: 100 }]), RangeError);
  assert.throws(() => programImpact([{ month: 1, perMonth: 100 }], { discount: 1.2 }), RangeError);
  assert.throws(() => programImpact([{ month: 1, perMonth: 100 }], { decay: -0.1 }), RangeError);
  assert.throws(() => programImpact([{ month: 1, perMonth: '100' }]), RangeError);
});

test('presets carry the settings of the two common ways to read a test', () => {
  assert.deepEqual(presets.shop, { alpha: 0.1, power: 0.8, bar: 0.8 });
  assert.deepEqual(presets.strict, { alpha: 0.05, power: 0.8, bar: 0.95 });
  const { alpha, power, bar } = presets.shop;
  assert.equal(sampleSize({ baseline: 0.05, lift: 0.2, alpha, power }), 6426);
  assert.equal(bayesVerdict([a, b], { needed: 5000, bar }).verdict, 'B wins');
  assert.ok(Object.isFrozen(presets) && Object.isFrozen(presets.shop));
});
