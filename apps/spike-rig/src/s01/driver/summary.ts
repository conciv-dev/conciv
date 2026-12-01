import {z} from 'zod'
import {AttributionClaimSchema, type AttributionClaim} from '@internal/plugin-napl/contracts/tools'
import type {TurnRecord} from '../turn-log.js'
import type {ObservedToolCall} from './session.js'
import {canonicalToolName} from './records.js'

const OutcomeSchema = z.looseObject({outcome: z.string()})
const PreviewSchema = z.looseObject({ok: z.boolean(), overlayHash: z.string().optional()})
const RecordInputSchema = z.looseObject({attribution: z.array(z.unknown())})
const ClaimsSchema = z.looseObject({attribution: z.array(AttributionClaimSchema)})

export type TurnSummary = {
  toolCalls: TurnRecord['toolCalls']
  specRecord: TurnRecord['specRecord']
  overlayPreview: TurnRecord['overlayPreview']
  keptClaims: AttributionClaim[] | undefined
}

function isChecked(call: TurnRecord['toolCalls'][number]): boolean {
  return OutcomeSchema.safeParse(call.output).data?.outcome === 'checked'
}

function summariseSpecRecord(calls: TurnRecord['toolCalls']): TurnRecord['specRecord'] {
  const records = calls.filter((call) => call.name === 'spec_record')
  const checked = records.findIndex(isChecked)
  return {
    calls: records.length,
    firstCheckedAt: checked === -1 ? null : checked + 1,
    attributionNonEmpty: records.some(
      (call) => (RecordInputSchema.safeParse(call.input).data?.attribution.length ?? 0) >= 1,
    ),
  }
}

function summariseOverlayPreview(calls: TurnRecord['toolCalls']): TurnRecord['overlayPreview'] {
  const previews = calls.filter((call) => call.name === 'overlay_preview')
  const last = previews.at(-1)
  const parsed = last === undefined ? undefined : PreviewSchema.safeParse(last.output).data
  const lastOk = last?.ok === true && parsed?.ok === true
  return {
    calls: previews.length,
    lastOk,
    ...(lastOk && parsed?.overlayHash !== undefined ? {overlayHash: parsed.overlayHash} : {}),
  }
}

function readKeptClaims(calls: TurnRecord['toolCalls']): AttributionClaim[] | undefined {
  const checked = calls.filter((call) => call.name === 'spec_record' && isChecked(call)).at(-1)
  return checked === undefined ? undefined : ClaimsSchema.safeParse(checked.input).data?.attribution
}

export function summariseTurn(observed: readonly ObservedToolCall[]): TurnSummary {
  const toolCalls = observed.map((call, seq) => ({
    seq,
    name: canonicalToolName(call.rawName),
    rawName: call.rawName,
    input: call.input,
    output: call.output,
    ok: call.ok,
  }))
  return {
    toolCalls,
    specRecord: summariseSpecRecord(toolCalls),
    overlayPreview: summariseOverlayPreview(toolCalls),
    keptClaims: readKeptClaims(toolCalls),
  }
}

function passesKeepPolicy(summary: TurnSummary): boolean {
  return summary.overlayPreview.lastOk && summary.specRecord.firstCheckedAt !== null
}

export function claimsToKeep(summary: TurnSummary): AttributionClaim[] | undefined {
  return passesKeepPolicy(summary) ? summary.keptClaims : undefined
}
