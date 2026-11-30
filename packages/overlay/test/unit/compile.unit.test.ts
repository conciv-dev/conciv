import {describe, expect, test} from 'vitest'
import {canonicalOverlayJson, compileOverlaySource, OverlaySchema} from '../../src/overlay.js'
import {
  captureWith,
  FIXED_HASH,
  FIXED_OVERLAY,
  HEADER_LINE,
  hideOp,
  inlineSource,
  insertOp,
  LANDMARKS,
  MAX_BRACKETS,
  moveOp,
  PERMUTED_OVERLAY,
  SENSITIVE_REASONS,
  TWIN,
} from '../utils/compile-cases.js'
import {
  annotationSource,
  hideOverlay,
  invalidSources,
  readExpectedCode,
  readFixtureName,
  readHash,
  readOutcome,
  readOverlay,
  renderSource,
  repeatSource,
  SOURCE_HEADER,
  validOverlayJson,
  validSources,
} from '../utils/compile-fixtures.js'

describe('the source form', () => {
  const twin = validOverlayJson[`../fixtures/i-01/valid/${TWIN}`]
  const accepted: [string, string, unknown][] = [
    ...Object.entries(validSources).map(([path, source]): [string, string, unknown] => [path, source, twin]),
    ...Object.entries(validOverlayJson).map(([path, fixture]): [string, string, unknown] => [
      path,
      renderSource(fixture),
      fixture,
    ]),
    ['semicolons', `${HEADER_LINE};\nexport const overlay: Overlay = {v: 1, ops: []};\n`, {v: 1, ops: []}],
    [
      'crlf line endings',
      `${HEADER_LINE}\r\nexport const overlay: Overlay = {\r\n  v: 1,\r\n  ops: [],\r\n}\r\n`,
      {v: 1, ops: []},
    ],
    ['a byte order mark', `﻿${inlineSource('{v: 1, ops: []}')}`, {v: 1, ops: []}],
    ['a hashbang', `#!/usr/bin/env node\n${inlineSource('{v: 1, ops: []}')}`, {v: 1, ops: []}],
    [
      'block comments',
      `${HEADER_LINE} /* a ' quote */\nexport const overlay: Overlay = {v: 1, /* ] */ ops: []}`,
      {v: 1, ops: []},
    ],
    ['quoted keys', inlineSource(`{'v': 1, "ops": []}`), {v: 1, ops: []}],
    ['one line', `${HEADER_LINE}; export const overlay: Overlay = {v: 1, ops: []}`, {v: 1, ops: []}],
  ]

  test.for(accepted)('compiles %s to the overlay it spells', ([, source, expected]) => {
    const result = compileOverlaySource(source)
    expect(readOverlay(result)).toEqual(OverlaySchema.parse(expected))
    expect(readHash(result)).toMatch(/^[0-9a-f]{64}$/)
    expect(readHash(result)).toBe(readHash(compileOverlaySource(renderSource(expected))))
  })

  test.for(Object.entries(invalidSources))('refuses %s with exactly the code in its name', ([path, source]) => {
    const name = readFixtureName(path)
    expect([name, readOutcome(compileOverlaySource(source))]).toEqual([name, readExpectedCode(path)])
  })

  test.for([
    [
      'a source over 1 MiB',
      `${HEADER_LINE}\n// ${'x'.repeat(1048576)}\nexport const overlay: Overlay = {v: 1, ops: []}`,
      'size',
    ],
    ['brackets 40 deep', repeatSource('', '[', 40, ']'.repeat(40)), 'size'],
    ['100000 nested arrays', repeatSource('', '[', 100000, ']'.repeat(100000)), 'size'],
    ['100000 nested objects', repeatSource('', '{a:', 100000, `1${'}'.repeat(100000)}`), 'size'],
    ['100000 parentheses', repeatSource('', '(', 100000, `1${')'.repeat(100000)}`), 'size'],
    ['100000 nots', repeatSource('', '!', 100000, '1'), 'not-literal'],
    ['100000 void operators', repeatSource('', 'void ', 100000, '1'), 'not-literal'],
    ['a 100000 term sum', repeatSource('1', '+1', 100000), 'not-literal'],
    ['a 100000 term difference', repeatSource('1', '-1', 100000), 'not-literal'],
    ['100000 conditionals', repeatSource('', 'a?b:', 100000, 'c'), 'not-literal'],
    ['100000 assignments', repeatSource('', 'a=', 100000, 'c'), 'not-literal'],
    ['100000 assignments to a known name', repeatSource('', 'overlay=', 100000, '1'), 'not-literal'],
    ['100000 arrows', repeatSource('', 'a=>', 100000, 'c'), 'not-literal'],
    ['100000 type assertions', repeatSource('1', ' as any', 100000), 'not-literal'],
    ['100000 asserted names', repeatSource('1', ' as as', 100000), 'not-literal'],
    ['100000 negations', repeatSource('', '- ', 100000, '1'), 'not-literal'],
    ['100000 tagged templates', repeatSource('type', '`a`', 100000), 'not-literal'],
    ['100000 labels', `${SOURCE_HEADER}export const overlay: Overlay = 1\n${'a:'.repeat(100000)} 1`, 'not-literal'],
    ['100000 non-null marks', repeatSource('a', '!', 100000), 'not-literal'],
    ['100000 array types', annotationSource('[]', 100000), 'size'],
    ['100000 indexed access types', annotationSource('[0]', 100000), 'size'],
    ['300000 array types', annotationSource('[]', 300000), 'size'],
    ['100000 indexed access types naming a type', annotationSource('[Overlay]', 100000), 'size'],
    ['100000 member accesses', repeatSource('true', '[0]', 100000), 'size'],
    ['100000 calls', repeatSource('true', '()', 100000), 'size'],
    ['100000 member access and call pairs', repeatSource('true', '[0]()', 100000), 'size'],
    ['100000 member accesses on an object', repeatSource('{v: 1, ops: []}', '[0]', 100000), 'size'],
    [`${MAX_BRACKETS} brackets, the cap`, annotationSource('[]', MAX_BRACKETS - 2), 'bad-export'],
    [`${MAX_BRACKETS + 1} brackets, one over the cap`, annotationSource('[]', MAX_BRACKETS - 1), 'size'],
    [
      'a stray const before a specifier export',
      `${SOURCE_HEADER}const overlay: Overlay = {v: 1, ops: []}\n\nexport {overlay}\n`,
      'bad-export',
    ],
    ['100000 syntax errors', repeatSource('', ',[]', 100000), 'not-literal'],
    ['40000 declarators after the value', `${inlineSource('1')}${',let'.repeat(40000)}\n`, 'not-literal'],
    ['40000 empty declarators after the value', `${inlineSource('1')}${',[]'.repeat(40000)}\n`, 'not-literal'],
    ['40000 repeated export words', `${inlineSource('1')}${' export'.repeat(40000)}\n`, 'not-literal'],
    ['40000 invalid numbers', `${inlineSource('[')}${'1_,'.repeat(40000)}]\n`, 'not-literal'],
    ['200 bad values', inlineSource(`{v: 1, ops: [${'x, '.repeat(200)}]}`), 'not-literal'],
  ] as const)('refuses %s and reports at most 50 errors', ([, source, code]) => {
    const result = compileOverlaySource(source)
    expect(readOutcome(result).split(',')).toContain(code)
    expect(result.ok ? 0 : result.errors.length).toBeLessThanOrEqual(50)
  })
})

describe('the overlay hash', () => {
  test('is the sha-256 of the compact code-point-sorted json', () => {
    expect(readHash(compileOverlaySource(renderSource(FIXED_OVERLAY)))).toBe(FIXED_HASH)
    expect(readHash(compileOverlaySource(renderSource(PERMUTED_OVERLAY)))).toBe(FIXED_HASH)
    const edited = readHash(compileOverlaySource(renderSource({...FIXED_OVERLAY, routes: ['/']})))
    expect([edited.length, edited === FIXED_HASH]).toEqual([64, false])
    const overlay = OverlaySchema.parse(FIXED_OVERLAY)
    expect(canonicalOverlayJson({...overlay, ops: overlay.ops.toReversed()})).not.toBe(canonicalOverlayJson(overlay))
    const props = {'\u{1f600}': 'b', '～': 'a'}
    const styled = {v: 1 as const, ops: [{id: 'set-style', kind: 'setStyle' as const, target: {css: 'h1'}, props}]}
    expect(canonicalOverlayJson(styled)).toBe(
      '{"ops":[{"id":"set-style","kind":"setStyle","props":{"～":"a","\u{1f600}":"b"},"target":{"css":"h1"}}],"v":1}',
    )
  })
})

describe('the caps and the schema', () => {
  test.for([
    ['exactly 200 ops', {v: 1, ops: Array.from({length: 200}, (_, index) => hideOp(index))}, 'ok', ''],
    ['css of exactly 65536 bytes', {v: 1, css: `.a{}${' '.repeat(65532)}`, ops: []}, 'ok', ''],
    ['html of exactly 51200 bytes', {v: 1, ops: [insertOp('x'.repeat(51200))]}, 'ok', ''],
    [
      '200 moves with three fallback selectors on each side',
      {v: 1, routes: [], essential: [], ops: Array.from({length: 200}, (_, index) => moveOp(index))},
      'ok',
      '',
    ],
    ['201 ops', {v: 1, ops: Array.from({length: 201}, (_, index) => hideOp(index))}, 'size', 'overlay.ops'],
    ['css over 65536 bytes', {v: 1, css: `.a{}${' '.repeat(65533)}`, ops: []}, 'size', 'overlay.css'],
    ['html over 51200 bytes', {v: 1, ops: [insertOp('x'.repeat(51201))]}, 'size', 'overlay.ops[0].html'],
    [
      'an overlay over 262144 bytes',
      {v: 1, ops: Array.from({length: 6}, (_, index) => insertOp('x'.repeat(51200), `add-${index}`))},
      'size',
      'overlay',
    ],
    ['an unknown op kind', {v: 1, ops: [{id: 'x', kind: 'eval', target: {css: 'a'}}]}, 'schema', 'overlay.ops[0].kind'],
    ['an unknown key', {v: 1, ops: [], extra: true}, 'schema', 'overlay'],
    ['the wrong version', {v: 2, ops: []}, 'schema', 'overlay.v'],
    ['a remote css url', {v: 1, css: '.a{background:url(https://x.test/a.png)}', ops: []}, 'schema', 'overlay.css'],
    ['a duplicate op id', {v: 1, ops: [hideOp(1), hideOp(1)]}, 'schema', 'overlay.ops'],
    ['a negative nth', hideOverlay({css: 'a', nth: -1}), 'schema', 'overlay.ops[0].target.nth'],
  ] as const)('%s', ([, value, outcome, path]) => {
    const result = compileOverlaySource(renderSource(value))
    expect(readOutcome(result)).toBe(outcome)
    expect(result.ok ? '' : result.errors[0]?.path).toBe(path)
  })
})

describe('guard v0 and a11y v0', () => {
  const move = (to: string) => ({
    v: 1,
    ops: [{id: 'shift', kind: 'move', target: {css: '.note'}, to: {css: to}, position: 'append'}],
  })
  const KIND_FIELDS: Record<string, Record<string, unknown>> = {
    hide: {},
    move: {to: {css: 'y'}, position: 'after'},
    addClass: {class: 'tone'},
  }
  const landmarkOp = (kind: string, role: string) => ({
    v: 1,
    ops: [{id: 'm', kind, target: {css: 'x', role}, ...KIND_FIELDS[kind]}],
  })

  test.for([
    ...SENSITIVE_REASONS.map(
      ([reason, css, outcome]) => [reason, hideOverlay({css}), [{css, reason}], outcome] as const,
    ),
    [
      'whitespace collapsed and trimmed',
      hideOverlay({css: '  div   >  input.pin '}),
      [{css: 'div > input.pin', reason: 'otp'}],
      'sensitive-block',
    ],
    [
      'a fallback selector',
      hideOverlay({css: 'span.other', alt: ['input.pin']}),
      [{css: 'input.pin', reason: 'otp'}],
      'sensitive-block',
    ],
    ['a different selector', hideOverlay({css: 'input.name'}), [{css: 'input.pin', reason: 'otp'}], 'ok'],
    ['no capture', hideOverlay({css: 'input.pin'}), undefined, 'ok'],
    [
      'a move into a payment frame',
      move('iframe.pay'),
      [{css: 'iframe.pay', reason: 'payment-frame'}],
      'sensitive-block',
    ],
    ['a move beside a total', move('.order-total'), [{css: '.order-total', reason: 'amount'}], 'ok+warn'],
    ...LANDMARKS.map(
      (role) => [`hiding the ${role} landmark`, landmarkOp('hide', role), undefined, 'ok+warn'] as const,
    ),
    ['moving a landmark', landmarkOp('move', 'navigation'), undefined, 'ok+warn'],
    ['hiding a button', landmarkOp('hide', 'button'), undefined, 'ok'],
    ['styling a landmark', landmarkOp('addClass', 'banner'), undefined, 'ok'],
  ] as const)('%s', ([, overlay, sensitive, outcome]) => {
    const capture = sensitive ? captureWith(sensitive.map(({css, reason}) => ({anchor: {css}, reason}))) : undefined
    const result = compileOverlaySource(renderSource(overlay), {capture})
    expect(readOutcome(result)).toBe(outcome)
  })
})

describe('wide objects', () => {
  test('a 30000-key object compiles in linear time', () => {
    const keys = Array.from({length: 30000}, (_, index) => `k${index}:1`).join(',')
    const started = performance.now()
    const result = compileOverlaySource(`${SOURCE_HEADER}export const overlay: Overlay = {v:1,ops:[],${keys}}\n`)
    expect(performance.now() - started).toBeLessThan(2000)
    expect(readOutcome(result)).toBe('schema')
  })

  test('a duplicate key is refused as not-literal', () => {
    const result = compileOverlaySource(`${SOURCE_HEADER}export const overlay: Overlay = {v:1,ops:[],a:1,a:2}\n`)
    const codes = result.ok ? [] : result.errors.map((error) => `${error.code}:${error.path}`)
    expect(codes).toContain('not-literal:overlay.a')
  })
})
