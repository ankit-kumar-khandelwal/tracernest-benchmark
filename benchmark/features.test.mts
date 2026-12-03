import assert from 'node:assert/strict';
import test from 'node:test';
import { evidenceFor } from '../src/feature-evidence.mts';

test('capability evidence distinguishes verified, extension, unknown and inapplicable claims', () => {
  assert.equal(evidenceFor('tracernest-logger', '2.0.1', 'dashboard')[0], 'available');
  assert.equal(evidenceFor('errsole', '2.18.2', 'dashboard')[0], 'available');
  assert.equal(evidenceFor('pino', '10.4.0', 'http')[0], 'extension');
  assert.equal(evidenceFor('winston', '3.19.0', 'masking')[0], 'unknown');
  assert.equal(evidenceFor('console', undefined, 'license')[0], 'na');
});

test('future and missing package versions do not inherit verified capabilities', () => {
  assert.equal(evidenceFor('tracernest-logger', '2.1.0', 'dashboard')[0], 'unknown');
  assert.equal(evidenceFor('pino', undefined, 'masking')[0], 'unknown');
  assert.equal(evidenceFor('other', '2.0.2', 'http')[0], 'unknown');
});
