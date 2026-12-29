# Changelog

## 2.0.0 (2026-12-29)

### Changed (read this before you update)
- `verdict` needs the planned sample. Without `needed` it throws. Version 1 could say "B wins" with no plan at all.
- `verdict` decides with the exact test and the range of the difference, not with the z test alone. A result that only the approximation calls significant is now `no winner`.
- `sampleRatio` stops a test below p = 0.001 (it was 0.01). Between 0.001 and 0.01 the new `status` is `watch`. Pass `{ threshold: 0.01 }` for the old rule.
- `sampleRatio(...).reliable` also needs 100 visitors in total.
- Numbers that arrive as text are rejected. `sampleSize({ baseline: 0.05, lift: '0.2' })` used to return 14.

### Added
- `verdict` returns the list of `checks` (split, sample, days, orders), `warnings`, `progress` and `detectable`. It takes `days`, `minDays`, `minOrders`, a planned `split` and `sides`.
- `compare` returns `z`, `exactP` and `liftInterval`, and can test one direction with `sides: 1`.
- `compareMany` and `verdictMany`: one control against several versions, with Holm or Bonferroni correction.
- `exactP` can test one direction.
- `chanceToWin`, `chanceOfLift`, `bayesVerdict`: the Bayesian read, by direct integration, with no random draws.
- `weeksTable`: the smallest lift each week of running can find.
- `moneyImpact`, `programImpact`: money per month as a range, and the sum of a test program.
- `presets`, `index.d.ts`, and the reference scripts in `reference/`.

### Earlier in this version
- `plan`, `detectableLift`, `adjust`, `chiSquareP`, a split check for any number of versions and any planned split.

## 1.0.0

First version: `sampleSize`, `sampleRatio`, `compare`, `verdict` for two versions and a 50/50 split.
