import {readLengthPx} from '../model/length.js'
import type {CssHarvest} from './css-harvest.js'

export type DeclaredBoundary = {
  readonly px: number
  readonly condition: string
  readonly source: string
}

export type DeclaredBreakpoints = {
  readonly viewport: readonly DeclaredBoundary[]
  readonly container: readonly DeclaredBoundary[]
}

type Scope = 'viewport' | 'container'

type Found = DeclaredBoundary & {readonly scope: Scope}

type Conditioned = {readonly condition: string; readonly source: string}

const ONE_PIXEL = 1

const CONTAINER = 'container'

const SEGMENT = /@(media|container)\b([^@]*)/g

const FEATURE = /\(([^()]*)\)/g

const NAMED_WIDTH = /^(min|max)-width\s*:\s*(.+)$/

const SPANNED_WIDTH = /^(\S+)\s*(<=|<|>=|>)\s*width\s*(<=|<|>=|>)\s*(\S+)$/

const WIDTH_FIRST = /^width\s*(<=|<|>=|>)\s*(\S+)$/

const WIDTH_LAST = /^(\S+)\s*(<=|<|>=|>)\s*width$/

const EM_LENGTH = /^(-?\d+(?:\.\d+)?)em$/

const FLIPPED: Readonly<Record<string, string>> = {'<': '>', '<=': '>=', '>': '<', '>=': '<='}

const readConditionPx = (value: string): number | null => {
  const ems = EM_LENGTH.exec(value.trim())?.[1]
  return readLengthPx(ems === undefined ? value : `${ems}rem`)
}

const flipped = (operator: string | undefined): string | undefined =>
  operator === undefined ? undefined : FLIPPED[operator]

const boundaryAt = (operator: string | undefined, length: string | undefined): readonly number[] => {
  if (operator === undefined || length === undefined) return []
  const px = readConditionPx(length)
  if (px === null) return []
  return [operator === '>=' || operator === '<' ? Math.ceil(px) : Math.floor(px) + ONE_PIXEL]
}

const widthsOfFeature = (feature: string): readonly number[] => {
  const written = feature.trim()
  const named = NAMED_WIDTH.exec(written)
  if (named !== null) return boundaryAt(named[1] === 'min' ? '>=' : '<=', named[2])
  const spanned = SPANNED_WIDTH.exec(written)
  if (spanned !== null) return [...boundaryAt(flipped(spanned[2]), spanned[1]), ...boundaryAt(spanned[3], spanned[4])]
  const first = WIDTH_FIRST.exec(written)
  if (first !== null) return boundaryAt(first[1], first[2])
  const last = WIDTH_LAST.exec(written)
  return last === null ? [] : boundaryAt(flipped(last[2]), last[1])
}

const foundIn = (held: Conditioned): readonly Found[] =>
  [...held.condition.matchAll(SEGMENT)].flatMap((segment) => {
    const name = segment[1]
    const params = segment[2]
    if (name === undefined || params === undefined) return []
    const scope: Scope = name === CONTAINER ? 'container' : 'viewport'
    return [...params.matchAll(FEATURE)].flatMap((feature) =>
      widthsOfFeature(feature[1] ?? '').map(
        (px) => ({px, scope, condition: held.condition, source: held.source}) satisfies Found,
      ),
    )
  })

const sortedOnce = (found: readonly Found[]): readonly DeclaredBoundary[] => {
  const held = new Map<number, DeclaredBoundary>()
  for (const one of found)
    if (!held.has(one.px)) held.set(one.px, {px: one.px, condition: one.condition, source: one.source})
  return [...held.values()].toSorted((left, right) => left.px - right.px)
}

export const readDeclaredBreakpoints = (harvest: CssHarvest): DeclaredBreakpoints => {
  const found = [...harvest.declared, ...harvest.utilities, ...harvest.conditions].flatMap(foundIn)
  return {
    viewport: sortedOnce(found.filter((one) => one.scope === 'viewport')),
    container: sortedOnce(found.filter((one) => one.scope === CONTAINER)),
  }
}
