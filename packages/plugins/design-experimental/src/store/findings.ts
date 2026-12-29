import {carriedForward, type Hint} from '../hints/hint.js'
import {mintFingerprint} from '../model/fingerprint.js'
import type {Revision} from '../model/mapping.js'
import type {FindingFacts, UnexplainedFacts} from '../model/row.js'
import {statedBy, statedByTheDesign} from '../tools/departures.js'
import type {Cause, PlacedAt, Pictured, ReadingAt, ReadingGroup, Unexplained} from '../tools/schemas.js'
import type {findings, unexplained} from './store-schema.js'

type FindingWrite = typeof findings.$inferInsert

type UnexplainedWrite = typeof unexplained.$inferInsert

type Filed = {
  readonly target: number
  readonly revision: number
  readonly region: string
  readonly at: number
}

type Written<Row> = {
  readonly rows: readonly Row[]
  readonly repeated: number
  readonly examples: readonly string[]
}

const EXAMPLES = 3

const NOTHING = 0

const SOURCE_PLACE = {sourceFile: null, sourceLine: null, sourceColumn: null} as const

const placedBy = (place: PlacedAt) => {
  if (place.placed === 'untargeted' || place.placed === 'unsought')
    return {placed: place.placed, ...SOURCE_PLACE, component: null}
  if (place.placed !== 'source') return {placed: place.placed, ...SOURCE_PLACE, component: place.component}
  return {
    placed: place.placed,
    sourceFile: place.source.file,
    sourceLine: place.source.line,
    sourceColumn: place.source.column,
    component: place.component,
  }
}

const picturedBy = (pictures: Pictured) => {
  if (pictures.pictured === 'unread')
    return {pictured: pictures.pictured, pageDigest: null, designDigest: null, differenceDigest: null}
  return {
    pictured: pictures.pictured,
    pageDigest: pictures.page,
    designDigest: pictures.design,
    differenceDigest: pictures.pictured === 'crops' ? pictures.difference : null,
  }
}

const readStatement = (input: {
  readonly stated: string
  readonly kind: Cause['kind']
  readonly hint: ReadingAt['hint']
}): string => mintFingerprint({node: input.stated, kind: input.kind, states: statedByTheDesign(input.hint)})

const answeredBy = (says: ReadingAt['says']) =>
  says.answered === 'absent'
    ? {answered: says.answered, verdict: null, because: says.because, stands: null, observed: null, pageKey: null}
    : {
        answered: says.answered,
        verdict: says.verdict,
        because: null,
        stands: says.stands,
        observed: says.observed,
        pageKey: says.page.key,
      }

const findingWrite = (input: {
  readonly filed: Filed
  readonly cause: Cause
  readonly causeKey: string
  readonly seen: ReadingAt
}): FindingWrite => {
  const {cause, causeKey, filed, seen} = input
  const answer = answeredBy(seen.says)
  return {
    target: filed.target,
    revision: filed.revision,
    at: filed.at,
    region: filed.region,
    statement: readStatement({stated: seen.stated.key, kind: cause.kind, hint: seen.hint}),
    cause: causeKey,
    kind: cause.kind,
    states: cause.states,
    hint: seen.hint,
    statedKey: seen.stated.key,
    designKey: seen.design.key,
    widthFrom: seen.interval.from,
    widthTo: seen.interval.to,
    widthFromEdge: seen.interval.fromEdge,
    widthToEdge: seen.interval.toEdge,
    widths: seen.widths,
    displaced: seen.displaced,
    pairing: seen.pairing,
    pageConfidence: seen.pairing.page?.confidence ?? null,
    pageMargin: seen.pairing.page?.margin ?? null,
    saw: seen.pixels.saw,
    ...answer,
    ...placedBy(seen.place),
    ...picturedBy(seen.pixels.pictures),
  }
}

const readingKey = (row: FindingWrite): string =>
  [row.region, row.statement, row.widthFrom, row.cause, row.pageKey ?? ''].join('|')

const regionKey = (row: UnexplainedWrite): string =>
  [row.region, row.designKey ?? '', row.pageKey ?? '', row.boxX, row.boxY, row.boxW, row.boxH].join('|')

const overOneRun = (held: FindingWrite, row: FindingWrite): boolean =>
  held.widthTo === row.widthTo && held.widthFromEdge === row.widthFromEdge && held.widthToEdge === row.widthToEdge

const everyWidthRead = (held: FindingWrite, row: FindingWrite): FindingWrite | null =>
  overOneRun(held, row)
    ? {...held, widths: [...new Set([...held.widths, ...row.widths])].toSorted((left, right) => left - right)}
    : null

const deduped = <Row>(input: {
  readonly rows: readonly Row[]
  readonly named: (row: Row) => string
  readonly joined?: (held: Row, row: Row) => Row | null
}): Written<Row> => {
  const held = new Map<string, Row>()
  const dropped: string[] = []
  for (const row of input.rows) {
    const named = input.named(row)
    const standing = held.get(named)
    if (standing === undefined) {
      held.set(named, row)
      continue
    }
    const joined = input.joined?.(standing, row) ?? null
    if (joined === null) dropped.push(named)
    else held.set(named, joined)
  }
  return {rows: [...held.values()], repeated: dropped.length, examples: dropped.slice(NOTHING, EXAMPLES)}
}

export const findingWrites = (input: {
  readonly filed: Filed
  readonly readings: readonly ReadingGroup[]
}): Written<FindingWrite> =>
  deduped({
    rows: input.readings.flatMap((group) => {
      const causeKey = mintFingerprint(group.cause)
      return group.seen.map((seen) => findingWrite({filed: input.filed, cause: group.cause, causeKey, seen}))
    }),
    named: readingKey,
    joined: everyWidthRead,
  })

export const unexplainedWrites = (input: {
  readonly filed: Filed
  readonly regions: readonly Unexplained[]
}): Written<UnexplainedWrite> =>
  deduped({
    rows: input.regions.map((region): UnexplainedWrite => ({
      target: input.filed.target,
      revision: input.filed.revision,
      at: input.filed.at,
      region: input.filed.region,
      says: region.says,
      why: region.why,
      designKey: region.design?.key ?? null,
      pageKey: region.target?.key ?? null,
      boxX: region.box.x,
      boxY: region.box.y,
      boxW: region.box.w,
      boxH: region.box.h,
      pixels: region.pixels,
      differing: region.differing,
      registered: region.registered,
      expectedByChance: region.expectedByChance,
      ...placedBy(region.place),
      ...picturedBy(region.pictures),
    })),
    named: regionKey,
  })

type StoredFinding = typeof findings.$inferSelect

type StoredUnexplained = typeof unexplained.$inferSelect

export const findingFacts = (row: StoredFinding, revision: Revision): FindingFacts => ({
  seq: row.seq,
  revision,
  at: row.at,
  region: row.region,
  statement: row.statement,
  cause: row.cause,
  kind: row.kind,
  states: row.states,
  hint: row.hint,
  statedKey: row.statedKey,
  designKey: row.designKey,
  pageKey: row.pageKey,
  widthFrom: row.widthFrom,
  widthTo: row.widthTo,
  widthFromEdge: row.widthFromEdge,
  widthToEdge: row.widthToEdge,
  widths: row.widths,
  answered: row.answered,
  verdict: row.verdict,
  because: row.because,
  stands: row.stands,
  observed: row.observed,
  displaced: row.displaced,
  pairing: row.pairing,
  pageConfidence: row.pageConfidence,
  pageMargin: row.pageMargin,
  saw: row.saw,
  placed: row.placed,
  sourceFile: row.sourceFile,
  sourceLine: row.sourceLine,
  sourceColumn: row.sourceColumn,
  component: row.component,
  pictured: row.pictured,
  pageDigest: row.pageDigest,
  designDigest: row.designDigest,
  differenceDigest: row.differenceDigest,
})

export type Refiled = {
  readonly hint: Hint
  readonly states: Record<string, unknown>
  readonly statement: string
  readonly cause: string
}

const answerOfRow = (row: StoredFinding) =>
  row.answered === 'absent'
    ? {answered: row.answered, because: row.because}
    : {answered: row.answered, verdict: row.verdict, observed: row.observed}

export const refiledFinding = (row: StoredFinding): Refiled | null => {
  const hint = carriedForward(row.hint)
  if (hint === null) return null
  const states = statedBy(hint)
  return {
    hint,
    states,
    statement: readStatement({stated: row.statedKey, kind: row.kind, hint}),
    cause: mintFingerprint({kind: row.kind, states, answer: answerOfRow(row)}),
  }
}

export const unexplainedFacts = (row: StoredUnexplained, revision: Revision): UnexplainedFacts => ({
  seq: row.seq,
  revision,
  at: row.at,
  region: row.region,
  says: row.says,
  why: row.why,
  designKey: row.designKey,
  pageKey: row.pageKey,
  boxX: row.boxX,
  boxY: row.boxY,
  boxW: row.boxW,
  boxH: row.boxH,
  pixels: row.pixels,
  differing: row.differing,
  registered: row.registered,
  expectedByChance: row.expectedByChance,
  placed: row.placed,
  sourceFile: row.sourceFile,
  sourceLine: row.sourceLine,
  sourceColumn: row.sourceColumn,
  component: row.component,
  pictured: row.pictured,
  pageDigest: row.pageDigest,
  designDigest: row.designDigest,
  differenceDigest: row.differenceDigest,
})
