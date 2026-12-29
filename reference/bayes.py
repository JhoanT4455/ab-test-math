# Reference values for the Bayesian read. Python standard library only.
# Method: a dense Simpson grid on the angle t, where rate = sin(t)^2. It shares no code and no method
# with the library (which uses a continued fraction and Gauss-Legendre points).
# Self checks: every density sums to 1, and the grid is compared with a closed formula for whole-number priors.
import json
import math

N = 200000
H = (math.pi / 2) / N
TH = [i * H for i in range(N + 1)]
LS = [math.log(math.sin(t)) if i else None for i, t in enumerate(TH)]
LC = [math.log(math.cos(t)) if i < N else None for i, t in enumerate(TH)]
SIN2T = [math.sin(2 * TH[2 * m]) for m in range(N // 2 + 1)]
X = [math.sin(TH[2 * m]) ** 2 for m in range(N // 2 + 1)]


def lbeta(a, b):
    return math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)


def density(a, b):
    lb, pa, pb, out = lbeta(a, b), 2 * a - 1, 2 * b - 1, []
    for i in range(N + 1):
        v = math.log(2) - lb
        if pa:
            if LS[i] is None:
                out.append(0.0)
                continue
            v += pa * LS[i]
        if pb:
            if LC[i] is None:
                out.append(0.0)
                continue
            v += pb * LC[i]
        out.append(math.exp(v))
    return out


def cdf_even(f):
    out, acc = [0.0], 0.0
    for k in range(0, N, 2):
        acc += H / 3 * (f[k] + 4 * f[k + 1] + f[k + 2])
        out.append(acc)
    return out


def simpson_even(g):
    m_last = len(g) - 1
    s = g[0] + g[m_last]
    for m in range(1, m_last):
        s += (4 if m % 2 else 2) * g[m]
    return s * 2 * H / 3


class Arm:
    def __init__(self, visitors, orders, prior):
        self.a, self.b = orders + prior, visitors - orders + prior
        self.mean = self.a / (self.a + self.b)
        f = density(self.a, self.b)
        self.cdf = cdf_even(f)
        self.f = f[::2]
        self.norm_error = abs(self.cdf[-1] - 1)

    def cdf_at(self, y):
        if y <= 0:
            return 0.0
        if y >= 1:
            return 1.0
        pos = math.asin(math.sqrt(y)) / (2 * H)
        m = min(int(pos), len(self.cdf) - 2)
        return self.cdf[m] + (pos - m) * (self.cdf[m + 1] - self.cdf[m])


def read(groups, prior):
    arms = [Arm(v, o, prior) for v, o in groups]
    count = len(arms[0].f)
    best = []
    for i, arm in enumerate(arms):
        g = []
        for m in range(count):
            v = arm.f[m]
            if v:
                for j, other in enumerate(arms):
                    if j != i:
                        v *= other.cdf[m]
            g.append(v)
        best.append(simpson_even(g))
    top = []
    for m in range(count):
        prod = 1.0
        for arm in arms:
            prod *= arm.cdf[m]
        top.append((1 - prod) * SIN2T[m])
    expected_max = simpson_even(top)
    beat = [None] + [simpson_even([arms[0].f[m] * (1 - arms[i].cdf[m]) for m in range(count)]) for i in range(1, len(arms))]
    return arms, {
        'best': best, 'beatControl': beat, 'loss': [expected_max - arm.mean for arm in arms],
        'normError': max(arm.norm_error for arm in arms), 'bestSum': sum(best),
    }


def above(control, version, ratio, shift):
    lo = next(m for m, v in enumerate(control.f) if v > 1e-25)
    hi = len(control.f) - next(m for m, v in enumerate(reversed(control.f)) if v > 1e-25)
    lo -= lo % 2
    hi = min(len(control.f) - 1, hi + (hi - lo) % 2)
    g = [control.f[m] * (1 - version.cdf_at(ratio * X[m] + shift)) for m in range(lo, hi + 1)]
    return simpson_even(g)


def lift_quantile(control, version, chance):
    low, high = -1.0, 1.0
    while above(control, version, 1 + high, 0) > chance:
        high *= 2
    for _ in range(45):
        mid = (low + high) / 2
        if above(control, version, 1 + mid, 0) > chance:
            low = mid
        else:
            high = mid
    return (low + high) / 2


def closed_form(control, version):
    """Chance that the version beats the control, for whole-number Beta parameters (a sum of Beta functions)."""
    (a1, b1), (a2, b2) = control, version
    return sum(math.exp(lbeta(a1 + i, b1 + b2) - math.log(b2 + i) - lbeta(1 + i, b2) - lbeta(a1, b1)) for i in range(a2))


out = {}
pair = [(5000, 150), (5000, 190)]
arms, out['pair_jeffreys'] = read(pair, 0.5)
out['pair_jeffreys']['liftInterval95'] = [lift_quantile(arms[0], arms[1], 0.975), lift_quantile(arms[0], arms[1], 0.025)]
out['pair_jeffreys']['liftAtLeast10pct'] = above(arms[0], arms[1], 1.1, 0)
out['pair_jeffreys']['differenceAtLeast0.002'] = above(arms[0], arms[1], 1, 0.002)
out['pair_jeffreys']['beatByInterpolation'] = above(arms[0], arms[1], 1, 0)
_, out['pair_uniform'] = read(pair, 1)
out['pair_uniform']['closedForm'] = closed_form((151, 4851), (191, 4811))
_, out['four_jeffreys'] = read([(9000, 450), (9000, 560), (9000, 455), (9000, 510)], 0.5)
_, out['zero_jeffreys'] = read([(200, 0), (200, 5)], 0.5)
_, out['zero_uniform'] = read([(200, 0), (200, 5)], 1)
out['zero_uniform']['closedForm'] = closed_form((1, 201), (6, 196))
_, out['small_jeffreys'] = read([(20, 2), (40, 9)], 0.5)
_, out['small_uniform'] = read([(20, 2), (40, 9)], 1)
out['small_uniform']['closedForm'] = closed_form((3, 19), (10, 32))
_, out['large_jeffreys'] = read([(100000, 5000), (100000, 5200)], 0.5)
print(json.dumps(out, indent=1))
