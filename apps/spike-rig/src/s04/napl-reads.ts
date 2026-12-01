import {z} from 'zod'
import type {NaplDriver, NaplResult} from '@internal/plugin-napl/driver'
import {parseStoredAttribution, type StoredEntry} from './stored-attribution.js'

const SnapshotSchema = z.looseObject({body: z.looseObject({states: z.array(z.looseObject({state: z.string()}))})})
const StateSchema = z.looseObject({
  body: z.looseObject({
    prompt: z.string(),
    attribution: z.looseObject({record: z.string()}).optional(),
  }),
})
const BlameSchema = z.looseObject({
  lines: z.array(z.looseObject({line: z.number().int(), text: z.string(), transition: z.string()})),
})
const ListedSchema = z.looseObject({
  listedClaims: z.array(z.looseObject({index: z.number().int()})),
})
const CommitSchema = z.looseObject({
  outcomes: z.array(z.looseObject({report: z.looseObject({transition: z.string()}).optional()})),
})
const StatusSchema = z.looseObject({
  head: z.string().nullable(),
  pending: z.array(z.string()),
  modules: z.array(z.looseObject({drift: z.boolean(), pending: z.boolean()})),
})

export const OVERLAY_FILE = 'src/overlay.ts'
export const PROMPT_FILE = 'variant.napl'
export const MODULE = 'variant'

export type HeadState = {promptBlob: string; attribution: StoredEntry[]}

export async function readHeadState(napl: NaplDriver): Promise<HeadState> {
  const snapshot = SnapshotSchema.parse((await napl.show()).json)
  const stateHash = snapshot.body.states[0]?.state
  if (stateHash === undefined) throw new Error('head snapshot holds no module state')
  const state = StateSchema.parse((await napl.show(stateHash)).json)
  const record = state.body.attribution?.record
  const attribution = record === undefined ? [] : parseStoredAttribution((await napl.catFile(record)).stdout)
  return {promptBlob: state.body.prompt, attribution}
}

export async function readBlame(napl: NaplDriver): Promise<Map<string, string>> {
  const blame = BlameSchema.parse((await napl.blame(OVERLAY_FILE)).json)
  return new Map(blame.lines.map((line) => [line.text, line.transition]))
}

export function listedIndexes(result: NaplResult): number[] {
  const parsed = ListedSchema.safeParse(result.json)
  return parsed.success ? parsed.data.listedClaims.map((claim) => claim.index).toSorted((a, b) => a - b) : []
}

export function commitTransition(result: NaplResult): string | null {
  const parsed = CommitSchema.safeParse(result.json)
  return parsed.success ? (parsed.data.outcomes[0]?.report?.transition ?? null) : null
}

export type StatusView = {head: string | null; pending: number; drift: boolean}

export async function readStatus(napl: NaplDriver): Promise<StatusView> {
  const status = StatusSchema.parse((await napl.status()).json)
  return {head: status.head, pending: status.pending.length, drift: status.modules.some((entry) => entry.drift)}
}
