import {diffArrays} from 'diff'
import type {Machine} from '../model/machine.js'
import type {KeyedFile, Opening} from '../model/opening.js'
import type {Hashed} from '../model/tree.js'
import {digest} from './stamp-machine.js'

export type KeyInput = Hashed & {
  readonly file: string
  readonly before: KeyedFile | null
  readonly after: readonly Opening[]
}

export type Reminted = {readonly opening: number; readonly copied: string; readonly minted: string}

export type KeyOutput = Hashed & {
  readonly keys: Readonly<Record<number, string>>
  readonly reminted: readonly Reminted[]
}

export type KeyMachine = Machine<KeyInput, KeyOutput>

type Aligned = {readonly tag: string; readonly text: string}

type Held = Aligned & {readonly key: string}

type Pair = readonly [number, number]

type Gap = {readonly from: number; readonly fromEnd: number; readonly to: number; readonly toEnd: number}

type Walk = {
  readonly from: number
  readonly to: number
  readonly gapFrom: number
  readonly gapTo: number
  readonly pairs: readonly Pair[]
  readonly gaps: readonly Gap[]
}

const NOTHING = 0

export const mintKey = (input: {readonly file: string; readonly index: number; readonly text: string}): string =>
  digest([input.file, String(input.index), input.text])

export const heldOpenings = (before: KeyedFile | null): readonly Held[] => {
  if (before === null) return []
  const indices = Object.keys(before.openings)
    .map((index) => Number.parseInt(index, 10))
    .toSorted((one, other) => one - other)
  return indices.flatMap((index) => {
    const held = before.openings[index]
    return held === undefined ? [] : [{key: held.key, tag: held.tag, text: held.text}]
  })
}

const withGap = (walk: Walk): readonly Gap[] => {
  if (walk.from === walk.gapFrom || walk.to === walk.gapTo) return walk.gaps
  return [...walk.gaps, {from: walk.gapFrom, fromEnd: walk.from, to: walk.gapTo, toEnd: walk.to}]
}

const align = (
  before: readonly Aligned[],
  after: readonly Aligned[],
  same: (left: Aligned, right: Aligned) => boolean,
): {readonly pairs: readonly Pair[]; readonly gaps: readonly Gap[]} => {
  const start: Walk = {from: 0, to: 0, gapFrom: 0, gapTo: 0, pairs: [], gaps: []}
  const walked = diffArrays<Aligned>([...before], [...after], {comparator: same}).reduce((walk, change): Walk => {
    if (change.added) return {...walk, to: walk.to + change.count}
    if (change.removed) return {...walk, from: walk.from + change.count}
    const kept = Array.from({length: change.count}, (_unused, offset): Pair => [walk.from + offset, walk.to + offset])
    const from = walk.from + change.count
    const to = walk.to + change.count
    return {from, to, gapFrom: from, gapTo: to, pairs: [...walk.pairs, ...kept], gaps: withGap(walk)}
  }, start)
  return {pairs: walked.pairs, gaps: withGap(walked)}
}

export const carriedKeys = (before: KeyedFile | null, after: readonly Opening[]): Readonly<Record<number, string>> => {
  const held = heldOpenings(before)
  if (held.length === NOTHING) return {}
  const now: readonly Aligned[] = after.map((opening) => ({tag: opening.tag, text: opening.text}))
  const exact = align(held, now, (left, right) => left.text === right.text)
  const retagged = exact.gaps.flatMap((gap) =>
    align(
      held.slice(gap.from, gap.fromEnd),
      now.slice(gap.to, gap.toEnd),
      (left, right) => left.tag === right.tag,
    ).pairs.map(([from, to]): Pair => [from + gap.from, to + gap.to]),
  )
  return Object.fromEntries(
    [...exact.pairs, ...retagged].flatMap(([from, to]) => {
      const key = held[from]?.key
      return key === undefined ? [] : [[to, key] as const]
    }),
  )
}

export const carryKeys: KeyMachine = (input, previous) => {
  if (previous !== null && previous.hash === input.hash) return previous
  const carried = carriedKeys(input.before, input.after)
  const taken = new Set<string>()
  const reminted: Reminted[] = []
  const keys: Record<number, string> = {}
  input.after.forEach((opening, index) => {
    const minted = mintKey({file: input.file, index, text: opening.text})
    const found = opening.declared ?? carried[index] ?? null
    if (found === null || taken.has(found)) {
      if (found !== null) reminted.push({opening: index, copied: found, minted})
      keys[index] = minted
      taken.add(minted)
      return
    }
    keys[index] = found
    taken.add(found)
  })
  return {hash: input.hash, keys, reminted}
}
