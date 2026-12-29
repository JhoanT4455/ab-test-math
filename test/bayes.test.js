import test from 'node:test';
import assert from 'node:assert/strict';
import { chanceToWin, chanceOfLift, bayesVerdict, compare } from '../src/index.js';

// Reference values: a dense Simpson grid written in Python (standard library only), checked there against
// a closed formula for whole-number priors. The library uses another method (continued fraction, Gauss-Legendre).
const near = (got, want, gap) => assert.ok(Math.abs(got - want) <= gap, `${got} is not within ${gap} of ${want}`);
const group = (visitors, orders) => ({ visitors, orders });
const pair = [group(5000, 150), group(5000, 190)];
const four = [group(9000, 450), group(9000, 560), group(9000, 455), group(9000, 510)];

test('chanceToWin gives the chance that the new version beats the control', () => {
  const [control, version] = chanceToWin(pair);
  near(version.chanceToBeatControl, 0.9864166252374029, 1e-8);
  near(version.chanceToBeBest, 0.9864166252327058, 1e-8);
  near(control.chanceToBeBest, 0.013583374770259898, 1e-8);
  assert.equal(control.chanceToBeatControl, null);
});

test('chanceToWin gives the rate you expect to lose with each choice', () => {
  const [control, version] = chanceToWin(pair);
  near(control.expectedLoss, 0.00801569859893712, 1e-9);
  near(version.expectedLoss, 1.7298279001105865e-05, 1e-10);
});

test('chanceToWin gives the likely range of the lift', () => {
  const [control, version] = chanceToWin(pair);
  near(version.liftInterval[0], 0.02692939628244062, 1e-5);
  near(version.liftInterval[1], 0.5645145163192922, 1e-5);
  assert.equal(control.liftInterval, null);
  const narrow = chanceToWin(pair, { level: 0.8 })[1].liftInterval;
  assert.ok(narrow[0] > version.liftInterval[0] && narrow[1] < version.liftInterval[1]);
});

test('chanceToWin with a uniform prior matches the closed formula', () => {
  near(chanceToWin(pair, { prior: 'uniform' })[1].chanceToBeatControl, 0.9863067804073538, 1e-9);
  near(chanceToWin([group(20, 2), group(40, 9)], { prior: [1, 1] })[1].chanceToBeatControl, 0.8566406109777607, 1e-9);
});

test('chanceToWin handles four versions', () => {
  const rows = chanceToWin(four);
  [8.722375000736782e-05, 0.9423116322683748, 0.00017874064674919696, 0.057422403309656624]
    .forEach((want, i) => near(rows[i].chanceToBeBest, want, 1e-8));
  near(rows.reduce((sum, row) => sum + row.chanceToBeBest, 0), 1, 1e-8);
  [0.9998185656597899, 0.5677051090561217, 0.9767459423433839].forEach((want, i) => near(rows[i + 1].chanceToBeatControl, want, 1e-8));
  [0.012307731708738223, 8.686736033249043e-05, 0.011752237874719781, 0.005641805700516915]
    .forEach((want, i) => near(rows[i].expectedLoss, want, 1e-9));
});

test('chanceToWin works with no orders and with tiny samples', () => {
  near(chanceToWin([group(200, 0), group(200, 5)])[1].chanceToBeatControl, 0.9933785770749436, 1e-8);
  near(chanceToWin([group(200, 0), group(200, 5)], { prior: 'uniform' })[1].chanceToBeatControl, 0.9849550854398827, 1e-9);
  near(chanceToWin([group(20, 2), group(40, 9)])[1].chanceToBeatControl, 0.8833943364532356, 1e-8);
});

test('with a lot of data the chance to win is one minus the one-sided p value', () => {
  const a = group(100000, 5000), b = group(100000, 5200);
  const chance = chanceToWin([a, b])[1].chanceToBeatControl;
  near(chance, 0.9789665104740822, 1e-7);
  near(chance, 1 - compare(a, b, { sides: 1 }).pValue, 2e-3);
});

test('chanceToWin rejects bad input', () => {
  assert.throws(() => chanceToWin([group(100, 5)]), RangeError);
  assert.throws(() => chanceToWin(pair, { prior: 'flat' }), RangeError);
  assert.throws(() => chanceToWin(pair, { prior: [0.1, 1] }), RangeError);
  assert.throws(() => chanceToWin(pair, { level: 1 }), RangeError);
  assert.throws(() => chanceToWin([group(100, 5), group(100, 200)]), RangeError);
});

test('chanceOfLift gives the chance of at least a given lift or difference', () => {
  near(chanceOfLift(...pair), 0.9864166252374029, 1e-8);
  near(chanceOfLift(...pair, { lift: 0.1 }), 0.9059047136738999, 1e-6);
  near(chanceOfLift(...pair, { difference: 0.002 }), 0.951227738557861, 1e-6);
  assert.throws(() => chanceOfLift(...pair, { lift: -1 }), RangeError);
});

test('bayesVerdict names the winner only above the bar', () => {
  const win = bayesVerdict([group(9000, 450), group(9000, 560)], { needed: 8000, days: 21 });
  assert.equal(win.verdict, 'B wins');
  assert.equal(win.best, 1);
  assert.deepEqual(win.checks.map(item => item.status), ['pass', 'pass', 'pass', 'pass']);
  assert.equal(bayesVerdict([group(9000, 560), group(9000, 450)], { needed: 8000 }).verdict, 'A wins');
  assert.equal(bayesVerdict([group(9000, 450), group(9000, 455)], { needed: 8000 }).verdict, 'no winner');
});

test('bayesVerdict lets the team choose a stricter bar', () => {
  assert.equal(bayesVerdict(pair, { needed: 5000, bar: 0.95 }).verdict, 'B wins');
  assert.equal(bayesVerdict(pair, { needed: 5000, bar: 0.99 }).verdict, 'no winner');
  assert.throws(() => bayesVerdict(pair, { needed: 5000, bar: 0.3 }), RangeError);
  assert.throws(() => bayesVerdict(pair, { needed: 5000, bar: 1 }), RangeError);
});

test('bayesVerdict says what the bar costs', () => {
  near(bayesVerdict(pair, { needed: 5000 }).falseWinnerRate, 0.2, 1e-12);
  near(bayesVerdict(pair, { needed: 5000, bar: 0.95 }).falseWinnerRate, 0.05, 1e-12);
  assert.equal(bayesVerdict(four, { needed: 8000 }).falseWinnerRate, null);
});

test('bayesVerdict runs the same data checks before it reads', () => {
  assert.throws(() => bayesVerdict(pair), RangeError);
  assert.equal(bayesVerdict([group(9000, 450), group(12000, 800)], { needed: 8000 }).verdict, 'invalid');
  const early = bayesVerdict(pair, { needed: 20000 });
  assert.equal(early.verdict, 'keep running');
  near(early.progress, 0.25, 1e-12);
  assert.equal(bayesVerdict(pair, { needed: 5000, days: 9 }).verdict, 'keep running');
});

test('bayesVerdict names any version by its letter', () => {
  assert.equal(bayesVerdict(four, { needed: 8000 }).verdict, 'B wins');
  assert.equal(bayesVerdict(four, { needed: 8000, bar: 0.95 }).verdict, 'no winner');
  assert.equal(bayesVerdict([group(9000, 450), group(9000, 455), group(9000, 560)], { needed: 8000 }).verdict, 'C wins');
});
