import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleRatio } from '../src/index.js';

// Reference p values: chi-squared goodness of fit, computed with the closed forms in the Python standard library.
const close = (got, want, relative) =>
  assert.ok(Math.abs(got - want) <= Math.abs(want) * relative, `${got} is not within ${relative} of ${want}`);

test('sampleRatio keeps the two-number form of version 1', () => {
  close(sampleRatio(5000, 5200).pValue, 0.04767038065616144, 1e-9);
});

test('sampleRatio reads three versions with an equal split', () => {
  const result = sampleRatio([4000, 4100, 3900]);
  close(result.pValue, 0.0820849986238988, 1e-9);
  assert.equal(result.df, 2);
  assert.equal(result.ok, true);
});

test('sampleRatio follows a planned 80/20 split', () => {
  const result = sampleRatio([8000, 2100], { split: [4, 1] });
  close(result.pValue, 0.046582742523015495, 1e-9);
  assert.deepEqual(result.expected, [8080, 2020]);
});

test('sampleRatio flags one starved version out of four', () => {
  const result = sampleRatio([3300, 3400, 3300, 3000]);
  close(result.pValue, 4.214261419737231e-06, 1e-9);
  assert.equal(result.ok, false);
});

test('sampleRatio uses the threshold it is given', () => {
  close(sampleRatio([10000, 10420]).pValue, 0.00329116118481909, 1e-9);
  assert.equal(sampleRatio([10000, 10420], { threshold: 0.01 }).ok, false);
  assert.equal(sampleRatio([10000, 10420], { threshold: 0.001 }).ok, true);
  assert.equal(sampleRatio([10000, 10420], { threshold: 0.001 }).threshold, 0.001);
});

test('sampleRatio says when the counts are too small to judge', () => {
  assert.equal(sampleRatio([6, 3]).reliable, false);
  assert.equal(sampleRatio([600, 300]).reliable, true);
});

test('sampleRatio rejects impossible input', () => {
  assert.throws(() => sampleRatio([100]), RangeError);
  assert.throws(() => sampleRatio([100, -1]), RangeError);
  assert.throws(() => sampleRatio([100, 99.5]), RangeError);
  assert.throws(() => sampleRatio([0, 0]), RangeError);
  assert.throws(() => sampleRatio(0, 0), RangeError);
  assert.throws(() => sampleRatio([100, 100], { split: [1] }), RangeError);
  assert.throws(() => sampleRatio([100, 100], { split: [1, 0] }), RangeError);
});
