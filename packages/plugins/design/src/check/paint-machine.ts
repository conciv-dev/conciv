export * as PaintMachine from './paint-machine.js'
import type {Box} from '../model/design.js'
import type {Row} from '../model/check.js'
import type {Live, LiveStyles} from '../model/live.js'
import {BoxMachine} from '../geometry/box-machine.js'
import {ColorMachine} from '../geometry/color-machine.js'
import type {Tolerances} from '../tolerances.js'
import type {IdReads} from './id-tree-machine.js'
import type {Look} from './look-machine.js'

type PaintKind =
  | 'fill'
  | 'text color'
  | 'font family'
  | 'font weight'
  | 'font size'
  | 'line height'
  | 'radius'
  | 'border'
  | 'opacity'

type Compared = {
  readonly kind: PaintKind
  readonly expected: string
  readonly found: string
  readonly token: string | null
  readonly delta?: number
}

type Seen = {
  readonly look: Look
  readonly element: Live
  readonly boxed: readonly Live[]
  readonly ancestors: readonly Live[]
  readonly under: string
  readonly rules: Tolerances
}

type Family = {readonly parent: (element: Live) => Live | undefined}

const SIDES = ['top', 'right', 'bottom', 'left'] as const

export function liveParents(root: Live): Family {
  const pairs = collect(root, null)
  const byPath = Object.fromEntries(pairs.map(([element, parent]) => [element.path, parent]))
  return {parent: (element) => byPath[element.path] ?? undefined}
}

function collect(element: Live, parent: Live | null): Array<readonly [Live, Live | undefined]> {
  return [[element, parent ?? undefined], ...element.children.flatMap((child) => collect(child, element))]
}

function soleChild(element: Live): Live | undefined {
  const [only, ...rest] = element.children
  return only === undefined || rest.length > 0 ? undefined : only
}

function sameBoxed(element: Live, next: (element: Live) => Live | undefined, px: number): Live[] {
  const found = next(element)
  if (found === undefined) return []
  const a = BoxMachine.rounded(element.bounds)
  const b = BoxMachine.rounded(found.bounds)
  const same = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) <= px
  return same ? [found, ...sameBoxed(found, next, px)] : []
}

export function paintRows(input: {
  readonly looks: readonly Look[]
  readonly reads: IdReads
  readonly live: Live
  readonly held: readonly string[]
  readonly rules: Tolerances
}): Row[] {
  const {reads, rules} = input
  const family = liveParents(input.live)
  const soleParent = (element: Live) => {
    const parent = family.parent(element)
    return parent !== undefined && soleChild(parent) === element ? parent : undefined
  }
  const ancestors = (element: Live): Live[] => {
    const parent = family.parent(element)
    return parent === undefined ? [] : [parent, ...ancestors(parent)]
  }
  const behind = (element: Live | undefined): string => {
    if (element === undefined) return '#ffffff'
    return ColorMachine.opaque(element.styles.background) ? element.styles.background : behind(family.parent(element))
  }
  return input.looks.flatMap((look) => {
    const element = reads.of(look.node)[0]
    if (element === undefined) return []
    const boxed = [
      ...sameBoxed(element, soleChild, rules.geometryPx),
      ...sameBoxed(element, soleParent, rules.geometryPx),
    ]
    const under = behind(input.held.includes(look.node) ? element : family.parent(element))
    const seen: Seen = {look, element, boxed, ancestors: look.stroke === null ? [] : ancestors(element), under, rules}
    return compare(seen).map((found): Row => {
      const named = reads.named(look.node)
      return {
        node: look.node,
        id: named.id ?? look.node,
        name: look.name,
        selector: named.selector,
        source: named.source,
        confidence: named.confidence ?? 0,
        margin: named.margin ?? 0,
        kind: found.kind,
        text: `wrong ${found.kind} at [${look.node}]: ${found.token === null ? found.expected : `${found.token} (${found.expected})`} expected, ${found.found} found`,
        magnitude: 'paint',
        ...(found.token === null ? {} : {token: found.token}),
        property: found.kind,
        expected: found.expected,
        actual: found.found,
        ...(found.delta === undefined ? {} : {delta: found.delta}),
      }
    })
  })
}

function compare(seen: Seen): Compared[] {
  const {look} = seen
  if (look.fillKind === 'image' || (look.asset !== null && !look.image)) return []
  if (look.type === 'TEXT') return textRows(seen)
  return [...fillRows(seen), ...radiusRows(seen), ...borderRows(seen), ...opacityRows(seen)]
}

function near(seen: Seen, a: string, b: string): boolean {
  return ColorMachine.near(a, b, seen.rules.colorDeltaE)
}

function shownColor(element: Live, under: string): string {
  const {background} = element.styles
  return ColorMachine.blend(ColorMachine.opaque(background) ? background : under, under, 1)
}

function fillRows(seen: Seen): Compared[] {
  const {look, element, under} = seen
  const ends =
    look.gradient === null
      ? null
      : {
          from: ColorMachine.blend(look.gradient.from.color, under, look.gradient.from.opacity),
          to: ColorMachine.blend(look.gradient.to.color, under, look.gradient.to.opacity),
        }
  if (look.fillKind === 'gradient' && ends !== null && !near(seen, ends.from, ends.to)) return gradientRows(seen, ends)
  if (look.fillKind === 'none' || look.fill === null) return []
  const expected = ends?.from ?? ColorMachine.blend(look.fill, under, look.fillOpacity ?? 1)
  const found = shownColor(element, under)
  return near(seen, found, expected) ? [] : [{kind: 'fill', expected, found, token: look.tokenFill}]
}

function gradientRows(seen: Seen, ends: {readonly from: string; readonly to: string}): Compared[] {
  const {look, element, under} = seen
  const expected = `${ends.from} to ${ends.to}`
  const found = element.styles.gradient
  if (found === null) return [{kind: 'fill', expected, found: shownColor(element, under), token: look.tokenFill}]
  const shownFrom = ColorMachine.blend(found.from, under, 1)
  const shownTo = ColorMachine.blend(found.to, under, 1)
  if (near(seen, shownFrom, ends.from) && near(seen, shownTo, ends.to)) return []
  return [{kind: 'fill', expected, found: `${found.from} to ${found.to}`, token: look.tokenFill}]
}

export function firstFamily(family: string): string {
  return (family.split(',')[0] ?? '').replaceAll('"', '').replaceAll("'", '').trim().toLowerCase()
}

function hundred(weight: number): number {
  return Math.round(weight / 100) * 100
}

function textRows(seen: Seen): Compared[] {
  const {look, element, under} = seen
  const {styles} = element
  const token = look.tokenFont
  const family = firstFamily(styles.fontFamily)
  const color = look.fill === null ? null : ColorMachine.blend(look.fill, under, look.fillOpacity ?? 1)
  const shown = ColorMachine.blend(styles.color, under, styles.opacity)
  return [
    ...(color === null || near(seen, shown, color)
      ? []
      : [{kind: 'text color' as const, expected: color, found: shown, token: look.tokenFill}]),
    ...(look.fontFamily === null || family === look.fontFamily.toLowerCase()
      ? []
      : [{kind: 'font family' as const, expected: look.fontFamily, found: family, token}]),
    ...(look.fontWeight === null || hundred(look.fontWeight) === hundred(styles.fontWeight)
      ? []
      : [
          {
            kind: 'font weight' as const,
            expected: `${look.fontWeight}`,
            found: `${styles.fontWeight}`,
            token,
            delta: styles.fontWeight - look.fontWeight,
          },
        ]),
    ...pxRow('font size', look.fontSize, styles.fontSize, token, seen.rules.gate.fontSizePx),
    ...lineRows(look, styles, token, seen.rules),
  ]
}

function lineRows(look: Look, styles: LiveStyles, token: string | null, rules: Tolerances): Compared[] {
  const found = styles.lineHeight
  if (look.line === 'trimmed') return []
  if (look.line === 'auto')
    return found === null ? [] : pxRow('line height', look.lineHeight, found, token, rules.autoLinePx)
  const shown = found ?? styles.fontSize * rules.gate.normalLineHeight
  return pxRow('line height', look.lineHeight, shown, token, rules.gate.fixedLineSlackPx)
}

function radiusRows(seen: Seen): Compared[] {
  const {look, element} = seen
  if (look.fillKind === 'none' && look.stroke === null) return []
  return pxRow('radius', look.radius ?? 0, element.styles.radius, look.tokenRadius, seen.rules.gate.radiusPx)
}

function opacityRows(seen: Seen): Compared[] {
  const {look, element, under} = seen
  if (look.fillKind !== 'solid' || look.fill === null) return []
  const own = look.opacity ?? 1
  const background = ColorMachine.opaque(element.styles.background) ? element.styles.background : look.fill
  const expected = ColorMachine.blend(look.fill, under, own * (look.fillOpacity ?? 1))
  const shown = element.styles.opacity
  const found = ColorMachine.blend(background, under, shown)
  if (near(seen, expected, found) || own === shown) return []
  return [
    {kind: 'opacity', expected: `${own} ${expected}`, found: `${shown} ${found}`, token: null, delta: shown - own},
  ]
}

function pxRow(
  kind: PaintKind,
  expected: number | null,
  found: number,
  token: string | null,
  slack: number,
): Compared[] {
  if (expected === null || Math.abs(expected - found) <= slack) return []
  return [{kind, expected: `${expected}px`, found: `${found}px`, token, delta: found - expected}]
}

function borderRows(seen: Seen): Compared[] {
  const told = borderRow(seen)
  return told === null ? [] : [{kind: 'border', ...told, token: seen.look.tokenStroke}]
}

function borderRow(seen: Seen): {expected: string; found: string} | null {
  const {look, element, ancestors, rules} = seen
  const {stroke} = look
  if (stroke === null) return null
  const {border} = element.styles
  const wanted: readonly string[] | null =
    look.strokeSides === null ? null : SIDES.filter((side) => (look.strokeSides?.[side] ?? 0) > 0)
  const weight =
    look.strokeSides === null
      ? (look.strokeWeight ?? 1)
      : Math.max(...SIDES.map((side) => look.strokeSides?.[side] ?? 0))
  const where = (sides: readonly string[]) => (wanted === null ? '' : ` on ${sides.join(', ')}`)
  const shown =
    border.style === 'none' || border.width === 0
      ? 'none'
      : `${border.width}px ${border.color}${where(border.sides.map((side) => side.side))}`
  const lines = (one: Live): string[] => {
    const drawn = one.styles.border
    return drawn.width === weight && near(seen, drawn.color, stroke) ? drawn.sides.map((side) => side.side) : []
  }
  const own = [element, ...seen.boxed]
  const aligned = look.strokeAlign === null ? '' : ` ${look.strokeAlign}`
  const told = {expected: `${weight}px ${stroke}${aligned}${where(wanted ?? [])}`, found: shown}
  if (wanted === null) return own.some((one) => lines(one).length > 0) ? null : told
  if (own.some((one) => lines(one).join() === wanted.join())) return null
  const edge = BoxMachine.rounded(element.bounds)
  const drawsOn = (side: string) => (one: Live) =>
    lines(one).includes(side) && flush(BoxMachine.rounded(one.bounds), edge, side, rules.geometryPx)
  const kin = [...own, ...ancestors, ...descendants(element)]
  const extra = own.flatMap(lines).filter((side) => !wanted.includes(side) && !ancestors.some(drawsOn(side)))
  return wanted.every((side) => kin.some(drawsOn(side))) && extra.length === 0 ? null : told
}

function descendants(element: Live): Live[] {
  return element.children.flatMap((child) => [child, ...descendants(child)])
}

function flush(box: Box, edge: Box, side: string, px: number): boolean {
  const across = side === 'top' || side === 'bottom'
  const start = across ? box.x - edge.x : box.y - edge.y
  const end = across ? BoxMachine.right(box) - BoxMachine.right(edge) : BoxMachine.bottom(box) - BoxMachine.bottom(edge)
  const line = (one: Box) => {
    if (side === 'top') return one.y
    if (side === 'bottom') return BoxMachine.bottom(one)
    if (side === 'left') return one.x
    return BoxMachine.right(one)
  }
  return start <= px && end >= -px && Math.abs(line(box) - line(edge)) <= px
}
