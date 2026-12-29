# ab-test-math

[![test](https://github.com/JhoanT4455/ab-test-math/actions/workflows/test.yml/badge.svg)](https://github.com/JhoanT4455/ab-test-math/actions/workflows/test.yml)

Plan and read an A/B test for an online store. Plain JavaScript, no dependencies, one file, works in Node and in the browser.

Most test calculators answer one question: "is it significant?". A real test fails earlier than that: the traffic split is broken, the team stops on a good day, or four versions share one error budget. This library checks those things first and only then gives one word: `B wins`, `A wins`, `no winner`, `keep running` or `invalid`.

```bash
npm install github:JhoanT4455/ab-test-math
```

## Quick start

```js
import { plan, verdict, bayesVerdict, moneyImpact } from 'ab-test-math';

// 1. Before the test: how many visitors, and how long?
plan({ baseline: 0.03, lift: 0.15, dailyVisitors: 2400 });
// { perVersion: [24193, 24193], total: 48386, days: 21, weeks: 3, runDays: 21, alphaPerComparison: 0.05 }

// 2. After the test: one word, the reason, and the checks behind it.
const a = { visitors: 25200, orders: 756 };
const b = { visitors: 25310, orders: 868 };
const read = verdict(a, b, { needed: 24193, days: 21 });
read.verdict;       // 'B wins'
read.exactP;        // 0.0064  (exact test)
read.liftInterval;  // [0.039, 0.258]  the lift is somewhere between +3.9% and +25.8%
read.checks;        // split: pass, sample: pass, days: pass, orders: pass

// 3. The same read as a chance, for people who think in chances.
bayesVerdict([a, b], { needed: 24193, days: 21 }).versions[1].chanceToBeatControl; // 0.9969

// 4. What it is worth, as a range and not as one lucky number.
moneyImpact(a, b, { days: 21, orderValue: 55 }).perMonth;
// { low: 4836, measured: 17044, high: 29252 }
```

Stop a test early and it tells you so:

```js
verdict({ visitors: 1000, orders: 30 }, { visitors: 1000, orders: 60 }, { needed: 24193, days: 5 });
// verdict: 'keep running', reason: 'The planned sample is not reached'
// checks: sample: wait, days: wait, orders: warn (fewer than 100 orders)
```

## What each function answers

| Function | Question |
|---|---|
| `sampleSize` | How many visitors does each version need? |
| `plan` | How many visitors and how many full weeks, for any split and any number of versions? |
| `weeksTable` | Week by week: what is the smallest lift this traffic can find? |
| `detectableLift` | What is the smallest lift a given sample can find? |
| `sampleRatio` | Did every version get its planned share of visitors? |
| `compare` | Rates, lift, z test, exact test, range of the difference and of the lift |
| `compareMany` | One control against several versions, corrected so that more versions do not mean more false winners |
| `verdict`, `verdictMany` | One word, after the checks, for two versions or for a control against several |
| `chanceToWin` | Chance to be the best, chance to beat the control, expected loss, likely range of the lift |
| `chanceOfLift` | Chance that the lift is at least +5%, or the gain at least 0.2 points |
| `bayesVerdict` | One word from the chances, after the same checks |
| `moneyImpact` | Extra orders and money per month as low, measured and high, chance of a loss, chance to reach a target |
| `programImpact` | What the winners of a test program add up to, with a discount and a lifetime you set |
| `exactP`, `adjust`, `normalCdf`, `normalQuantile`, `chiSquareP` | The building blocks |

Types are in `index.d.ts`. Every function has a short comment in `src/index.js`.

## How a test is read

The checks run in the order they can spoil a test.

1. **Split.** If a 50/50 test got 9,000 and 12,000 visitors, something upstream is broken and no result can be trusted. Below p = 0.001 the verdict is `invalid`. Between 0.001 and 0.01 it is a warning. With under 100 visitors there is nothing to judge yet.
2. **Planned sample.** The sample is set before the test. Looking every day and stopping on the first good day finds "winners" that are not there. Until the plan is reached the verdict is `keep running`.
3. **Days.** At least two weeks by default, and full weeks, because weekdays and weekends buy differently.
4. **Orders.** Fewer than 100 orders in a version is a warning: one busy afternoon can still move the result.
5. **The difference.** A winner needs both: an exact p value below alpha, and a range of the difference that leaves zero out.

`no winner` never means "no effect". `verdict` also returns `detectable`, the smallest lift the sample could have found.

### What the Bayesian bar costs

`bayesVerdict` names a winner when its chance to be the best reaches `bar`. With two versions and a lot of data, "chance to beat the control is 80%" is the same statement as "one-sided p value is 0.20". So a bar of 0.8 means: when the new version changes nothing, it is still named the winner in about 1 test of 5. That can be the right trade for a small shop that needs to move. It should be a choice, so the result carries it as `falseWinnerRate`. `presets.shop` and `presets.strict` hold the two common settings.

The chances are computed by direct integration, not by random draws. The same input always gives the same answer.

## How the numbers are checked

Every number in the tests comes from a second, independent calculation. No test compares the library with itself.

| Part | Checked against | Agreement |
|---|---|---|
| Normal curve, chi-squared tail | Python `statistics.NormalDist`, `math.erfc` | 9 digits or better |
| Sample size, weeks table | The two-proportion formula in Python | whole visitors, lifts to 6 digits |
| z test, ranges of difference and lift | Python `statistics.NormalDist` | 9 digits |
| Exact test | Whole-number arithmetic with Python `math.comb` and `fractions` | 9 digits |
| Chance to win, expected loss | A dense Simpson grid in Python, itself checked against a closed formula | 8 decimals |
| Likely range of the lift, chance of a target | The same grid | 5 to 6 decimals |

The scripts are in `reference/`. They use only the Python standard library:

```bash
python reference/classic.py
python reference/bayes.py
npm test
```

## Limits

- Conversion rate only (orders per visitor). Revenue per visitor needs another method, because order values are not yes or no.
- Fixed sample. There is no correction for reading the result many times, so read once, at the planned sample.
- `moneyImpact` and `programImpact` are projections. They hold only as long as their listed assumptions hold.
- The Bayesian functions take a prior of at least 0.5 on each side.

## Changes

See [CHANGELOG.md](CHANGELOG.md). Version 2 changed the rules of `verdict`, so read it before you update.

MIT license.
