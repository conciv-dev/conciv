import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {evaluateFomAtWidth, type Unevaluable} from '../figma/fom-at-width.js'
import type {Hint} from '../hints/hint.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {WidthRun} from '../page/intervals.js'

export type DesignAtInterval = {
  readonly interval: WidthRun
  readonly width: number
  readonly measured: Measured
  readonly design: Tree<FomNode> | null
  readonly unevaluable: readonly Unevaluable[]
}

const NO_REASONS: readonly Unevaluable[] = []

const NONE = 0

const SAID_EXAMPLES = 5

const statesAutoLayout = (node: FomNode): boolean => node.autoLayout !== null || node.children.some(statesAutoLayout)

const sayDrawnOnly = (input: {
  readonly root: FomNode
  readonly drawn: number
  readonly width: number
}): Unevaluable => ({
  key: input.root.key,
  reason: `${input.root.name} states no auto-layout anywhere, so the design is evidence at the ${input.drawn}px it was drawn at and states nothing at ${input.width}px`,
})

export const designAtIntervals = (input: {
  readonly design: Tree<FomNode>
  readonly readings: readonly Measured[]
}): readonly DesignAtInterval[] => {
  const drawn = Math.round(input.design.root.box.w)
  const responsive = statesAutoLayout(input.design.root)
  return input.readings.map((measured): DesignAtInterval => {
    const width = Math.round(measured.width)
    const at = {interval: measured.interval, width, measured}
    if (width === drawn) return {...at, design: input.design, unevaluable: NO_REASONS}
    if (!responsive) return {...at, design: null, unevaluable: [sayDrawnOnly({root: input.design.root, drawn, width})]}
    const evaluated = evaluateFomAtWidth({tree: input.design, width})
    return {...at, design: evaluated.tree, unevaluable: evaluated.unevaluable}
  })
}

export const sayUnevaluable = (
  at: readonly {readonly width: number; readonly unevaluable: readonly Unevaluable[]}[],
): Effect.Effect<void> => {
  const dropped = at.flatMap((one) => one.unevaluable.map((reason) => ({width: one.width, ...reason})))
  const shown = dropped.slice(NONE, SAID_EXAMPLES)
  return dropped.length === NONE
    ? Effect.void
    : Log.warn('design could not evaluate every node of the design at the widths the page was read at', {
        unevaluable: dropped.length,
        widths: shown.map((one) => one.width),
        keys: shown.map((one) => one.key),
        reasons: shown.map((one) => one.reason),
      })
}

export const comparedAt = (input: {
  readonly hints: readonly Hint[]
  readonly unevaluable: readonly Unevaluable[]
}): readonly Hint[] => {
  const unplaced = new Set(input.unevaluable.map((one) => one.key))
  return input.hints.filter((hint) => !('design' in hint) || !unplaced.has(hint.design.key))
}

export const unionOfIntervals = (grouped: readonly {readonly hints: readonly Hint[]}[]): readonly Hint[] => {
  const held = new Map<string, Hint>()
  for (const one of grouped) for (const hint of one.hints) held.set(JSON.stringify(hint), hint)
  return [...held.values()]
}
