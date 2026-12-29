// Length and range limits apply when `type` is omitted.
//
// validateDefinition accepts minLength/maxLength (and minimum/maximum) on a property that names no
// type, so the kit is claiming to enforce them. JSON Schema applies a length limit to any value that
// is a string, and a range limit to any value that is a number, whatever `type` says. Before this
// fix, validateInput only checked them inside `type: 'string'` / `type: 'number'`, so a type-less
// limit was accepted and silently ignored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDefinition } from '../src/validate-definition.ts';
import { validateInput } from '../src/validate-input.ts';
import type { JSONSchema } from '../src/types.ts';

const errorsFor = (inputSchema: JSONSchema) =>
  validateDefinition({ name: 'p', tools: [{ name: 't', description: 'A perfectly reasonable, specific description.', effect: 'read', inputSchema, handler: async () => ({}) }] } as never)
    .filter((f) => f.severity === 'error');

const note: JSONSchema = { type: 'object', properties: { note: { minLength: 2, maxLength: 5 } }, additionalProperties: false };

test('a type-less length limit is accepted by validateDefinition (so it must be enforced)', () => {
  assert.deepEqual(errorsFor(note), []);
});

test('omitted type · a string shorter than minLength is rejected', () => {
  const v = validateInput(note, { note: 'a' });
  assert.equal(v.length, 1);
  assert.equal(v[0]!.path, 'note');
  assert.match(v[0]!.message, /at least 2/);
});

test('omitted type · a string longer than maxLength is rejected', () => {
  const v = validateInput(note, { note: 'abcdefgh' });
  assert.equal(v.length, 1);
  assert.match(v[0]!.message, /at most 5/);
});

test('omitted type · length counts characters, not UTF-16 units', () => {
  assert.deepEqual(validateInput(note, { note: '😀😀😀😀😀' }), []);
});

test('omitted type · a string within the limits passes', () => {
  assert.deepEqual(validateInput(note, { note: 'abc' }), []);
});

test('omitted type · a length limit says nothing about a value that is not a string', () => {
  assert.deepEqual(validateInput(note, { note: 7 }), []);
});

test('omitted type · enum and length both apply', () => {
  const s: JSONSchema = { type: 'object', properties: { note: { enum: ['ab', 'abcdefg'], maxLength: 3 } } };
  assert.deepEqual(validateInput(s, { note: 'ab' }), []);
  assert.equal(validateInput(s, { note: 'abcdefg' }).length, 1);
});

test('omitted type · nested property length limits are enforced too', () => {
  const s: JSONSchema = { type: 'object', properties: { address: { type: 'object', properties: { zip: { minLength: 5, maxLength: 5 } } } } };
  assert.equal(validateInput(s, { address: { zip: '483' } }).length, 1);
});

// The same hole for numbers: minimum/maximum on a type-less property are accepted and were ignored.

const qty: JSONSchema = { type: 'object', properties: { qty: { minimum: 1, maximum: 3 } }, additionalProperties: false };

test('a type-less range limit is accepted by validateDefinition (so it must be enforced)', () => {
  assert.deepEqual(errorsFor(qty), []);
});

test('omitted type · a number outside minimum/maximum is rejected', () => {
  assert.equal(validateInput(qty, { qty: 0 }).length, 1);
  assert.equal(validateInput(qty, { qty: 9 }).length, 1);
  assert.deepEqual(validateInput(qty, { qty: 2 }), []);
});

test('omitted type · a range limit says nothing about a value that is not a number', () => {
  assert.deepEqual(validateInput(qty, { qty: 'many' }), []);
});

// Controls: typed limits behave exactly as before.

test('control · typed string limits unchanged', () => {
  const s: JSONSchema = { type: 'object', properties: { note: { type: 'string', minLength: 2 } } };
  assert.equal(validateInput(s, { note: 'a' }).length, 1);
  assert.equal(validateInput(s, { note: 7 }).length, 1, 'a typed string still rejects a number');
});
