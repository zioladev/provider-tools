// Alignment with the repaired consumer runtime (interop-runtime 0.2.0, D47) and its evidence
// contract. The rules under test:
//   - JSON Schema annotations assert nothing; they are accepted and kept as written.
//   - Composition outside the cross-model subset stays rejected, each with a targeted message.
//   - A validation keyword the kit accepts is one validateInput actually enforces.
//   - A `default` is never inserted into arguments.
//   - A state-changing executed:true result needs a non-empty string confirmationId.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateDefinition } from '../src/validate-definition.ts';
import { validateInput } from '../src/validate-input.ts';
import { validateExecutionResult, isExecutionResult } from '../src/execution-result.ts';
import { defineProvider } from '../src/define-provider.ts';
import { __resetRegistry } from '../src/registry.ts';
import { CODES } from '../src/errors.ts';
import type { Finding, JSONSchema, ToolResult, WebMCPTool } from '../src/types.ts';

beforeEach(() => __resetRegistry());

const host = globalThis as unknown as { document?: unknown };
afterEach(() => {
  delete host.document;
});

class FakeModelContext {
  registered: WebMCPTool[] = [];
  async registerTool(tool: WebMCPTool): Promise<void> {
    this.registered.push(tool);
  }
}

function unwrap(result: ToolResult): unknown {
  const text = result.content[0]!.text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const toolWith = (inputSchema: JSONSchema, name = 't') => ({
  name,
  description: 'A perfectly reasonable, specific description.',
  effect: 'read' as const,
  inputSchema,
  handler: async () => ({ ok: true }),
});

const findings = (inputSchema: JSONSchema): Finding[] =>
  validateDefinition({ name: 'p', tools: [toolWith(inputSchema)] });
const errors = (inputSchema: JSONSchema): Finding[] => findings(inputSchema).filter((f) => f.severity === 'error');

const ANNOTATIONS: Record<string, unknown> = {
  description: 'Size of the drink.',
  title: 'Size',
  default: 'medium',
  examples: ['small', 'large'],
  deprecated: false,
  readOnly: false,
  writeOnly: false,
  $comment: 'kept as written',
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://example.test/size',
};

// ── validateDefinition: annotations ─────────────────────────────────────────

test('default and examples on a property are accepted by validateDefinition', () => {
  const schema = {
    type: 'object',
    properties: { size: { type: 'string', enum: ['small', 'medium', 'large'], default: 'medium', examples: ['small'] } },
    additionalProperties: false,
  };
  assert.deepEqual(errors(schema), []);
});

test('title is accepted by validateDefinition', () => {
  const schema = { type: 'object', title: 'Order', properties: { note: { type: 'string', title: 'Note' } }, additionalProperties: false };
  assert.deepEqual(errors(schema), []);
});

for (const [keyword, value] of Object.entries(ANNOTATIONS)) {
  test(`annotation "${keyword}" is accepted at the root, on a property and on array items`, () => {
    const schema = {
      type: 'object',
      [keyword]: value,
      properties: {
        size: { type: 'string', [keyword]: value },
        tags: { type: 'array', items: { type: 'string', [keyword]: value } },
      },
      additionalProperties: false,
    };
    assert.deepEqual(errors(schema), []);
  });
}

// ── validateDefinition: composition stays rejected, with targeted messages ───

const COMPOSITION: Record<string, unknown> = {
  $ref: '#/x',
  $defs: {},
  definitions: {},
  oneOf: [],
  anyOf: [],
  allOf: [],
  not: {},
};

for (const [keyword, value] of Object.entries(COMPOSITION)) {
  test(`composition keyword "${keyword}" is still rejected with a targeted message`, () => {
    const schema = {
      type: 'object',
      properties: { a: { type: 'string', [keyword]: value } },
      additionalProperties: false,
    };
    const errs = errors(schema).filter((f) => f.code === CODES.UNSUPPORTED_SCHEMA);
    assert.equal(errs.length, 1, `expected one unsupported_schema error for ${keyword}`);
    const message = errs[0]!.message;
    assert.ok(message.includes(keyword), `message names ${keyword}: ${message}`);
    assert.doesNotMatch(message, /unsupported schema keyword/, 'targeted, not the generic message');
    assert.match(message, /\(at a\)/);
  });
}

// ── minLength / maxLength: accepted because validateInput enforces them ──────

test('minLength and maxLength on a string are accepted by validateDefinition', () => {
  const schema = {
    type: 'object',
    properties: { note: { type: 'string', minLength: 1, maxLength: 140 } },
    additionalProperties: false,
  };
  assert.deepEqual(errors(schema), []);
});

test('minLength / maxLength must be non-negative integers', () => {
  for (const bad of [-1, 1.5, '3', null]) {
    for (const keyword of ['minLength', 'maxLength']) {
      const schema = { type: 'object', properties: { note: { type: 'string', [keyword]: bad } }, additionalProperties: false };
      assert.ok(
        errors(schema).some((f) => f.code === CODES.INVALID_SCHEMA && f.message.includes(keyword)),
        `${keyword}: ${JSON.stringify(bad)} should be invalid_schema`,
      );
    }
  }
});

test('validation keywords the kit does not enforce stay rejected (no overstated coverage)', () => {
  const notEnforced: Record<string, unknown> = {
    pattern: '^x',
    format: 'email',
    multipleOf: 2,
    minItems: 1,
    uniqueItems: true,
    patternProperties: {},
  };
  for (const [keyword, value] of Object.entries(notEnforced)) {
    const schema = { type: 'object', properties: { v: { type: 'string', [keyword]: value } }, additionalProperties: false };
    assert.ok(
      errors(schema).some((f) => f.code === CODES.UNSUPPORTED_SCHEMA),
      `${keyword} should remain unsupported_schema`,
    );
  }
});

// ── validateInput: minLength / maxLength enforced ───────────────────────────

const noteSchema = {
  type: 'object',
  properties: { note: { type: 'string', minLength: 2, maxLength: 5 } },
  additionalProperties: false,
};

test('validateInput rejects a string shorter than minLength', () => {
  const v = validateInput(noteSchema, { note: 'a' });
  assert.ok(v.some((x) => x.path === 'note' && /at least 2/.test(x.message)), JSON.stringify(v));
});

test('validateInput rejects a string longer than maxLength', () => {
  const v = validateInput(noteSchema, { note: 'abcdef' });
  assert.ok(v.some((x) => x.path === 'note' && /at most 5/.test(x.message)), JSON.stringify(v));
});

test('validateInput accepts strings at the minLength and maxLength bounds', () => {
  assert.deepEqual(validateInput(noteSchema, { note: 'ab' }), []);
  assert.deepEqual(validateInput(noteSchema, { note: 'abcde' }), []);
});

test('string length counts characters (code points), not UTF-16 units', () => {
  const schema = { type: 'object', properties: { e: { type: 'string', maxLength: 1 } }, additionalProperties: false };
  assert.deepEqual(validateInput(schema, { e: '😀' }), []);
  assert.ok(validateInput(schema, { e: '😀😀' }).some((x) => x.path === 'e'));
});

test('a call with minLength violated is rejected by the built tool; handler not called', async () => {
  const fake = new FakeModelContext();
  host.document = { modelContext: fake };
  let called = false;
  const t = { ...toolWith(noteSchema, 'leave_note'), handler: async () => ((called = true), { ok: true }) };
  const r = await defineProvider({ name: 'p', tools: [t] }).register();
  assert.equal(r.ok, true);
  const out = unwrap(await fake.registered[0]!.execute({ note: 'a' })) as Record<string, unknown>;
  assert.equal(out['code'], CODES.INVALID_INPUT);
  assert.equal(called, false);
});

// ── default is never inserted; annotations assert nothing ───────────────────

const sizeSchema = {
  type: 'object',
  properties: {
    item: { type: 'string', enum: ['drip', 'latte'] },
    size: { type: 'string', enum: ['small', 'medium', 'large'], default: 'medium', examples: ['large'] },
  },
  required: ['item'],
  additionalProperties: false,
};

test('validateInput never inserts a default into the arguments', () => {
  const args: Record<string, unknown> = { item: 'latte' };
  assert.deepEqual(validateInput(sizeSchema, args), []);
  assert.deepEqual(args, { item: 'latte' });
  assert.equal('size' in args, false);
});

test('a default does not satisfy required', () => {
  const schema = {
    type: 'object',
    properties: { size: { type: 'string', default: 'medium' } },
    required: ['size'],
    additionalProperties: false,
  };
  assert.ok(validateInput(schema, {}).some((x) => x.path === 'size' && /required/.test(x.message)));
});

test('examples do not restrict values', () => {
  assert.deepEqual(validateInput(sizeSchema, { item: 'drip', size: 'small' }), []);
});

test('a provider using default registers, and its handler receives the arguments as sent', async () => {
  const fake = new FakeModelContext();
  host.document = { modelContext: fake };
  let received: unknown;
  const t = {
    ...toolWith(sizeSchema, 'order_drink'),
    handler: async (input: Record<string, unknown>) => {
      received = input;
      return { ok: true };
    },
  };
  const r = await defineProvider({ name: 'p', tools: [t] }).register();
  assert.equal(r.ok, true, JSON.stringify(r));
  await fake.registered[0]!.execute({ item: 'latte' });
  assert.deepEqual(received, { item: 'latte' });
});

test('annotations are kept as written in the registered inputSchema', async () => {
  const fake = new FakeModelContext();
  host.document = { modelContext: fake };
  await defineProvider({ name: 'p', tools: [toolWith(sizeSchema, 'order_drink')] }).register();
  assert.deepEqual(fake.registered[0]!.inputSchema, sizeSchema);
});

// ── execution evidence: confirmationId must be a non-empty string ───────────

for (const [label, confirmationId] of [
  ['null', null],
  ['a number (42)', 42],
  ['an empty string', ''],
  ['a whitespace-only string', '   '],
] as const) {
  test(`executed:true with confirmationId ${label} is invalid`, () => {
    const r = validateExecutionResult({ executed: true, confirmationId });
    assert.equal(r.ok, false);
    assert.match(r.message!, /confirmationId/);
    assert.equal(isExecutionResult({ executed: true, confirmationId }), false);
  });
}

test('a whitespace-only confirmationId from a state-changing handler is invalid_execution_result', async () => {
  const fake = new FakeModelContext();
  host.document = { modelContext: fake };
  const t = {
    name: 'place_order',
    description: 'Places a demo order and returns structured evidence.',
    effect: 'state-changing' as const,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => ({ executed: true, confirmationId: '   ' }),
  };
  await defineProvider({ name: 'p', tools: [t] }).register();
  const out = unwrap(await fake.registered[0]!.execute({})) as Record<string, unknown>;
  assert.equal(out['code'], CODES.INVALID_EXECUTION_RESULT);
});

test('a non-empty string confirmationId is still valid', () => {
  assert.ok(validateExecutionResult({ executed: true, confirmationId: 'ORDER-1' }).ok);
});
