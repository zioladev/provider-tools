# Changelog

All notable changes to `@zioladev/provider-tools` are documented here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-12-28

Aligned with the consumer runtime (`@zioladev/interop-runtime` 0.2.0, decision D47), so that no definition the kit
accepts fails the runtime's definition check. The runtime does not evaluate `minLength` /
`maxLength` itself; it lists them as accepted but unchecked, while this kit enforces them.

### Changed
- **Schema annotations are accepted.** `default`, `examples`, `deprecated`, `readOnly`,
  `writeOnly`, `$comment`, `$schema` and `$id` are now accepted anywhere in an
  `inputSchema`, alongside `description` and `title`, and kept as written in the
  registered schema. They were previously rejected as `unsupported_schema`. They assert
  nothing: the kit never inserts a `default` into arguments, a `default` does not satisfy
  `required`, and `examples` do not restrict values.
- **`minLength` / `maxLength` are supported and enforced.** They were rejected at
  registration; they are now accepted on string properties and checked at call time
  (counted in characters, i.e. code points). A value that is not a non-negative integer is
  an `invalid_schema` error.
- `$defs` and `definitions` are rejected with a targeted message (inline the schema)
  instead of the generic unsupported-keyword message.

### Fixed
- **Length and range limits apply when `type` is omitted.** A property such as
  `{ "minLength": 2, "maxLength": 5 }` or `{ "minimum": 1 }` with no `type` was accepted at
  registration but never checked. `validateInput` now applies a length limit to any string value
  and a range limit to any number, as JSON Schema does; other values are not constrained by them.
- **A blank `confirmationId` is no longer valid evidence.** A `state-changing` result with
  `executed: true` and a whitespace-only `confirmationId` passed the `ExecutionResult`
  contract. It is now `invalid_execution_result`, as `null`, a number and `''` already were.

### Not changed
- Validation keywords the kit does not enforce (`pattern`, `format`, `multipleOf`,
  `minItems`, `uniqueItems`, …), `patternProperties`, union types and composition remain
  rejected, so the kit never claims more validation coverage than it implements.

### Added
- Initial v0.1 surface: `defineProvider()`, `mintConfirmationId()`, and the full
  type contract (`ProviderDef`, `ProviderToolDef`, `Effect`, `ExecutionResult`,
  `RegisterResult`, `RuntimeInfo`, `ValidationReport`).
- Static definition validation (required `inputSchema`, supported JSON-Schema
  subset, explicit `effect`, unique names incl. a document-level registry).
- Invocation-time input validation that **rejects** invalid input (no coercion).
- Enforced structured execution evidence for `state-changing` tools.
- WebMCP runtime detection (`document.modelContext` → `navigator.modelContext`),
  no-op when absent.
- Canonical `vanilla-cafe` example and documentation set.

## [0.1.0] - unreleased
- First tagged release (pending).
