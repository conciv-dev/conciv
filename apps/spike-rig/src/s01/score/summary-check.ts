import {z} from 'zod'
import {FIRST_CHECKED_AT_MAX} from './limits.js'
import type {TurnRecord} from '../turn-log.js'

const OutcomeSchema = z.looseObject({outcome: z.string()})
const AttributionSchema = z.looseObject({attribution: z.array(z.unknown())})

type SpecSummary = TurnRecord['specRecord']

function deriveSpecSummary(turn: TurnRecord): SpecSummary {
  const calls = turn.toolCalls.filter((call) => call.name === 'spec_record')
  const checked = calls.findIndex((call) => OutcomeSchema.safeParse(call.output).data?.outcome === 'checked')
  return {
    calls: calls.length,
    firstCheckedAt: checked === -1 ? null : checked + 1,
    attributionNonEmpty: calls.some(
      (call) => (AttributionSchema.safeParse(call.input).data?.attribution.length ?? 0) >= 1,
    ),
  }
}

export function summaryProblems(turn: TurnRecord): string[] {
  const derived = deriveSpecSummary(turn)
  const recorded = turn.specRecord
  return [
    ...(derived.calls === recorded.calls
      ? []
      : [`specRecord.calls is ${recorded.calls}, the tool calls hold ${derived.calls}`]),
    ...(derived.firstCheckedAt === recorded.firstCheckedAt
      ? []
      : [`specRecord.firstCheckedAt is ${recorded.firstCheckedAt}, the tool calls give ${derived.firstCheckedAt}`]),
    ...(derived.attributionNonEmpty === recorded.attributionNonEmpty
      ? []
      : [
          `specRecord.attributionNonEmpty is ${recorded.attributionNonEmpty}, the tool calls give ${derived.attributionNonEmpty}`,
        ]),
  ]
}

export function passesChecked(turn: TurnRecord): boolean {
  const first = turn.specRecord.firstCheckedAt
  return first !== null && first <= FIRST_CHECKED_AT_MAX
}

export function passesAttribution(turn: TurnRecord): boolean {
  return turn.specRecord.attributionNonEmpty
}
