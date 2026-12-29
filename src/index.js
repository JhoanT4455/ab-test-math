/** Normal CDF. Error below 1.5e-7 (Abramowitz and Stegun 7.1.26). */
export function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** Inverse normal CDF by bisection. */
export function normalQuantile(p) {
  if (!(p > 0 && p < 1)) throw new RangeError('p must be between 0 and 1');
  let low = -8, high = 8;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (normalCdf(mid) < p) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

function checkGroup({ visitors, orders }, name) {
  if (!Number.isInteger(visitors) || visitors <= 0) throw new RangeError(`${name}: visitors must be a positive integer`);
  if (!Number.isInteger(orders) || orders < 0 || orders > visitors) throw new RangeError(`${name}: orders must be between 0 and visitors`);
}

/** Visitors needed per version. `lift` is relative: 0.1 means +10%. */
export function sampleSize({ baseline, lift, alpha = 0.05, power = 0.8 }) {
  const p1 = baseline, p2 = baseline * (1 + lift);
  if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1) || lift === 0) throw new RangeError('baseline and lift give an impossible rate');
  const zA = normalQuantile(1 - alpha / 2), zB = normalQuantile(power), avg = (p1 + p2) / 2;
  const top = zA * Math.sqrt(2 * avg * (1 - avg)) + zB * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil(top ** 2 / (p2 - p1) ** 2);
}

/** Sample ratio mismatch for a 50/50 split. p < 0.01 means: fix the split before you read the test. */
export function sampleRatio(a, b) {
  const expected = (a + b) / 2;
  const chi2 = ((a - expected) ** 2 + (b - expected) ** 2) / expected;
  const pValue = 2 * (1 - normalCdf(Math.sqrt(chi2)));
  return { pValue, ok: pValue >= 0.01 };
}

/** Two-sided z test for two conversion rates. */
export function compare(a, b, { alpha = 0.05 } = {}) {
  checkGroup(a, 'A'); checkGroup(b, 'B');
  const rA = a.orders / a.visitors, rB = b.orders / b.visitors, diff = rB - rA;
  const pooled = (a.orders + b.orders) / (a.visitors + b.visitors);
  const se0 = Math.sqrt(pooled * (1 - pooled) * (1 / a.visitors + 1 / b.visitors));
  const pValue = se0 === 0 ? 1 : 2 * (1 - normalCdf(Math.abs(diff / se0)));
  const se = Math.sqrt((rA * (1 - rA)) / a.visitors + (rB * (1 - rB)) / b.visitors);
  const z = normalQuantile(1 - alpha / 2);
  return { rateA: rA, rateB: rB, lift: rA === 0 ? null : diff / rA, pValue, interval: [diff - z * se, diff + z * se] };
}

/** One word for the team, and the reason. Checks run in the order they can invalidate the test. */
export function verdict(a, b, { needed, alpha = 0.05 }) {
  const result = compare(a, b, { alpha });
  if (!sampleRatio(a.visitors, b.visitors).ok) return { verdict: 'invalid', reason: 'The traffic split is broken', ...result };
  if (Math.min(a.visitors, b.visitors) < needed) return { verdict: 'keep running', reason: 'The planned sample is not reached', ...result };
  if (result.pValue >= alpha) return { verdict: 'no winner', reason: 'The difference can be chance', ...result };
  return { verdict: result.rateB > result.rateA ? 'B wins' : 'A wins', reason: 'Planned sample reached and the difference is significant', ...result };
}
