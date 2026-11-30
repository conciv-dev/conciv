# @internal/overlay

## Overview

Overlay schema, the declarative restyle format a variant is stored as, and the C-03 compile step that turns an
overlay source file into a checked overlay with a hash.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds. The package root is the schema only and is browser-safe; the compile step, whose
  `oxc-parser` (native), `parse5` and `node:crypto` are node-side, is the `@internal/overlay/compile` subpath, so a browser
  bundle that imports the root never pulls them in. `sideEffects` is `false`.
- `src/schema.ts` is the I-01 overlay schema (`OverlaySchema`, `OpSchema`, `overlayJsonSchema`) and re-exports `AnchorSchema`
  from `@conciv/grab/capture`. It is syntactic: whether an op may touch its target is decided at compile and apply time.
- `src/overlay.ts` is the package root: the schema only. `src/compile-entry.ts` is the `./compile` subpath: `compileOverlaySource`, `canonicalOverlayJson` and the compile types.
- Its schema fixtures are `test/fixtures/i-01/{valid,invalid}`; the contract test parses every one and requires every
  op kind to appear among the valid ones.
- `compileOverlaySource(source, {capture?})` is the C-03 compile step and the only way an overlay gets its `overlayHash`. It
  never evaluates the source and never throws: it returns `{ok: true, overlay, overlayHash, warnings}` or
  `{ok: false, errors}`, each error `{path, message, code}` with a code from `CompileErrorCode`. At most 50 errors are
  returned. Paths read `overlay.ops[2].target.css`, or `program` and `program[1]` for the source's own structure.
- Accepted source: exactly one `import type {Overlay} from '@internal/overlay'` and exactly one
  `export const overlay: Overlay = <literal>`. The literal holds only object, array, string, number and boolean literals,
  templates with no substitution, and a `-` before a number. Comments are trivia. Anything else is `not-literal`
  (including syntax errors, a duplicate key and `null`), a wrong import is `bad-import`, a wrong export is `bad-export`.
- `src/source-guard.ts` runs before the parser. oxc-parser 0.156 crashes the whole process (SIGSEGV, not an exception)
  on deeply nested input: 6000 nested brackets on the main thread, 3000 in a worker thread, and 100000 chained `!`,
  `void`, `+1`, `a?b:`, `a=`, `a=>`, ` as T`, `- `, tagged templates, `a:` labels or `a!`. It also crashes on a chain of
  bracket pairs that never nest, because the parser still builds one nested node per pair: `Overlay[]`, `Overlay[0]`,
  `true[0]`, `true()` and `true[0]()` repeated 100000 times. Measured with the guard off, a chain of that kind survives
  40000 brackets and crashes at 50000 in a worker thread, and survives 80000 and crashes at 100000 on the main thread.
  The guard is a token whitelist (strings, templates, comments, numbers, `{}[]():,;=`, a fixed set of words and keys)
  with a bracket depth of 32, at most 2048 brackets in all (a valid overlay at the schema caps spells 1004), one `=` per
  declaration and a 1 MiB source cap, so a stream it passes has no operator or keyword that can chain deeply and no more
  than 2048 nodes to chain, about 20 times below the lowest crash. It is a guard, not a proof: it only ever rejects, and
  a random-token fuzz (20000 runs, log in the slice evidence) found two holes that are now closed: a signed number after
  a number (a `1-1-1-...` chain) and a flood of recoverable syntax errors, which oxc-parser materialises with the whole
  source line each (heap exhaustion). The worst case that remains is about one second for a source near the cap.
  Rejections are `size` (depth, bracket count, bytes) or `not-literal`, with a line and column.
- `canonicalOverlayJson` is compact UTF-8 JSON with object keys sorted by code point and array order kept.
  `overlayHash` is the lowercase hex SHA-256 of it (`node:crypto`; the Workers pass is deferred to M-03). The Keep
  receipt binds to it, so the form is frozen with I-01.
- SafeHtml checks every `insert.html` with parse5 in a `<template>` context. Tags: `div span p a ul ol li strong em img
  h1-h6 section button`. Comments, foreign (svg, math) and every other element are refused. Attributes are an allowlist:
  `class title lang dir role hidden style aria-* data-*`, `a` `href rel target`, `img` `src alt width height`, `button`
  `type disabled`. That is stricter than I-01 section 2, which names only `on*`, `javascript:` and the tag list: an
  allowlist is the only way to also refuse `srcset`, `ping`, `style` urls and `id` clobbering. `a[href]` is same-origin
  relative or `https:` and needs `rel` with `noopener`; `img[src]` is `data:`; `button` needs `type=button`; `style` follows
  the schema's css rule. The runtime (C-02) must insert the html by parsing it in a `<template>`, or the tree checked
  here is not the tree built.
- Guard v0 is compile-side and has no DOM. It compares the whitespace-normalized `css` (and `alt`) of every op `target`
  and `move.to` with the `css` of each `capture.sensitive` entry. `password`, `cc`, `otp`, `payment-frame` give
  `sensitive-block`; `amount`, `alert` add to `warnings.sensitive`. It is a known under-approximation: a different
  selector for the same element (`[type=password]` against `[type="password"]`, a class instead of an id, a descendant
  or ancestor selector) and any element reached only through the overlay's `css` or `routes` pass. The authoritative
  guard runs at apply time in C-02.
- a11y v0 adds a `warnings.a11y` entry when a `hide` or `move` target's `role` names a landmark (`banner navigation main
  contentinfo complementary search form region`). Only the anchor's own `role` is read.

## Side Effects

- None: `compileOverlaySource` is a pure function of its source and capture. It reads no file, network or clock.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/overlay` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/overlay` runs `test/unit/schema.unit.test.ts` (the schema contract),
  `test/unit/compile.unit.test.ts` (source form, hash, caps, guard v0, a11y v0, hostile sources) and
  `test/unit/safe-html.unit.test.ts` (denied markup, 400 generated fragments, 10000-deep nesting). Source fixtures are
  `test/fixtures/c-03/source/{valid,invalid}/*.txt`; an invalid fixture's name starts with the one code it must
  return, and the test asserts that code set exactly, so a fixture that also trips another code fails. A source that
  trips two codes goes in the hostile-source table, which only asserts that its code is present.
