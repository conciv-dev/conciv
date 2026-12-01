import {createHash} from 'node:crypto'
import {z} from 'zod'
import {foldAmendments} from './replay.js'
import {renderEdits, type LiveSentence, type RecordedAmendment} from './reconcile.js'

const RATERS = ['A', 'B'] as const

const RUBRIC = [
  'Score each proposed amendment from 1 to 5 on three questions together.',
  'Correct: does the sentence say what the user asked for and the code did?',
  'Minimal: does it add only that, with nothing extra and nothing already in the spec?',
  'Attributable: do the named file and lines carry exactly that sentence?',
  '5: all three are clearly met. 4: met, with one small flaw. 3: two are met or one is clearly missed.',
  '2: mostly wrong, or mostly noise. 1: wrong, unrelated or unusable.',
  'Do not discuss scores with the other rater. Write one whole number per item in the score field.',
].join('\n')

const RaterSchema = z.enum(RATERS)

export const RatingsSchema = z.strictObject({
  v: z.literal(1),
  rater: RaterSchema,
  ratings: z.array(z.strictObject({item: z.string().min(1), score: z.number().int().min(1).max(5)})),
})

export type Ratings = z.infer<typeof RatingsSchema>

export const PacketKeySchema = z.strictObject({
  v: z.literal(1),
  raters: z.strictObject({A: z.record(z.string(), z.string()), B: z.record(z.string(), z.string())}),
})

export type PacketKey = z.infer<typeof PacketKeySchema>

export type PacketItem = {
  item: string
  prompt: string
  diff: string
  specBefore: string[]
  decision: 'keep' | 'supersede'
  superseded: string[]
  sentence: string
  attribution: {file: string; lines: [number, number]}[]
  score: number | null
}

export type RaterPacket = {v: 1; rater: 'A' | 'B'; rubric: string; items: PacketItem[]}

function sortKey(seed: string, rater: string, eventId: string): string {
  return createHash('sha256').update(`${seed}:${rater}:${eventId}`).digest('hex')
}

function specBefore(amendments: readonly RecordedAmendment[], upTo: RecordedAmendment): LiveSentence[] {
  const earlier = amendments.filter(
    (entry) => entry.sessionId === upTo.sessionId && entry.run === upTo.run && entry.order < upTo.order,
  )
  return foldAmendments(earlier)
}

function toPacketItem(
  item: string,
  amendment: RecordedAmendment,
  amendments: readonly RecordedAmendment[],
): PacketItem | null {
  const proposal = amendment.proposal
  if (proposal === null) return null
  const before = specBefore(amendments, amendment)
  return {
    item,
    prompt: amendment.promptText,
    diff: renderEdits(amendment.edits),
    specBefore: before.map((entry) => entry.sentence),
    decision: proposal.decision,
    superseded: before.filter((entry) => proposal.supersedes.includes(entry.id)).map((entry) => entry.sentence),
    sentence: proposal.sentence,
    attribution: proposal.attribution.map((claim) => ({file: claim.file, lines: claim.lines})),
    score: null,
  }
}

export function buildPackets(
  amendments: readonly RecordedAmendment[],
  seed: string,
): {packets: Record<'A' | 'B', RaterPacket>; key: PacketKey} {
  const rated = amendments.filter((entry) => entry.run === 1 && entry.proposal !== null)
  const build = (rater: 'A' | 'B') => {
    const ordered = rated.toSorted((left, right) =>
      sortKey(seed, rater, left.eventId).localeCompare(sortKey(seed, rater, right.eventId)),
    )
    const names = ordered.map((_, index) => `item-${String(index + 1).padStart(3, '0')}`)
    const items = ordered.flatMap((amendment, index) => {
      const item = toPacketItem(names[index] ?? '', amendment, amendments)
      return item === null ? [] : [item]
    })
    const key = Object.fromEntries(ordered.map((amendment, index) => [names[index] ?? '', amendment.eventId]))
    return {packet: {v: 1 as const, rater, rubric: RUBRIC, items}, key}
  }
  const first = build('A')
  const second = build('B')
  return {packets: {A: first.packet, B: second.packet}, key: {v: 1, raters: {A: first.key, B: second.key}}}
}

export type JoinedRating = {eventId: string; first: number; second: number}

export function joinRatings(key: PacketKey, first: Ratings, second: Ratings): JoinedRating[] {
  const scoreMap = (ratings: Ratings, names: Record<string, string>) => {
    const byEvent = new Map<string, number>()
    for (const entry of ratings.ratings) {
      const eventId = names[entry.item]
      if (eventId === undefined) throw new Error(`rater ${ratings.rater} scored unknown item ${entry.item}`)
      if (byEvent.has(eventId)) throw new Error(`rater ${ratings.rater} scored ${entry.item} twice`)
      byEvent.set(eventId, entry.score)
    }
    return byEvent
  }
  const left = scoreMap(first, key.raters[first.rater])
  const right = scoreMap(second, key.raters[second.rater])
  const events = Object.values(key.raters.A)
  const missing = events.filter((eventId) => !left.has(eventId) || !right.has(eventId))
  if (missing.length > 0) throw new Error(`${missing.length} amendments are not scored by both raters`)
  return events.map((eventId) => ({eventId, first: left.get(eventId) ?? 0, second: right.get(eventId) ?? 0}))
}
