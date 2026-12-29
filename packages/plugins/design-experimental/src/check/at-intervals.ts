import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {evaluateFomAtWidth, type Unevaluable} from '../figma/fom-at-width.js'
import {readHints} from '../hints/hint-reader.js'
import type {Hint} from '../hints/hint.js'
import type {Dialect} from '../model/dialect.js'
import type {Mapping} from '../model/mapping.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {WidthBand, WidthRun} from '../page/intervals.js'
import {fitUnit, readStatedSpacings} from '../resolve/unit-fit.js'
import type {Resolver} from '../services/resolver.js'
import {readExpressible, type Expressible} from '../tools/expressible.js'
import type {DesignRef, IntervalFindings, Region} from '../tools/schemas.js'

export type DesignAtInterval = {
  readonly interval: WidthRun
  readonly width: number
  readonly measured: Measured
  readonly design: Tree<FomNode> | null
  readonly unevaluable: readonly Unevaluable[]
}

const NO_REASONS: readonly Unevaluable[] = []

const NO_HINTS: Expressible = {hints: [], unexpressible: []}

const NONE = 0

const SAID_EXAMPLES = 5

const statesReflow = (node: FomNode): boolean => node.reflow !== null || node.children.some(statesReflow)

const sayDrawnOnly = (input: {
  readonly root: FomNode
  readonly drawn: number
  readonly width: number
}): Unevaluable => ({
  key: input.root.key,
  reason: `${input.root.name} states no reflow rule anywhere, so the design is evidence at the ${input.drawn}px it was drawn at and states nothing at ${input.width}px: an auto-layout squeezed to another width is this reader's arrangement and not the designer's, and where a design is responsive it says so in a second frame a re-layout cannot read`,
})

export const designAtIntervals = (input: {
  readonly design: Tree<FomNode>
  readonly readings: readonly Measured[]
}): readonly DesignAtInterval[] => {
  const drawn = Math.round(input.design.root.box.w)
  const responsive = statesReflow(input.design.root)
  return input.readings.map((measured): DesignAtInterval => {
    const width = Math.round(measured.width)
    const at = {interval: measured.interval, width, measured}
    if (width === drawn) return {...at, design: input.design, unevaluable: NO_REASONS}
    if (!responsive) return {...at, design: null, unevaluable: [sayDrawnOnly({root: input.design.root, drawn, width})]}
    const evaluated = evaluateFomAtWidth({tree: input.design, width})
    return {...at, design: evaluated.tree, unevaluable: evaluated.unevaluable}
  })
}

export const comparedWidths = (at: readonly {readonly design: Tree<FomNode> | null}[]): number =>
  at.filter((one) => one.design !== null).length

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

export const comparedAt = (input: Expressible & {readonly unevaluable: readonly Unevaluable[]}): Expressible => {
  const unplaced = new Set(input.unevaluable.map((one) => one.key))
  return {
    hints: input.hints.filter((hint) => !('design' in hint) || !unplaced.has(hint.design.key)),
    unexpressible: input.unexpressible.filter((one) => one.design === null || !unplaced.has(one.design.key)),
  }
}

export const unionOfIntervals = (grouped: readonly {readonly hints: readonly Hint[]}[]): readonly Hint[] => {
  const held = new Map<string, Hint>()
  for (const one of grouped) for (const hint of one.hints) held.set(JSON.stringify(hint), hint)
  return [...held.values()]
}

export type FramedReadings = {
  readonly design: DesignRef
  readonly band: WidthBand
  readonly tree: Tree<FomNode>
  readonly readings: readonly Measured[]
  readonly value: Mapping
}

export const findingsAtIntervals = (input: {
  readonly frame: FramedReadings
  readonly dialect: Dialect
  readonly resolver: Resolver
  readonly region: Region
}): {readonly intervals: readonly IntervalFindings[]; readonly compared: number} => {
  const unit = fitUnit(readStatedSpacings(input.frame.tree))
  const evaluated = designAtIntervals({design: input.frame.tree, readings: input.frame.readings})
  const intervals = evaluated.map((at): IntervalFindings => {
    const read =
      at.design === null
        ? NO_HINTS
        : comparedAt({
            ...readHints({
              design: at.design,
              page: at.measured.dom,
              cssom: at.measured.cssom,
              mapping: input.frame.value,
              dialect: input.dialect,
              resolver: input.resolver,
              unit,
              region: input.region,
            }),
            unevaluable: at.unevaluable,
          })
    const expressible = readExpressible(read.hints)
    return {
      design: input.frame.design,
      governs: input.frame.band,
      interval: at.interval,
      width: at.width,
      unevaluable: [...at.unevaluable],
      hints: [...expressible.hints],
      unexpressible: [...read.unexpressible, ...expressible.unexpressible],
    }
  })
  return {intervals, compared: comparedWidths(evaluated)}
}
