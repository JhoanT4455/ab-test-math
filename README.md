# ab-test-math

[![test](https://github.com/JhoanT4455/ab-test-math/actions/workflows/test.yml/badge.svg)](https://github.com/JhoanT4455/ab-test-math/actions/workflows/test.yml)

Plan and read an A/B test for an online store. Plain JavaScript, no dependencies.

Teams often stop a test on a good day. This library makes that hard: `verdict()` checks the traffic split first, then the planned sample, and only then the difference.

```bash
npm install github:JhoanT4455/ab-test-math
```

```js
import { sampleSize, verdict } from 'ab-test-math';

const needed = sampleSize({ baseline: 0.05, lift: 0.2 }); // visitors per version

verdict({ visitors: 1000, orders: 30 }, { visitors: 1000, orders: 60 }, { needed });
// { verdict: 'keep running', reason: 'The planned sample is not reached', ... }
```

| Function | What it answers |
|---|---|
| `sampleSize` | How many visitors does each version need? |
| `sampleRatio` | Did the 50/50 split work? |
| `compare` | Rates, lift, p value and interval |
| `verdict` | `B wins`, `A wins`, `no winner`, `keep running` or `invalid` |

## Limits

- Two versions and a 50/50 split.
- Fixed sample. It does not correct for reading the result many times.
- Conversion rate only. Revenue per visitor needs another method.

Run the tests with `npm test`.
