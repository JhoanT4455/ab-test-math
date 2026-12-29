import test from 'node:test';
import assert from 'node:assert/strict';
import { normalCdf, normalQuantile, chiSquareP } from '../src/index.js';

// Reference values: Python 3.12 standard library (statistics.NormalDist, math.erfc, math.exp).
// Chi-squared tails use the closed forms for 1 to 4 degrees of freedom.
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);

test('normalCdf keeps its precision far in the tail', () => {
  close(normalCdf(-6), 9.865876450377e-10, 1e-9);
  close(normalCdf(-10), 7.619853024160527e-24, 1e-9);
  close(normalCdf(1.2), 0.8849303297782918, 1e-12);
});

test('normalQuantile matches the reference to nine digits', () => {
  close(normalQuantile(0.975), 1.9599639845400536, 1e-9);
  close(normalQuantile(0.8), 0.8416212335729144, 1e-9);
  close(normalQuantile(0.999999), 4.753424308822899, 1e-9);
  close(normalQuantile(0.025), -1.9599639845400536, 1e-9);
});

test('normalQuantile undoes normalCdf', () => {
  for (const z of [-5, -1.5, 0.3, 2.2, 6]) close(normalQuantile(normalCdf(z)), z, 1e-7);
  assert.equal(normalQuantile(0.5), 0);
});

test('chiSquareP matches the closed forms for 1 to 4 degrees of freedom', () => {
  const cases = [
    [0.5, 1, 0.4795001221869534], [3.841458820694124, 1, 0.05], [10.827566170662733, 1, 0.001], [50, 1, 1.5374597944280351e-12],
    [1, 2, 0.6065306597126334], [5.991464547107979, 2, 0.05], [13.815510557964274, 2, 0.001],
    [2, 3, 0.5724067044708798], [7.814727903251179, 3, 0.05], [16.26623619623813, 3, 0.001],
    [3, 4, 0.5578254003710745], [9.487729036781154, 4, 0.05], [30, 4, 4.8944371280292126e-06],
  ];
  for (const [x, df, want] of cases) close(chiSquareP(x, df), want, 1e-10);
});

test('chiSquareP is 1 at zero and rejects impossible input', () => {
  assert.equal(chiSquareP(0, 3), 1);
  assert.throws(() => chiSquareP(-1, 1), RangeError);
  assert.throws(() => chiSquareP(1, 0), RangeError);
  assert.throws(() => chiSquareP(1, 1.5), RangeError);
});
