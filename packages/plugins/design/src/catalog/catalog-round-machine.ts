export * as CatalogRoundMachine from './catalog-round-machine.js'
import {groupBy, keyBy} from 'es-toolkit'
import type {Design} from '../model/design.js'
import type {Row} from '../model/check.js'
import type {Ranked, Scheme, Token} from '../model/catalog.js'
import type {IdReads} from '../check/id-tree-machine.js'
import type {LogMachine} from '../store/log-machine.js'
import type {Tolerances} from '../tolerances.js'
import {CatalogMachine} from './catalog-machine.js'
import {ComponentRowsMachine} from './component-rows-machine.js'
import {HintMachine} from './hint-machine.js'
import {TokenMachine} from './token-machine.js'

export type StoredRelation = {
  readonly frames: string
  readonly round: number
  readonly fields: Readonly<Record<string, unknown>>
}

export type CatalogData = {
  readonly ranked: readonly Ranked[]
  readonly walked: readonly Ranked[]
  readonly tokens: readonly Token[]
  readonly stored: readonly StoredRelation[]
}

export type CatalogSettings = {readonly cwd: string; readonly hint: boolean; readonly hintConfidence: number}

export type CatalogRound = {
  readonly relation: ComponentRowsMachine.Relation
  readonly records: readonly LogMachine.LogRecord[]
  readonly claims: readonly ComponentRowsMachine.Claim[]
  readonly lookups: readonly ComponentRowsMachine.Lookup[]
}

export const NO_CATALOG: CatalogData = {ranked: [], walked: [], tokens: [], stored: []}

export function roundCatalogKey(data: CatalogData): string {
  return data.walked.length === 0 ? '' : CatalogMachine.catalogKey(data.walked)
}

function earlierRelations(data: CatalogData, setKey: string, frame: string): ComponentRowsMachine.Relation[] {
  const byId = keyBy(data.walked, (component) => component.id)
  const kept = data.stored.filter((record) => record.frames === setKey && record.fields.frame === frame)
  return Object.values(groupBy(kept, (record) => String(record.round))).map((records) =>
    Object.fromEntries(
      records.flatMap((record) => {
        const {node, component_id: id} = record.fields
        const component = typeof id === 'string' ? byId[id] : undefined
        return typeof node === 'string' && component !== undefined ? [[node, component] as const] : []
      }),
    ),
  )
}

export function startCatalogRound(input: {
  readonly data: CatalogData
  readonly settings: CatalogSettings
  readonly design: Design
  readonly reads: IdReads
  readonly setKey: string
  readonly frame: string
  readonly round: number
  readonly settled: boolean
  readonly rules: Tolerances
}): CatalogRound {
  const {data, settings, design, reads} = input
  const related = ComponentRowsMachine.relationRecords({
    sites: ComponentRowsMachine.roundSites(design, reads),
    found: data.walked,
    cwd: settings.cwd,
    round: input.round,
    frame: input.frame,
  })
  if (!input.settled || data.ranked.length === 0) return {...related, claims: [], lookups: []}
  const hints = settings.hint
    ? HintMachine.frameworkHints({
        design,
        ranked: data.ranked,
        hintConfidence: settings.hintConfidence,
        rules: input.rules,
      })
    : {}
  const claims = ComponentRowsMachine.componentClaims({
    design,
    reads,
    relation: related.relation,
    earlier: earlierRelations(data, input.setKey, input.frame),
    ranked: data.ranked,
    walked: data.walked,
    hints,
    cwd: settings.cwd,
  })
  return {...related, claims, lookups: ComponentRowsMachine.lookups(claims)}
}

export function finishCatalogRound(input: {
  readonly catalog: CatalogRound
  readonly resolved: Readonly<Record<string, boolean>>
  readonly data: CatalogData
  readonly settings: CatalogSettings
  readonly design: Design
  readonly reads: IdReads
  readonly gateRows: readonly Row[]
  readonly scheme: Scheme
}): {
  readonly gateRows: readonly Row[]
  readonly componentRows: readonly Row[]
  readonly drift: number
  readonly replaced: number
} {
  const {catalog, data} = input
  const relationEmpty = Object.keys(catalog.relation).length === 0
  const gateRows = relationEmpty
    ? input.gateRows
    : TokenMachine.classifyDrift({
        rows: input.gateRows,
        relation: catalog.relation,
        table: TokenMachine.tokenTable(data.tokens),
        scheme: input.scheme,
      })
  const drift = gateRows.filter((row) => row.magnitude === 'token-drift').length
  return {
    gateRows,
    componentRows: ComponentRowsMachine.componentRows({
      design: input.design,
      reads: input.reads,
      claims: catalog.claims,
      resolved: input.resolved,
      cwd: input.settings.cwd,
    }),
    drift,
    replaced: input.gateRows.length - gateRows.length + drift,
  }
}
