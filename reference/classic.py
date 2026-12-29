# Reference values for the classic read (z test, exact test, ranges). Python standard library only.
# Run: python reference/classic.py
# The tests in test/read.test.js compare the library with these numbers. No code is shared.
import math
from fractions import Fraction
from statistics import NormalDist

N = NormalDist()


def fisher(n_a, x_a, n_b, x_b):
    """Exact test with whole-number arithmetic: two-sided, and one-sided for 'B is better'."""
    orders, total = x_a + x_b, n_a + n_b
    weight = lambda x: math.comb(n_a, x) * math.comb(n_b, orders - x)
    low, high = max(0, orders - n_b), min(n_a, orders)
    weights = {x: weight(x) for x in range(low, high + 1)}
    everything = math.comb(total, orders)
    two = sum(w for w in weights.values() if w <= weights[x_a])
    one = sum(w for x, w in weights.items() if x <= x_a)
    return float(Fraction(two, everything)), float(Fraction(one, everything))


def read(n_a, x_a, n_b, x_b, alpha=0.05):
    r_a, r_b = x_a / n_a, x_b / n_b
    pooled = (x_a + x_b) / (n_a + n_b)
    z = (r_b - r_a) / math.sqrt(pooled * (1 - pooled) * (1 / n_a + 1 / n_b))
    se = math.sqrt(r_a * (1 - r_a) / n_a + r_b * (1 - r_b) / n_b)
    se_log = math.sqrt((1 - r_a) / x_a + (1 - r_b) / x_b)
    two, one = fisher(n_a, x_a, n_b, x_b)
    out = {'z': z, 'p two-sided': 2 * (1 - N.cdf(abs(z))), 'p one-sided': 1 - N.cdf(z), 'exact two-sided': two, 'exact one-sided': one}
    for label, width in (('two-sided', N.inv_cdf(1 - alpha / 2)), ('one-sided', N.inv_cdf(1 - alpha))):
        out[f'difference {label}'] = [r_b - r_a - width * se, r_b - r_a + width * se]
        out[f'lift {label}'] = [r_b / r_a * math.exp(-width * se_log) - 1, r_b / r_a * math.exp(width * se_log) - 1]
    return out


for pair in [(5000, 150, 5000, 190), (1000, 30, 1000, 60), (9000, 450, 9000, 560), (9000, 560, 9000, 450),
             (9000, 450, 9000, 455), (9000, 450, 9000, 510), (8000, 400, 2000, 130), (400, 8, 400, 19)]:
    print(pair)
    for key, value in read(*pair).items():
        print(f'  {key}: {value}')
