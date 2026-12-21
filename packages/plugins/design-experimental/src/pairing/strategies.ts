import type {Matcher} from '../services/pair.js'
import type {Solver} from '../services/solver.js'
import type {Nearness} from './geometry.js'
import type {TextStrategy} from './text.js'

const SLOTS = ['nearness', 'assignment', 'text', 'structure'] as const

export type Slot = (typeof SLOTS)[number]

export type SlotUse = {
  readonly nearness: Nearness
  readonly assignment: Solver
  readonly text: TextStrategy
  readonly structure: Matcher
}

export type Strategy<S extends Slot> = {
  readonly slot: S
  readonly name: string
  readonly does: string
  readonly cites: string | null
  readonly use: SlotUse[S]
}

export type Registered = {readonly [S in Slot]: readonly [Strategy<S>, ...(readonly Strategy<S>[])]}

export type Listed = {
  readonly slot: Slot
  readonly name: string
  readonly does: string
  readonly cites: string | null
  readonly byDefault: boolean
}

export type Strategies = {
  readonly of: <S extends Slot>(slot: S) => readonly Strategy<S>[]
  readonly byDefault: <S extends Slot>(slot: S) => Strategy<S>
  readonly named: <S extends Slot>(slot: S, name: string) => Strategy<S> | null
  readonly listed: readonly Listed[]
}

const FIRST = 0

const list = (slot: Slot, registered: readonly Strategy<Slot>[]): readonly Listed[] =>
  registered.map((one) => ({
    slot,
    name: one.name,
    does: one.does,
    cites: one.cites,
    byDefault: one.name === registered[FIRST]?.name,
  }))

export const makeStrategies = (registered: Registered): Strategies => ({
  of: (slot) => registered[slot],
  byDefault: (slot) => registered[slot][FIRST],
  named: (slot, name) => registered[slot].find((one) => one.name === name) ?? null,
  listed: [
    ...list('nearness', registered.nearness),
    ...list('assignment', registered.assignment),
    ...list('text', registered.text),
    ...list('structure', registered.structure),
  ],
})

export const readChosen = (strategies: Strategies): Readonly<Record<Slot, string>> => ({
  nearness: strategies.byDefault('nearness').name,
  assignment: strategies.byDefault('assignment').name,
  text: strategies.byDefault('text').name,
  structure: strategies.byDefault('structure').name,
})
