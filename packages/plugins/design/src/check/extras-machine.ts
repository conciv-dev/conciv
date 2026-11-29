export * as ExtrasMachine from './extras-machine.js'
import {groupBy, keyBy, maxBy} from 'es-toolkit'
import type {DesignNode, Effect} from '../model/design.js'
import type {Row} from '../model/check.js'
import type {Live, Shadow} from '../model/live.js'
import {walkTree} from '../model/tree-machine.js'
import {ColorMachine} from '../geometry/color-machine.js'
import type {Tolerances} from '../tolerances.js'
import {walkLive, type IdReads} from './id-tree-machine.js'

function head(node: DesignNode, reads: IdReads) {
  const named = reads.named(node.id)
  return {
    node: node.id,
    id: named.id ?? node.id,
    name: node.figma?.name ?? '',
    selector: named.selector,
    source: named.source,
    confidence: named.confidence ?? 0,
    margin: named.margin ?? 0,
  }
}

function bottom(element: Live): number {
  return element.bounds.y + element.bounds.h
}

function sourceLine(source: string | null): string {
  if (source === null) return 'no source line'
  const cut = source.lastIndexOf(':')
  return cut < 0 ? source : source.slice(0, cut)
}

export function pageHeightRows(input: {
  readonly root: DesignNode
  readonly live: Live
  readonly reads: IdReads
  readonly width: number
  readonly scrollHeight: number
  readonly rules: Tolerances
}): Row[] {
  const {root, live, width} = input
  const frame = Math.round(root.figma?.box.h ?? root.box.h)
  const elements = walkLive(live).filter((element) => element !== live)
  const drawn = Math.round(Math.max(0, ...elements.map(bottom)))
  const page = drawn - frame > frame ? drawn : Math.round(Math.max(drawn, input.scrollHeight))
  const exact = width === Math.round(root.figma?.box.w ?? root.box.w)
  if (Math.abs(page - frame) <= (exact ? input.rules.geometryPx : frame)) return []
  const tall = elements.filter((element) => element.bounds.h > frame)
  const tallest = tall
    .filter((element) => !tall.some((other) => other.path.startsWith(`${element.path}/`)))
    .toSorted((a, b) => bottom(b) - bottom(a))[0]
  const named =
    tallest === undefined
      ? ''
      : `; the tallest element past the frame is ${tallest.tag}.${tallest.hints[0] ?? ''} at ${sourceLine(tallest.source)}, ${Math.round(tallest.bounds.h)} px`
  return [
    {
      ...head(root, input.reads),
      kind: 'page',
      text: `the page is ${page} px tall, the frame is ${frame}${named}`,
      magnitude: 'reflow',
      width,
      property: 'height',
      expected: `${frame}px`,
      actual: `${page}px`,
      delta: page - frame,
    },
  ]
}

function driftLabel(node: DesignNode): string {
  return `${node.figma?.name ?? node.id} [${node.id}]`
}

export function driftRows(input: {
  readonly root: DesignNode
  readonly reads: IdReads
  readonly width: number
  readonly rules: Tolerances
}): Row[] {
  const {root, reads, width, rules} = input
  const placed = walkTree(root).flatMap(({node, parent}) => {
    const element = reads.of(node.id)[0]
    if (element === undefined || element.bounds.w <= 0 || node.kind.type === 'text' || node.figma?.absolute === true)
      return []
    return [{node, parent, top: element.bounds.y}]
  })
  const origin = placed.find((entry) => entry.node === root)?.top ?? 0
  const drifts = placed.map((entry) => ({
    ...entry,
    by: Math.round(entry.top - origin - (entry.node.box.y - root.box.y)),
  }))
  const worst = maxBy(drifts, (entry) => Math.abs(entry.by))
  if (worst === undefined || Math.abs(worst.by) < rules.driftStepPx) return []
  const shifted = drifts.filter(
    (entry) => Math.abs(entry.by) >= rules.driftStepPx && Math.sign(entry.by) === Math.sign(worst.by),
  )
  if (Math.abs(worst.by) <= rules.geometryPx && shifted.length < drifts.length * rules.driftShare) return []
  const byNode = keyBy(drifts, (entry) => entry.node.id)
  const steps = Object.values(groupBy(drifts, (entry) => entry.parent?.id ?? '')).flatMap((group) => {
    const ordered = group.toSorted((a, b) => a.node.box.y - b.node.box.y)
    return ordered.flatMap((entry, index) => {
      const previous = ordered[index - 1]
      const before = previous ?? (entry.parent === null ? undefined : byNode[entry.parent.id])
      if (before === undefined) return []
      const step = entry.by - before.by
      return Math.sign(step) === Math.sign(worst.by) ? [{at: before.node, step, inside: previous === undefined}] : []
    })
  })
  const named = steps
    .toSorted((a, b) => Math.abs(b.step) - Math.abs(a.step))
    .slice(0, rules.driftSteps)
    .map(({at, step, inside}) => `${Math.abs(step)} px ${inside ? 'inside' : 'below'} ${driftLabel(at)}`)
  const designTop = Math.round(worst.node.box.y - root.box.y)
  return [
    {
      ...head(worst.node, reads),
      kind: 'page',
      text: `the page drifts from the design: ${driftLabel(worst.node)} sits ${Math.abs(worst.by)} px ${worst.by > 0 ? 'lower' : 'higher'} on the page than in the frame; the drift grows ${named.join(', ')}`,
      magnitude: 'reflow',
      width,
      property: 'top',
      expected: `${designTop}px`,
      actual: `${designTop + worst.by}px`,
      delta: worst.by,
    },
  ]
}

function shadowEffect(effect: Effect): boolean {
  return effect.type === 'inner-shadow' || effect.type === 'drop-shadow'
}

function effectDrawn(effect: Effect, element: Live, rules: Tolerances): boolean {
  const {styles} = element
  if (effect.type === 'layer-blur') return styles.blur.layer > 0
  if (!shadowEffect(effect)) return styles.blur.background > 0
  return styles.shadows.some((shadow) => shadowMatches(effect, shadow, rules))
}

function shadowMatches(effect: Effect, shadow: Shadow, rules: Tolerances): boolean {
  const near = (a: number, b: number | undefined) => Math.abs(a - (b ?? 0)) <= rules.geometryPx
  const shown = ColorMachine.alpha(shadow.color)
  if (shown === null || shadow.inset !== (effect.type === 'inner-shadow')) return false
  return (
    near(shadow.x, effect.x) &&
    near(shadow.y, effect.y) &&
    near(shadow.blur, effect.blur) &&
    near(shadow.spread, effect.spread) &&
    Math.abs(shown - (effect.opacity ?? 1)) <= rules.gate.effectAlpha &&
    ColorMachine.near(shadow.color, effect.color ?? '#000000', rules.colorDeltaE)
  )
}

function effectText(effect: Effect): string {
  const name = effect.type.replace('-', ' ')
  if (!shadowEffect(effect)) return `${name} ${effect.blur}px`
  return `${name} ${effect.x ?? 0} ${effect.y ?? 0} ${effect.blur}px ${effect.spread ?? 0}px ${effect.color ?? '#000000'} at ${Math.round((effect.opacity ?? 1) * 100)}%`
}

function effectFound(effect: Effect, element: Live): string {
  const {styles} = element
  if (effect.type === 'layer-blur') return styles.blur.layer > 0 ? `blur ${styles.blur.layer}px` : 'none'
  if (!shadowEffect(effect)) return styles.blur.background > 0 ? `backdrop blur ${styles.blur.background}px` : 'none'
  if (styles.shadows.length === 0) return 'none'
  return styles.shadows
    .map(({inset, x, y, blur, spread, color}) => `${inset ? 'inset ' : ''}${x} ${y} ${blur}px ${spread}px ${color}`)
    .join(', ')
}

export function effectRows(input: {
  readonly root: DesignNode
  readonly reads: IdReads
  readonly rules: Tolerances
}): Row[] {
  return walkTree(input.root).flatMap(({node}) => {
    const effects = node.figma?.fields.effects ?? []
    const element = input.reads.of(node.id)[0]
    if (effects.length === 0 || element === undefined) return []
    return effects.flatMap((effect): Row[] => {
      if (effectDrawn(effect, element, input.rules)) return []
      const expected = effectText(effect)
      const actual = effectFound(effect, element)
      return [
        {
          ...head(node, input.reads),
          kind: node.gate?.kind ?? node.kind.type,
          text: `wrong effect at [${node.id}]: ${expected} expected, ${actual} found`,
          magnitude: 'paint',
          property: 'effect',
          expected,
          actual,
        },
      ]
    })
  })
}
