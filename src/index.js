/** Log of the gamma function (Lanczos approximation, g = 7). */
function logGamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let sum = c[0];
  for (let i = 1; i < 9; i++) sum += c[i] / (x + i);
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Upper regularized incomplete gamma function Q(a, x). A series below a + 1, a continued fraction above it. */
function gammaQ(a, x) {
  if (x <= 0) return 1;
  const scale = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a, sum = term;
    for (let n = 1; n < 1000 && Math.abs(term) > Math.abs(sum) * 1e-16; n++) { term *= x / (a + n); sum += term; }
    return 1 - sum * scale;
  }
  const tiny = 1e-300;
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-16) break;
  }
  return h * scale;
}

/** Normal CDF. Keeps its relative precision in the tails, so a p value of 1e-12 is still a real number. */
export function normalCdf(z) {
  const tail = 0.5 * gammaQ(0.5, (z * z) / 2);
  return z < 0 ? tail : 1 - tail;
}

/** Inverse normal CDF, by bisection on the lower tail. */
export function normalQuantile(p) {
  if (!(p > 0 && p < 1)) throw new RangeError('p must be between 0 and 1');
  if (p === 0.5) return 0;
  if (p > 0.5) return -normalQuantile(1 - p);
  let low = -40, high = 0;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (normalCdf(mid) < p) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

/** Upper tail of the chi-squared distribution: the p value of a chi-squared statistic. */
export function chiSquareP(chi2, df) {
  if (!(chi2 >= 0)) throw new RangeError('chi2 must be zero or more');
  if (!Number.isInteger(df) || df < 1) throw new RangeError('df must be a positive integer');
  return gammaQ(df / 2, chi2 / 2);
}

function checkGroup({ visitors, orders }, name) {
  if (!Number.isInteger(visitors) || visitors <= 0) throw new RangeError(`${name}: visitors must be a positive integer`);
  if (!Number.isInteger(orders) || orders < 0 || orders > visitors) throw new RangeError(`${name}: orders must be between 0 and visitors`);
}

/** Checks the inputs of a plan and returns the two rates and the bar for each comparison with the control. */
function readPlan({ baseline, lift, alpha = 0.05, power = 0.8, sides = 2, versions = 2, correct = true }) {
  // Text from a form field would be glued, not added ('0.2' gives 1 + '0.2' = '10.2'), and the answer would be silently wrong.
  if (![baseline, lift, alpha, power].every(Number.isFinite)) throw new RangeError('baseline, lift, alpha and power must be numbers, not text');
  const p1 = baseline, p2 = baseline * (1 + lift);
  if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1) || lift === 0) throw new RangeError('baseline and lift give an impossible rate');
  if (!(alpha > 0 && alpha < 1)) throw new RangeError('alpha must be between 0 and 1');
  if (!(power > 0 && power < 1)) throw new RangeError('power must be between 0 and 1');
  if (sides !== 1 && sides !== 2) throw new RangeError('sides must be 1 or 2');
  if (!Number.isInteger(versions) || versions < 2) throw new RangeError('versions must be a whole number, 2 or more');
  // More versions mean more comparisons with the control, and more chances for a false winner (Bonferroni).
  return { p1, p2, power, sides, versions, alphaPerComparison: correct ? alpha / (versions - 1) : alpha };
}

/** Visitors the control needs when the other version gets `ratio` times its traffic. Not rounded. */
function visitorsNeeded(p1, p2, alpha, power, sides, ratio = 1) {
  const zA = normalQuantile(1 - alpha / sides), zB = normalQuantile(power);
  const avg = (p1 + ratio * p2) / (1 + ratio);
  const top = zA * Math.sqrt((1 + 1 / ratio) * avg * (1 - avg)) + zB * Math.sqrt(p1 * (1 - p1) + (p2 * (1 - p2)) / ratio);
  return top ** 2 / (p2 - p1) ** 2;
}

/**
 * Visitors needed per version, for an equal split. `lift` is relative: 0.1 means +10%.
 * With more than two versions the bar gets stricter, unless `correct` is false.
 */
export function sampleSize(options) {
  const { p1, p2, alphaPerComparison, power, sides } = readPlan(options);
  return Math.ceil(visitorsNeeded(p1, p2, alphaPerComparison, power, sides));
}

/**
 * The full plan: visitors per version, days of traffic, and the days to run.
 * A test runs in full weeks, because weekdays and weekends buy differently, and never less than `minDays`.
 * `split` is the planned split in any unit. The first version is the control.
 */
export function plan({ dailyVisitors, split, minDays = 14, ...options }) {
  const { p1, p2, alphaPerComparison, power, sides, versions } = readPlan(options);
  const shares = split ?? new Array(versions).fill(1);
  if (shares.length !== versions || !shares.every(w => w > 0)) throw new RangeError('split needs one positive share per version');
  if (!(dailyVisitors > 0)) throw new RangeError('dailyVisitors must be more than zero');
  // The control must be big enough for its hardest comparison. Every other version follows its share.
  const control = Math.max(...shares.slice(1).map(w => visitorsNeeded(p1, p2, alphaPerComparison, power, sides, w / shares[0])));
  const perVersion = shares.map(w => Math.ceil((control * w) / shares[0]));
  const allShares = shares.reduce((sum, w) => sum + w, 0);
  const days = Math.ceil(Math.max(...perVersion.map((n, i) => (n * allShares) / (dailyVisitors * shares[i]))));
  const runDays = Math.ceil(Math.max(days, minDays) / 7) * 7;
  return { perVersion, total: perVersion.reduce((sum, n) => sum + n, 0), days, weeks: runDays / 7, runDays, alphaPerComparison };
}

/**
 * The smallest relative lift that this many visitors per version can find. The inverse of sampleSize.
 * Returns null when even the biggest possible lift would stay hidden.
 */
export function detectableLift({ baseline, visitors, ...options }) {
  if (!(visitors > 0)) throw new RangeError('visitors must be more than zero');
  const needs = lift => {
    const { p1, p2, alphaPerComparison, power, sides } = readPlan({ ...options, baseline, lift });
    return visitorsNeeded(p1, p2, alphaPerComparison, power, sides);
  };
  let low = 0, high = ((1 - baseline) / baseline) * (1 - 1e-12);
  if (needs(high) > visitors) return null;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (needs(mid) > visitors) low = mid; else high = mid;
  }
  return high;
}

/**
 * Sample ratio mismatch: did each version get the share of visitors that was planned?
 * Chi-squared goodness of fit. Takes two numbers, or a list of visitors per version.
 * `split` is the planned split in any unit ([1, 1], [4, 1], [50, 25, 25]). The default is an equal split.
 * `status` is 'broken' below `threshold` (stop and find the cause before you read the test), 'watch' below `watch`
 * (look for a cause, the result can still be read), 'too few' when the counts are too small to judge, or 'ok'.
 */
export function sampleRatio(counts, second, third) {
  const twoNumbers = typeof counts === 'number';
  const visitors = twoNumbers ? [counts, second] : counts;
  const { split = visitors.map(() => 1), threshold = 0.001, watch = 0.01 } = (twoNumbers ? third : second) ?? {};
  if (!Array.isArray(visitors) || visitors.length < 2) throw new RangeError('sampleRatio needs the visitors of at least two versions');
  if (!visitors.every(n => Number.isInteger(n) && n >= 0)) throw new RangeError('visitors must be whole numbers, zero or more');
  if (split.length !== visitors.length || !split.every(w => w > 0)) throw new RangeError('split needs one positive share per version');
  const total = visitors.reduce((sum, n) => sum + n, 0), shares = split.reduce((sum, w) => sum + w, 0);
  if (total === 0) throw new RangeError('no visitors yet');
  const expected = split.map(w => (total * w) / shares);
  const chi2 = visitors.reduce((sum, n, i) => sum + (n - expected[i]) ** 2 / expected[i], 0);
  const df = visitors.length - 1, pValue = chiSquareP(chi2, df);
  const reliable = total >= 100 && expected.every(e => e >= 5);
  const status = !reliable ? 'too few' : pValue < threshold ? 'broken' : pValue < watch ? 'watch' : 'ok';
  return { pValue, ok: pValue >= threshold, status, chi2, df, expected, threshold, reliable };
}

function checkTest(alpha, sides) {
  if (!(alpha > 0 && alpha < 1)) throw new RangeError('alpha must be between 0 and 1');
  if (sides !== 1 && sides !== 2) throw new RangeError('sides must be 1 or 2');
}

/**
 * Two conversion rates side by side: A is the control, B is the new version.
 * `pValue` is the z test, the number most tools show. `exactP` is Fisher's exact test, which also holds with few orders.
 * `interval` is the range of the difference in rate, `liftInterval` the range of the relative lift (log method).
 * `sides: 2` asks "is there a difference?". `sides: 1` asks only "is B better?", and its ranges are the 1 - 2 * alpha ones.
 */
export function compare(a, b, { alpha = 0.05, sides = 2 } = {}) {
  checkGroup(a, 'A'); checkGroup(b, 'B'); checkTest(alpha, sides);
  const rA = a.orders / a.visitors, rB = b.orders / b.visitors, diff = rB - rA;
  const pooled = (a.orders + b.orders) / (a.visitors + b.visitors);
  const se0 = Math.sqrt(pooled * (1 - pooled) * (1 / a.visitors + 1 / b.visitors));
  const z = se0 === 0 ? 0 : diff / se0;
  const pValue = se0 === 0 ? 1 : sides === 2 ? 2 * normalCdf(-Math.abs(z)) : normalCdf(-z);
  const se = Math.sqrt((rA * (1 - rA)) / a.visitors + (rB * (1 - rB)) / b.visitors);
  const width = normalQuantile(1 - alpha / sides);
  // A ratio of two rates is lopsided, so its range is built on the log scale. It needs orders in both versions.
  const seLog = Math.sqrt((1 - rA) / a.orders + (1 - rB) / b.orders);
  const liftInterval = a.orders && b.orders ? [-1, 1].map(sign => (rB / rA) * Math.exp(sign * width * seLog) - 1) : null;
  return {
    rateA: rA, rateB: rB, lift: rA === 0 ? null : diff / rA, z, pValue, exactP: exactP(a, b, { sides }),
    interval: [diff - width * se, diff + width * se], liftInterval,
  };
}

/**
 * A control against several new versions. Every extra version is one more chance for a false winner,
 * so the exact p values are corrected (`adjustedP`, Holm by default) and the ranges are widened to share one error budget.
 * `significant` is the corrected answer: adjustedP below alpha.
 */
export function compareMany(control, versions, { alpha = 0.05, sides = 2, method = 'holm' } = {}) {
  if (!Array.isArray(versions) || versions.length === 0) throw new RangeError('compareMany needs at least one version next to the control');
  const rows = versions.map(version => compare(control, version, { alpha: alpha / versions.length, sides }));
  const adjusted = adjust(rows.map(row => row.exactP), method);
  return rows.map((row, i) => ({ ...row, adjustedP: adjusted[i], significant: adjusted[i] < alpha }));
}

/** The checks every read starts with, in the order they can spoil a test. The versions must be valid already. */
function dataChecks(versions, { needed, split = versions.map(() => 1), days, minDays = 14, minOrders = 100 }) {
  const planned = Array.isArray(needed) ? needed : versions.map(() => needed);
  if (planned.length !== versions.length || !planned.every(n => Number.isFinite(n) && n > 0)) throw new RangeError('needed is the planned sample: one number, or one per version');
  if (days !== undefined && !(Number.isFinite(days) && days > 0)) throw new RangeError('days must be more than zero');
  const progress = Math.min(1, ...versions.map((version, i) => version.visitors / planned[i]));
  const check = (name, status, messages) => ({ name, status, message: messages[status] });
  const checks = [
    check('split', { ok: 'pass', watch: 'warn', broken: 'fail', 'too few': 'wait' }[sampleRatio(versions.map(version => version.visitors), { split }).status], {
      pass: 'The traffic split matches the plan', warn: 'The traffic split is a little off, look for the cause',
      fail: 'The traffic split is broken', wait: 'Too few visitors to check the traffic split',
    }),
    check('sample', progress < 1 ? 'wait' : 'pass', { pass: 'The planned sample is reached', wait: 'The planned sample is not reached' }),
    check('days', days === undefined ? 'skip' : days < minDays ? 'wait' : days % 7 ? 'warn' : 'pass', {
      skip: 'The days were not given', wait: `The test ran less than ${minDays} days`,
      warn: 'The test did not run in full weeks, so some weekdays count more than others', pass: 'The test ran in full weeks',
    }),
    check('orders', Math.min(...versions.map(version => version.orders)) < minOrders ? 'warn' : 'pass', {
      warn: `A version has fewer than ${minOrders} orders, so the result can still move a lot`, pass: `Every version has at least ${minOrders} orders`,
    }),
  ];
  return {
    checks, progress, warnings: checks.filter(item => item.status === 'warn').map(item => item.message),
    failed: checks.find(item => item.status === 'fail'), waiting: checks.find(item => item.status === 'wait'),
  };
}

/**
 * One word for the team, the reason, and the list of checks behind it.
 * The checks run in the order they can spoil a test: traffic split, planned sample, days, orders.
 * A check can 'pass', 'warn' (read with care), 'wait' (keep running), 'fail' (do not read) or 'skip' (not given).
 * `needed` is the sample planned before the test (see plan): one number, or one per version with a `split`.
 * A winner needs both: an exact p value below alpha, and a range of the difference that leaves zero out.
 * `detectable` is the smallest lift this sample could find, so "no winner" is never read as "no effect".
 */
export function verdict(a, b, { alpha = 0.05, sides = 2, power = 0.8, ...planOfTheTest } = {}) {
  const result = compare(a, b, { alpha, sides });
  const { failed, waiting, checks, warnings, progress } = dataChecks([a, b], planOfTheTest);
  const clear = result.exactP < alpha && (result.interval[0] > 0 || result.interval[1] < 0);
  const [word, reason] = failed ? ['invalid', failed.message]
    : waiting ? ['keep running', waiting.message]
    : !clear ? ['no winner', 'The difference can be chance']
    : [result.rateB > result.rateA ? 'B wins' : 'A wins', 'Planned sample reached and the difference is significant'];
  // An uneven split finds as much as an even split of this size (same total of 1 / visitors).
  const evenSize = (2 * a.visitors * b.visitors) / (a.visitors + b.visitors);
  const detectable = result.rateA > 0 && result.rateA < 1
    ? detectableLift({ baseline: result.rateA, visitors: evenSize, alpha, power, sides }) : null;
  return { verdict: word, reason, ...result, checks, warnings, progress, detectable };
}

/**
 * Fisher's exact test. It gives the same answer as shuffling the orders between the two versions
 * in every possible way. The z test is an approximation that needs many orders. This one does not.
 * `sides: 1` is the chance that B gets at least its orders when both versions are equal.
 */
export function exactP(a, b, { sides = 2 } = {}) {
  checkGroup(a, 'A'); checkGroup(b, 'B'); checkTest(0.05, sides);
  const orders = a.orders + b.orders;
  const low = Math.max(0, orders - b.visitors), high = Math.min(a.visitors, orders);
  // How much more likely "x + 1 orders in A" is than "x orders in A", with the same totals.
  const step = x => ((a.visitors - x) * (orders - x)) / ((x + 1) * (b.visitors - orders + x + 1));
  // Every possible table gets a weight relative to the observed one. Tables that are no more likely count as "as extreme".
  let more = 0, fewer = 0, extreme = 1;
  const count = weight => { if (weight <= 1 + 1e-7) extreme += weight; return weight; };
  for (let x = a.orders, weight = 1; x < high && weight > 0; x++) more += count(weight *= step(x));
  for (let x = a.orders, weight = 1; x > low && weight > 0; x--) fewer += count(weight /= step(x - 1));
  // One direction: B has at least its orders exactly when A has at most its own.
  return Math.min(1, (sides === 1 ? 1 + fewer : extreme) / (1 + more + fewer));
}

/**
 * Corrects a list of p values for several comparisons, so that more versions do not mean more false winners.
 * 'holm' (default) is never weaker than 'bonferroni'. The order of the list is kept.
 */
export function adjust(pValues, method = 'holm') {
  if (!pValues.every(p => p >= 0 && p <= 1)) throw new RangeError('p values must be between 0 and 1');
  const count = pValues.length;
  if (method === 'bonferroni') return pValues.map(p => Math.min(1, p * count));
  if (method !== 'holm') throw new RangeError("method must be 'holm' or 'bonferroni'");
  const smallestFirst = pValues.map((_, index) => index).sort((i, j) => pValues[i] - pValues[j]);
  const adjusted = new Array(count);
  let highest = 0;
  smallestFirst.forEach((index, rank) => {
    highest = Math.max(highest, Math.min(1, pValues[index] * (count - rank)));
    adjusted[index] = highest;
  });
  return adjusted;
}

/**
 * Regularized incomplete beta function: the chance that a Beta(a, b) value is below x. `rest` is 1 - x.
 * A continued fraction, used on the side where it converges fast.
 */
function betaCdf(a, b, x, rest = 1 - x) {
  if (x <= 0) return 0;
  if (rest <= 0) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaCdf(b, a, rest, x);
  const tiny = 1e-300, rounds = 1000 + 20 * Math.sqrt(a + b);
  let c = 1, d = 1 / Math.max(1 - ((a + b) * x) / (a + 1), tiny), h = d;
  const fold = term => {
    d = 1 + term * d; if (Math.abs(d) < tiny) d = tiny;
    c = 1 + term / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    return d * c;
  };
  for (let m = 1; m < rounds; m++) {
    fold((m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)));
    if (Math.abs(fold((-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))) - 1) < 1e-15) break;
  }
  return (h / a) * Math.exp(a * Math.log(x) + b * Math.log(rest) + logGamma(a + b) - logGamma(a) - logGamma(b));
}

/** Points and weights of the 16-point Gauss-Legendre rule on -1..1, found with Newton's method. */
const GAUSS = Array.from({ length: 16 }, (_, i) => {
  let x = Math.cos((Math.PI * (i + 0.75)) / 16.5), slope = 1;
  for (let round = 0; round < 50; round++) {
    let before = 1, value = x;
    for (let k = 2; k <= 16; k++) [before, value] = [value, ((2 * k - 1) * x * value - (k - 1) * before) / k];
    slope = (16 * (x * value - before)) / (x * x - 1);
    x -= value / slope;
  }
  return [x, 2 / ((1 - x * x) * slope * slope)];
});

/**
 * Integral of fn(angle) over 0..90 degrees, where rate = sin(angle) squared. On that scale every version has
 * about the same width whatever its rate, and a version with no orders has no spike at zero.
 * `marks` are the rates where something happens: the pieces between them are smooth, and each gets 16 points.
 */
function integrate(fn, marks) {
  const angles = [...new Set([0, 1, ...marks.filter(x => x > 0 && x < 1)])].sort((p, q) => p - q).map(x => Math.asin(Math.sqrt(x)));
  let total = 0;
  for (let i = 1; i < angles.length; i++) {
    const half = (angles[i] - angles[i - 1]) / 2, middle = (angles[i] + angles[i - 1]) / 2;
    for (const [point, weight] of GAUSS) total += weight * half * fn(middle + half * point);
  }
  return total;
}

const WIDTHS = [-12, -8, -6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 8, 12];
const letter = index => String.fromCharCode(65 + index);

function readPrior(prior) {
  const pair = prior === 'jeffreys' ? [0.5, 0.5] : prior === 'uniform' ? [1, 1] : prior;
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(n => Number.isFinite(n) && n >= 0.5)) {
    throw new RangeError("prior must be 'jeffreys', 'uniform' or two numbers of 0.5 or more");
  }
  return pair;
}

/** What we believe about a version's true rate after the data: a Beta curve. `marks` cover it 12 widths each way. */
function posterior(version, name, [priorA, priorB]) {
  checkGroup(version, name);
  const a = version.orders + priorA, b = version.visitors - version.orders + priorB;
  const centre = Math.asin(Math.sqrt(a / (a + b))), width = 0.5 / Math.sqrt(a + b);
  return {
    a, b, mean: a / (a + b), scale: Math.LN2 + logGamma(a + b) - logGamma(a) - logGamma(b),
    marks: WIDTHS.map(k => Math.sin(Math.min(Math.PI / 2, Math.max(0, centre + k * width))) ** 2),
  };
}

/** Height of the curve at an angle. */
const height = (curve, angle) =>
  Math.exp(curve.scale + (2 * curve.a - 1) * Math.log(Math.sin(angle)) + (2 * curve.b - 1) * Math.log(Math.cos(angle)));

/** The chance that the version's true rate is above ratio * the control's true rate + shift. */
function chanceAbove(control, version, ratio, shift) {
  return integrate(angle => {
    const weight = height(control, angle);
    if (weight < 1e-30) return 0;
    const bar = ratio * Math.sin(angle) ** 2 + shift;
    return weight * (1 - betaCdf(version.a, version.b, bar, 1 - bar));
  }, [...control.marks, ...version.marks.map(x => (x - shift) / ratio)]);
}

/** The lift that the version beats with this chance. */
function liftWithChance(control, version, chance) {
  let low = -1, high = 1;
  while (high < 1e12 && chanceAbove(control, version, 1 + high, 0) > chance) high *= 2;
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (chanceAbove(control, version, 1 + middle, 0) > chance) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

/**
 * The Bayesian read of a control (first) and one or more new versions. No random draws: the same input
 * always gives the same answer, to about eight decimals.
 * For each version: `chanceToBeBest`, `chanceToBeatControl`, `expectedLoss` (the rate you expect to give up
 * if you pick it and another one is really better) and `liftInterval` (where the true lift is with chance `level`).
 * `prior` is what you assume before the data: 'jeffreys' (default), 'uniform', or [orders, misses] from past tests.
 */
export function chanceToWin(versions, { prior = 'jeffreys', level = 0.95 } = {}) {
  if (!Array.isArray(versions) || versions.length < 2) throw new RangeError('chanceToWin needs a control and at least one version');
  if (!(level > 0 && level < 1)) throw new RangeError('level must be between 0 and 1');
  const start = readPrior(prior);
  const curves = versions.map((version, i) => posterior(version, letter(i), start));
  const marks = curves.flatMap(curve => curve.marks), control = curves[0], tail = (1 - level) / 2;
  const allBelow = (list, x, rest) => list.reduce((chance, curve) => chance * betaCdf(curve.a, curve.b, x, rest), 1);
  // The mean of the best true rate: add up the chance that the best one is above each rate.
  const bestRate = integrate(angle => (1 - allBelow(curves, Math.sin(angle) ** 2, Math.cos(angle) ** 2)) * Math.sin(2 * angle), marks);
  return curves.map((curve, i) => {
    const others = curves.filter(other => other !== curve);
    return {
      rate: versions[i].orders / versions[i].visitors,
      chanceToBeBest: integrate(angle => {
        const weight = height(curve, angle);
        return weight < 1e-30 ? 0 : weight * allBelow(others, Math.sin(angle) ** 2, Math.cos(angle) ** 2);
      }, marks),
      chanceToBeatControl: i ? chanceAbove(control, curve, 1, 0) : null,
      expectedLoss: bestRate - curve.mean,
      liftInterval: i ? [liftWithChance(control, curve, 1 - tail), liftWithChance(control, curve, tail)] : null,
    };
  });
}

/**
 * The chance that B beats A by at least this much: a relative `lift` (0.05 is +5%), a `difference` in rate
 * (0.002 is +0.2 points), or both. With the defaults it is the plain chance that B is better.
 */
export function chanceOfLift(a, b, { lift = 0, difference = 0, prior = 'jeffreys' } = {}) {
  if (!(lift > -1 && lift < Infinity) || !Number.isFinite(difference)) throw new RangeError('lift must be above -1 and difference must be a number');
  const start = readPrior(prior);
  return chanceAbove(posterior(a, 'A', start), posterior(b, 'B', start), 1 + lift, difference);
}

/**
 * One word from the Bayesian read, after the same data checks as `verdict`.
 * A version wins when its chance to be the best reaches `bar`. 0.8 is common in online shops, 0.95 is strict.
 * `falseWinnerRate` is the price of the bar, in plain numbers: with two versions and one look at the planned
 * sample, a new version that changes nothing is still named the winner in that share of tests.
 */
export function bayesVerdict(versions, { bar = 0.8, prior = 'jeffreys', level = 0.95, ...planOfTheTest } = {}) {
  if (!(bar > 0.5 && bar < 1)) throw new RangeError('bar must be between 0.5 and 1');
  const rows = chanceToWin(versions, { prior, level });
  const { failed, waiting, ...checked } = dataChecks(versions, planOfTheTest);
  const best = rows.reduce((top, row, i) => (row.chanceToBeBest > rows[top].chanceToBeBest ? i : top), 0);
  const [word, reason] = failed ? ['invalid', failed.message]
    : waiting ? ['keep running', waiting.message]
    : rows[best].chanceToBeBest < bar ? ['no winner', 'No version reaches the bar']
    : [`${letter(best)} wins`, 'Planned sample reached and the chance to be the best is above the bar'];
  return { verdict: word, reason, versions: rows, best, bar, falseWinnerRate: versions.length === 2 ? 1 - bar : null, ...checked };
}

/**
 * How long to run. For each week: the visitors per version by then, and the smallest lift the test could find.
 * Use it before a test, with the traffic and orders of a normal week.
 * `band` sorts the weeks: 'fine' finds lifts under 5%, 'medium' under 10%, 'coarse' only bigger ones, 'none' nothing.
 */
export function weeksTable({ weeklyVisitors, weeklyOrders, weeks = 6, versions = 2, ...options }) {
  if (!(weeklyVisitors > 0 && weeklyOrders > 0 && weeklyOrders < weeklyVisitors)) throw new RangeError('weeklyOrders must be above zero and below weeklyVisitors');
  if (!Number.isInteger(weeks) || weeks < 1) throw new RangeError('weeks must be a whole number, 1 or more');
  return Array.from({ length: weeks }, (_, i) => {
    const visitors = (weeklyVisitors * (i + 1)) / versions;
    const lift = detectableLift({ ...options, baseline: weeklyOrders / weeklyVisitors, visitors, versions });
    return {
      weeks: i + 1, days: 7 * (i + 1), visitorsPerVersion: Math.floor(visitors), detectableLift: lift,
      band: lift === null ? 'none' : lift < 0.05 ? 'fine' : lift < 0.1 ? 'medium' : 'coarse',
    };
  });
}

/**
 * What the difference is worth if the new version goes live for everyone: extra orders and extra money per month
 * and for `months`, each as `low`, `measured` and `high`. Low and high are the ends of the range of the
 * difference, so a range that crosses zero means the change can also cost money.
 * `days` is how long the test ran, `trafficShare` the share of the shop's visitors that was in it (1 is all).
 * Or give `monthlyVisitors` yourself. `target` is an amount per month: `chanceOfTarget` is the chance to reach it.
 */
export function moneyImpact(a, b, { days, orderValue, trafficShare = 1, monthlyVisitors, months = 6, alpha = 0.05, target, prior = 'jeffreys' } = {}) {
  const positive = n => Number.isFinite(n) && n > 0;
  if (!positive(orderValue) || !positive(months)) throw new RangeError('orderValue and months must be numbers above zero');
  if (!(trafficShare > 0 && trafficShare <= 1)) throw new RangeError('trafficShare must be above 0 and at most 1');
  if (monthlyVisitors === undefined && !positive(days)) throw new RangeError('days must be a number above zero, or give monthlyVisitors');
  if (target !== undefined && !Number.isFinite(target)) throw new RangeError('target must be a number');
  const { rateA, rateB, interval } = compare(a, b, { alpha });
  const visitors = monthlyVisitors ?? (((a.visitors + b.visitors) / days) * 30) / trafficShare;
  if (!positive(visitors)) throw new RangeError('monthlyVisitors must be a number above zero');
  const worth = visitors * orderValue;
  const range = scale => ({ low: interval[0] * scale, measured: (rateB - rateA) * scale, high: interval[1] * scale });
  return {
    monthlyVisitors: visitors, months, ordersPerMonth: range(visitors), perMonth: range(worth), total: range(worth * months),
    chanceOfLoss: 1 - chanceOfLift(a, b, { prior }),
    chanceOfTarget: target === undefined ? null : chanceOfLift(a, b, { difference: target / worth, prior }),
    assumptions: [
      'The new version goes live for all visitors',
      'Traffic and order value stay as they were during the test',
      'The difference holds for the whole period',
      'Low and high are the ends of the range of the difference, not a promise',
    ],
  };
}

/**
 * What a test program adds up to, month by month. `wins` lists the winners: the first `month` each one is live
 * and its measured gain `perMonth`. Three assumptions, all yours to set:
 * `discount` (measured wins are too high on average, because a test is called a winner when it looks good),
 * `lifetime` (how many months a win is counted) and `decay` (the share of the gain that is lost each month).
 */
export function programImpact(wins, { months = 12, discount = 0.25, lifetime = 12, decay = 0 } = {}) {
  const whole = n => Number.isInteger(n) && n >= 1, share = n => n >= 0 && n < 1;
  if (!whole(months) || !whole(lifetime)) throw new RangeError('months and lifetime must be whole numbers, 1 or more');
  if (!share(discount) || !share(decay)) throw new RangeError('discount and decay must be from 0 to below 1');
  if (!Array.isArray(wins) || !wins.every(win => whole(win.month) && Number.isFinite(win.perMonth))) throw new RangeError('every win needs a month (1 or more) and a number perMonth');
  const perMonth = Array.from({ length: months }, (_, i) => wins.reduce((sum, win) => {
    const age = i + 1 - win.month;
    return age >= 0 && age < lifetime ? sum + win.perMonth * (1 - discount) * (1 - decay) ** age : sum;
  }, 0));
  let running = 0;
  const cumulative = perMonth.map(value => (running += value));
  return { perMonth, cumulative, total: running };
}

/** Two common ways to read a test: 'shop' is the looser one many online shops use, 'strict' is the textbook one. */
export const presets = Object.freeze({
  shop: Object.freeze({ alpha: 0.1, power: 0.8, bar: 0.8 }),
  strict: Object.freeze({ alpha: 0.05, power: 0.8, bar: 0.95 }),
});

/**
 * `verdict` for a control (first) and one or more new versions, with the correction of `compareMany`.
 * The best version that is clearly better wins by its letter ('C wins'). 'A wins' means every version is clearly worse.
 * `best` is the index of the winner, or null.
 */
export function verdictMany(versions, { alpha = 0.05, sides = 2, method = 'holm', ...planOfTheTest } = {}) {
  if (!Array.isArray(versions) || versions.length < 2) throw new RangeError('verdictMany needs a control and at least one version');
  const rows = compareMany(versions[0], versions.slice(1), { alpha, sides, method });
  const { failed, waiting, ...checked } = dataChecks(versions, planOfTheTest);
  const clear = rows.map(row => row.significant && (row.interval[0] > 0 || row.interval[1] < 0));
  const top = rows.reduce((best, row, i) => (clear[i] && row.rateB > row.rateA && (best < 0 || row.rateB > rows[best].rateB) ? i : best), -1);
  const [word, reason, best] = failed ? ['invalid', failed.message, null]
    : waiting ? ['keep running', waiting.message, null]
    : top >= 0 ? [`${letter(top + 1)} wins`, 'Planned sample reached and the difference is significant', top + 1]
    : clear.every(Boolean) ? ['A wins', 'Planned sample reached and the difference is significant', 0]
    : ['no winner', 'The difference can be chance', null];
  return { verdict: word, reason, versions: rows, best, ...checked };
}
