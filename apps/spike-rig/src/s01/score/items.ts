import {sha256, type Corpus, type Prompt} from './corpus.js'
import {changedLines, followSpecs, type ChangedLines, type SpecTurn} from './spec.js'
import type {PinSlots, Slot} from './slots.js'

export type UnknownReason = 'infra' | 'incomplete' | 'snapshot'

export type CPlan =
  | {kind: 'rated'; slot: Slot; itemId: string; amendment: ChangedLines}
  | {kind: 'empty'; slot: Slot}
  | {kind: 'unknown'; slot: Slot; reason: UnknownReason}

export type EPlan =
  | {kind: 'rated'; variantId: string; itemId: string; spec: string}
  | {kind: 'none'; variantId: string}
  | {kind: 'unknown'; variantId: string; reason: UnknownReason}

export type PinPlan = {pin: string; c: CPlan[]; e: EPlan[]}

export type PacketItem =
  | {
      kind: 'c'
      itemId: string
      pin: string
      variantId: string
      turnIndex: number
      siteKey: string
      prompt: string
      pick: {text?: string; role?: string} | undefined
      context: string | undefined
      amendment: ChangedLines
    }
  | {kind: 'e'; itemId: string; pin: string; variantId: string; spec: string}

export function makeItemId(kind: 'c' | 'e', runId: string, pin: string, variantId: string, turnIndex: number): string {
  return `${kind}-${sha256(`${runId}|${kind}|${pin}|${variantId}|${turnIndex}`).slice(0, 12)}`
}

function planTurn(runId: string, pin: string, entry: SpecTurn): CPlan {
  const slot = entry.slot
  if (slot.state === 'infra') return {kind: 'unknown', slot, reason: 'infra'}
  if (slot.state === 'missing') return {kind: 'unknown', slot, reason: 'incomplete'}
  if (entry.before === undefined || entry.after === undefined) return {kind: 'unknown', slot, reason: 'snapshot'}
  if (entry.before === entry.after) return {kind: 'empty', slot}
  const itemId = makeItemId('c', runId, pin, slot.variantId, slot.turnIndex)
  return {kind: 'rated', slot, itemId, amendment: changedLines(entry.before, entry.after)}
}

function planVariant(
  runId: string,
  pin: string,
  variantId: string,
  final: string | undefined,
  anyKept: boolean,
): EPlan {
  if (!anyKept) return {kind: 'none', variantId}
  if (final === undefined) return {kind: 'unknown', variantId, reason: 'snapshot'}
  return {kind: 'rated', variantId, itemId: makeItemId('e', runId, pin, variantId, 0), spec: final}
}

export function planPin(runDir: string, runId: string, pinSlots: PinSlots): PinPlan {
  const variantIds = [...new Set(pinSlots.slots.map((slot) => slot.variantId))]
  const perVariant = variantIds
    .filter((variantId) => !pinSlots.held.includes(variantId))
    .map((variantId) => {
      const specs = followSpecs(
        runDir,
        pinSlots.pin,
        pinSlots.slots.filter((slot) => slot.variantId === variantId),
      )
      return {variantId, specs}
    })
  return {
    pin: pinSlots.pin,
    c: perVariant.flatMap(({specs}) => specs.turns.map((entry) => planTurn(runId, pinSlots.pin, entry))),
    e: perVariant.map(({variantId, specs}) => planVariant(runId, pinSlots.pin, variantId, specs.final, specs.anyKept)),
  }
}

function describePick(prompt: Prompt): {text?: string; role?: string} | undefined {
  const pick = prompt.pick
  if (pick === undefined || (pick.text === undefined && pick.role === undefined)) return undefined
  return {...(pick.text === undefined ? {} : {text: pick.text}), ...(pick.role === undefined ? {} : {role: pick.role})}
}

function contextFor(corpus: Corpus, prompt: Prompt): string | undefined {
  const link = prompt.revises ?? prompt.extends
  return link === undefined ? undefined : corpus.prompts.find((entry) => entry.promptId === link)?.text
}

export function packetItems(corpus: Corpus, plans: readonly PinPlan[]): PacketItem[] {
  return plans.flatMap((plan) => [
    ...plan.c.flatMap((entry): PacketItem[] => {
      if (entry.kind !== 'rated') return []
      const promptId = entry.slot.turn?.promptId
      const prompt = corpus.prompts.find((candidate) => candidate.promptId === promptId)
      if (prompt === undefined) return []
      return [
        {
          kind: 'c',
          itemId: entry.itemId,
          pin: plan.pin,
          variantId: entry.slot.variantId,
          turnIndex: entry.slot.turnIndex,
          siteKey: prompt.siteKey,
          prompt: prompt.text,
          pick: describePick(prompt),
          context: contextFor(corpus, prompt),
          amendment: entry.amendment,
        },
      ]
    }),
    ...plan.e.flatMap((entry): PacketItem[] =>
      entry.kind === 'rated'
        ? [{kind: 'e', itemId: entry.itemId, pin: plan.pin, variantId: entry.variantId, spec: entry.spec}]
        : [],
    ),
  ])
}
