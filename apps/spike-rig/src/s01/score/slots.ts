import type {TurnRecord} from '../turn-log.js'
import {attemptsFor, type LedgerLine} from './ledger.js'
import {TURNS_PER_VARIANT} from './limits.js'
import type {PinLog} from './log.js'
import {slotId, type Variant} from './variants.js'

export type SlotState = 'recorded' | 'infra' | 'missing'

export type Slot = {
  variantId: string
  turnIndex: number
  slotId: string
  state: SlotState
  turn: TurnRecord | undefined
}

export type PinSlots = {pin: string; slots: Slot[]; held: string[]; rerunTurns: number}

function slotFor(pin: PinLog, ledger: readonly LedgerLine[], variantId: string, turnIndex: number): Slot {
  const attempts = attemptsFor(ledger, pin.pin, variantId, turnIndex)
  const turn = pin.turns.find((entry) => entry.variantId === variantId && entry.turnIndex === turnIndex)
  const id = slotId(variantId, turnIndex)
  if (attempts >= 2) return {variantId, turnIndex, slotId: id, state: 'infra', turn: undefined}
  if (turn === undefined) return {variantId, turnIndex, slotId: id, state: 'missing', turn: undefined}
  return {variantId, turnIndex, slotId: id, state: 'recorded', turn}
}

export function buildPinSlots(
  pin: PinLog,
  ledger: readonly LedgerLine[],
  variants: readonly Variant[],
  voided: ReadonlySet<string>,
): PinSlots {
  const turnIndexes = Array.from({length: TURNS_PER_VARIANT}, (_, index) => index + 1)
  const all = variants.flatMap((variant) =>
    turnIndexes.map((turnIndex) => slotFor(pin, ledger, variant.variantId, turnIndex)),
  )
  const slots = all.filter((slot) => !voided.has(slot.slotId))
  const held = variants
    .filter((variant) => {
      const mine = slots.filter((slot) => slot.variantId === variant.variantId)
      return mine.length > 0 && mine.every((slot) => slot.state === 'missing')
    })
    .map((variant) => variant.variantId)
  const rerunTurns = slots.filter((slot) => attemptsFor(ledger, pin.pin, slot.variantId, slot.turnIndex) >= 1).length
  return {pin: pin.pin, slots, held, rerunTurns}
}
