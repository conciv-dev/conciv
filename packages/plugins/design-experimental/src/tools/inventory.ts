import {Effect} from 'effect'
import type {Model} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {SOLVED_KIND} from '../model/edge.js'
import type {FindingFacts} from '../model/row.js'
import {PAIRED, readUnpaired} from './standings.js'
import type {DesignError} from '../errors/errors.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {MappingStore} from '../services/mapping-store.js'
import {type Mapping, mappingOfKind} from '../model/mapping.js'
import {type AccountedNode, accountedNodes} from '../model/inventory.js'
import type {Accounted, AccountedIdentity, AccountedRole, AccountedState, Covers, DesignRef, Region} from './schemas.js'

const CROPS_READ = 20_000

const PICTURED_CROPS = 'crops'

const THE_READING_THE_CROPS_WERE_CUT_AT = 0

const DESIGN_MODEL: Model = 'fom'

const GROUP: AccountedRole = 'group'

const UNCHECKED: AccountedState = 'unchecked'

const ON_PAGE: AccountedState = 'on-page'

const NONE = 0

const ONE_UNIT = 1

type Discharge = {readonly interval: Covers['interval']; readonly width: number}

const dischargedAt = (rows: readonly FindingFacts[]): ReadonlyMap<string, Discharge> => {
  const held = new Map<string, Discharge>()
  const unlike = new Set<string>()
  for (const row of rows) {
    if (row.pictured !== PICTURED_CROPS) continue
    if (row.pageDigest === null || row.pageDigest !== row.designDigest) {
      unlike.add(row.designKey)
      continue
    }
    held.set(row.designKey, {
      interval: {from: row.widthFrom, to: row.widthTo, fromEdge: row.widthFromEdge, toEdge: row.widthToEdge},
      width: row.widths[THE_READING_THE_CROPS_WERE_CUT_AT] ?? row.widthFrom,
    })
  }
  for (const key of unlike) held.delete(key)
  return held
}

type Matched = {readonly paired: ReadonlySet<string>; readonly unmatched: ReadonlySet<string>}

const nothingMatched = (): Matched => ({paired: new Set(), unmatched: new Set()})

const matchedBy = (mapping: Mapping): Matched => {
  const solved = mappingOfKind(mapping, SOLVED_KIND)
  if (solved === null) return nothingMatched()
  return {
    paired: new Set(
      solved.standings.flatMap((entry) =>
        PAIRED.includes(entry.standing.state) && entry.at.left.model === DESIGN_MODEL ? [entry.at.left.key] : [],
      ),
    ),
    unmatched: new Set(readUnpaired(solved).flatMap((ref) => (ref.model === DESIGN_MODEL ? [ref.key] : []))),
  }
}

const byParent = (rows: readonly AccountedNode[]): ReadonlyMap<string | null, readonly AccountedNode[]> => {
  const held = new Map<string | null, AccountedNode[]>()
  for (const row of rows) {
    const siblings = held.get(row.parent)
    if (siblings === undefined) held.set(row.parent, [row])
    else siblings.push(row)
  }
  return held
}

const ownUnits = (row: AccountedNode): number => (row.role === GROUP ? NONE : ONE_UNIT)

const unitsBeneath = (input: {
  readonly rows: ReadonlyMap<string | null, readonly AccountedNode[]>
  readonly paired: ReadonlySet<string>
  readonly key: string
}): number =>
  (input.rows.get(input.key) ?? []).reduce(
    (sum, child) =>
      sum +
      (input.paired.has(child.key) ? NONE : ownUnits(child)) +
      unitsBeneath({rows: input.rows, paired: input.paired, key: child.key}),
    NONE,
  )

const readIdentity = (input: {readonly matched: Matched; readonly key: string}): AccountedIdentity => {
  if (input.matched.paired.has(input.key)) return 'paired'
  return input.matched.unmatched.has(input.key) ? 'unmatched' : 'unchecked'
}

const readState = (input: {
  readonly identity: AccountedIdentity
  readonly covered: Discharge | null
}): AccountedState => {
  if (input.identity === 'paired') return ON_PAGE
  if (input.covered !== null) return 'covered'
  return input.identity === 'unmatched' ? 'unmatched' : 'unchecked'
}

const readWidths = (input: {
  readonly identity: AccountedIdentity
  readonly covered: Discharge | null
  readonly width: number | null
}): readonly number[] => {
  const established = input.identity === 'unchecked' || input.width === null ? [] : [input.width]
  const pictured = input.covered === null ? [] : [input.covered.width]
  return [...new Set([...established, ...pictured])].toSorted((one, other) => one - other)
}

type Judging = {
  readonly frame: DesignRef
  readonly rows: ReadonlyMap<string | null, readonly AccountedNode[]>
  readonly discharged: ReadonlyMap<string, Discharge>
  readonly matched: Matched
  readonly width: number | null
}

const dischargedHere = (input: {readonly held: Discharge | null; readonly state: AccountedState}): Discharge | null =>
  input.held === null || input.state === UNCHECKED ? null : input.held

const coversBeneath = (input: Judging & {readonly key: string; readonly discharge: Discharge | null}): Covers | null =>
  input.discharge === null
    ? null
    : {
        units: unitsBeneath({rows: input.rows, paired: input.matched.paired, key: input.key}),
        interval: input.discharge.interval,
        width: input.discharge.width,
      }

const accountedRow = (input: {
  readonly frame: DesignRef
  readonly row: AccountedNode
  readonly state: AccountedState
  readonly identity: AccountedIdentity
  readonly at: readonly number[]
  readonly covers: Covers | null
}): Accounted => ({
  frame: input.frame,
  key: input.row.key,
  parent: input.row.parent,
  name: input.row.name,
  role: input.row.role,
  units: input.row.units,
  state: input.state,
  identity: input.identity,
  at: [...input.at],
  covers: input.covers,
})

const judgedUnder = (
  input: Judging & {
    readonly parent: string | null
    readonly covered: Discharge | null
    readonly collapsed: boolean
  },
): readonly Accounted[] =>
  (input.rows.get(input.parent) ?? []).flatMap((row) => {
    const identity = readIdentity({matched: input.matched, key: row.key})
    const state = readState({identity, covered: input.covered})
    const discharge = dischargedHere({held: input.discharged.get(row.key) ?? null, state})
    const beneath = judgedUnder({
      ...input,
      parent: row.key,
      covered: discharge ?? input.covered,
      collapsed: input.collapsed || (discharge !== null && input.parent !== null),
    })
    if (input.collapsed && state !== ON_PAGE) return beneath
    const mine = accountedRow({
      frame: input.frame,
      row,
      state,
      identity,
      at: readWidths({identity, covered: input.covered, width: input.width}),
      covers: coversBeneath({...input, key: row.key, discharge}),
    })
    return [mine, ...beneath]
  })

export const accountedFrom = (input: {
  readonly frame: DesignRef
  readonly tree: Tree<FomNode>
  readonly region: Region
  readonly mapping: Mapping
  readonly findings: readonly FindingFacts[]
  readonly width: number | null
}): readonly Accounted[] =>
  judgedUnder({
    frame: input.frame,
    rows: byParent(accountedNodes({tree: input.tree, region: input.region.key})),
    discharged: dischargedAt(input.findings),
    matched: matchedBy(input.mapping),
    width: input.width,
    parent: null,
    covered: null,
    collapsed: false,
  })

const widthItWasPairedAt = (readings: readonly Measured[]): number | null => {
  const [first] = readings
  return first === undefined ? null : Math.round(first.width)
}

export const readAccounted = (input: {
  readonly store: MappingStore
  readonly route: string
  readonly design: DesignRef
  readonly region: Region
  readonly tree: Tree<FomNode>
  readonly mapping: Mapping
  readonly readings: readonly Measured[]
}): Effect.Effect<readonly Accounted[], DesignError> =>
  Effect.gen(function* () {
    const reported = yield* input.store.findingsWhere({
      route: input.route,
      design: input.design,
      revision: input.mapping.revision,
      limit: CROPS_READ,
    })
    return accountedFrom({
      frame: input.design,
      tree: input.tree,
      region: input.region,
      mapping: input.mapping,
      findings: reported.results,
      width: widthItWasPairedAt(input.readings),
    })
  })
