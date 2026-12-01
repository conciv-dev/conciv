const HEADER = "import type {Overlay} from '@internal/overlay'\n\n"

function overlaySource(literal: string): string {
  return `${HEADER}export const overlay: Overlay = ${literal}\n`
}

export const HIDE_BANNER = overlaySource(
  "{v: 1, ops: [{id: 'hide-banner', kind: 'hide', target: {css: '#cookie-banner'}}]}",
)

export const HIDE_BANNER_CANONICAL =
  '{"ops":[{"id":"hide-banner","kind":"hide","target":{"css":"#cookie-banner"}}],"v":1}'

export const HIDE_BANNER_HASH = '90b78d6252ab8ea7bcaba14cdb37b7018da5733e927d640b24c6732c4f11361b'

export const HIDE_NAV = overlaySource(
  "{v: 1, ops: [{id: 'hide-nav', kind: 'hide', target: {css: 'nav', role: 'navigation'}}]}",
)

export const HIDE_PASSWORD = overlaySource(
  "{v: 1, ops: [{id: 'hide-password', kind: 'hide', target: {css: 'input[type=password]'}}]}",
)

export const HIDE_PRICE = overlaySource("{v: 1, ops: [{id: 'hide-price', kind: 'hide', target: {css: '.price'}}]}")

export const SCRIPT_INSERT = overlaySource(
  "{v: 1, ops: [{id: 'x', kind: 'insert', target: {css: 'main'}, position: 'append', html: '<script>1</script>'}]}",
)

export const INVALID_SOURCES: readonly (readonly [string, string | null, string])[] = [
  ['a workspace with no overlay file', null, 'src/overlay.ts'],
  ['an identifier where a literal belongs', overlaySource('base'), 'program'],
  ['a call', overlaySource('make()'), 'program'],
  [
    'a wrong import',
    "import type {Overlay} from 'somewhere'\n\nexport const overlay: Overlay = {v: 1, ops: []}\n",
    'program[0]',
  ],
  ['no export', `${HEADER}const overlay: Overlay = {v: 1, ops: []}\n`, 'program'],
  [
    'an unknown op kind',
    overlaySource("{v: 1, ops: [{id: 'x', kind: 'run', target: {css: 'a'}}]}"),
    'overlay.ops[0].kind',
  ],
  ['script markup in an insert', SCRIPT_INSERT, 'overlay.ops[0].html'],
  ['a source that is not code', 'not a program (', 'program'],
]
