export * as ComponentRowsMachine from './component-rows-machine.js'
import {dirname, relative, resolve} from 'node:path'
import {keyBy, uniqBy} from 'es-toolkit'
import type {Design, DesignNode} from '../model/design.js'
import type {Row} from '../model/check.js'
import type {Component, Hint, Ranked} from '../model/catalog.js'
import {walkTree} from '../model/tree-machine.js'
import type {IdReads} from '../check/id-tree-machine.js'
import type {LogMachine} from '../store/log-machine.js'
import {CatalogMachine} from './catalog-machine.js'

const KIT = 'kit'
const PREFER = 'prefer'
const CERTAIN = 1
const COMPONENT = 'component'
const RELATIVE = '.'

export type Relation = Readonly<Record<string, Component>>

export type Site = {readonly node: string; readonly source: string}

export type Claim = {
  readonly node: string
  readonly component: Ranked
  readonly lost: boolean
  readonly file: string
  readonly from: string
}

export type Lookup = {readonly from: string; readonly specifier: string}

function sourcedAbove(reads: IdReads, id: string): string | null {
  const src = reads.site(id)?.src
  if (src === undefined) return null
  if (src.at !== null) return CatalogMachine.sourceFile(src.at)
  return src.parent === null ? null : sourcedAbove(reads, src.parent)
}

function nodeFile(reads: IdReads, node: string): string | null {
  const named = reads.named(node)
  if (named.source !== null) return CatalogMachine.sourceFile(named.source)
  return named.id === null ? null : sourcedAbove(reads, named.id)
}

export function roundSites(design: Design, reads: IdReads): Site[] {
  const sites = walkTree(design.root).flatMap(({node}) => {
    const named = reads.named(node.id)
    const source = named.source ?? (named.id === null ? null : (reads.site(named.id)?.src.site ?? null))
    return source === null ? [] : [{node: node.id, source}]
  })
  return uniqBy(sites, (site) => `${site.node}\n${site.source}`)
}

export function relationRecords(input: {
  readonly sites: readonly Site[]
  readonly found: readonly Ranked[]
  readonly cwd: string
  readonly round: number
  readonly frame: string
}): {readonly relation: Relation; readonly records: readonly LogMachine.LogRecord[]} {
  const related = input.sites.flatMap((site) => {
    const component = CatalogMachine.enclosing({found: input.found, source: site.source, cwd: input.cwd})
    return component === null ? [] : [{...site, component}]
  })
  return {
    relation: Object.fromEntries(related.map(({node, component}) => [node, component])),
    records: related.map(({node, source, component}) => ({
      source: 'node_components',
      round: input.round,
      fields: {
        frame: input.frame,
        node,
        component_id: component.id,
        component: component.names[0] ?? null,
        specifier: component.specifier,
        source,
      },
    })),
  }
}

function rendered(related: Component | undefined, component: Component): boolean {
  if (related === undefined) return false
  if (related.id === component.id) return true
  return component.sites.some(
    (site) => site.file === related.file && related.lines.start <= site.line && site.line <= related.lines.end,
  )
}

function lostComponents(earlier: readonly Relation[], ranked: readonly Ranked[]): Readonly<Record<string, Ranked>> {
  const kit = keyBy(
    ranked.filter((component) => component.tier === KIT),
    (component) => component.id,
  )
  return Object.fromEntries(
    earlier.flatMap((relation) =>
      Object.entries(relation).flatMap(([node, component]) => {
        const own = kit[component.id]
        return own === undefined ? [] : [[node, own] as const]
      }),
    ),
  )
}

function standingSites(reads: IdReads): {readonly file: string; readonly line: number}[] {
  return reads.sites.flatMap((site) => (site.src.site === null ? [] : [CatalogMachine.located(site.src.site)]))
}

function gone(
  component: Ranked | undefined,
  standing: readonly {readonly file: string; readonly line: number}[],
  cwd: string,
): Ranked | undefined {
  if (component === undefined) return undefined
  const called = component.sites.some((site) =>
    standing.some(
      (now) => now.line === site.line && CatalogMachine.sameFile({walked: site.file, source: now.file, cwd}),
    ),
  )
  return called ? undefined : component
}

function claimFor(input: {
  readonly related: Component | undefined
  readonly lost: Ranked | undefined
  readonly hint: Hint | undefined
  readonly ranked: readonly Ranked[]
  readonly walked: readonly Ranked[]
}): {readonly component: Ranked; readonly lost: boolean} | null {
  const {related, lost, hint, ranked, walked} = input
  const relatedTier = walked.find((component) => component.id === related?.id)?.tier
  if (lost !== undefined && relatedTier !== KIT && !rendered(related, lost)) return {component: lost, lost: true}
  if (hint === undefined) return null
  const component = ranked.find(
    (candidate) => candidate.specifier === hint.specifier && candidate.names.includes(hint.component),
  )
  if (component === undefined || rendered(related, component)) return null
  if (component.flag !== PREFER && hint.confidence < CERTAIN) return null
  return {component, lost: false}
}

export function componentClaims(input: {
  readonly design: Design
  readonly reads: IdReads
  readonly relation: Relation
  readonly earlier: readonly Relation[]
  readonly ranked: readonly Ranked[]
  readonly walked: readonly Ranked[]
  readonly hints: Readonly<Record<string, Readonly<Record<string, Hint>>>>
  readonly cwd: string
}): Claim[] {
  const {design, reads, relation, ranked, walked, cwd} = input
  if (!ranked.some((component) => component.tier === KIT)) return []
  const lost = lostComponents(input.earlier, ranked)
  const standing = standingSites(reads)
  return walkTree(design.root).flatMap(({node}) => {
    if (!reads.mapped(node.id)) return []
    const file = nodeFile(reads, node.id)
    if (file === null) return []
    const host = walked.find((candidate) => CatalogMachine.sameFile({walked: candidate.file, source: file, cwd}))
    const claim = claimFor({
      related: relation[node.id],
      lost: gone(lost[node.id], standing, cwd),
      hint: input.hints[host?.framework ?? '']?.[node.id],
      ranked,
      walked,
    })
    if (claim === null || host === undefined || claim.component.framework === null) return []
    if (host.framework !== claim.component.framework) return []
    return [{node: node.id, ...claim, file, from: dirname(resolve(cwd, host.file))}]
  })
}

export function lookups(claims: readonly Claim[]): Lookup[] {
  return uniqBy(
    claims.flatMap((claim) =>
      claim.component.specifier.startsWith(RELATIVE) ? [] : [{from: claim.from, specifier: claim.component.specifier}],
    ),
    (lookup) => `${lookup.from}\n${lookup.specifier}`,
  )
}

export function lookupKey(lookup: Lookup): string {
  return `${lookup.from}\n${lookup.specifier}`
}

function usableSpecifier(claim: Claim, resolved: Readonly<Record<string, boolean>>, cwd: string): string | null {
  const {component, from} = claim
  if (component.specifier.startsWith(RELATIVE)) {
    const path = relative(from, resolve(cwd, component.file))
    return path.startsWith(RELATIVE) ? path : `./${path}`
  }
  return resolved[lookupKey({from, specifier: component.specifier})] === true ? component.specifier : null
}

function rowFor(node: DesignNode, claim: Claim, specifier: string, reads: IdReads): Row {
  const named = reads.named(node.id)
  const name = node.figma?.name ?? node.id
  const own = claim.component.names[0] ?? claim.component.specifier
  const line = CatalogMachine.importLine({...claim.component, specifier})
  return {
    node: node.id,
    id: named.id ?? node.id,
    name,
    selector: named.selector,
    source: named.source,
    confidence: named.confidence ?? 0,
    margin: named.margin ?? 0,
    kind: COMPONENT,
    text: claim.lost
      ? `${name} was rendered by \`${own}\` and is now drawn by hand (\`${line}\`)`
      : `${name} is drawn by hand; the design names \`${own}\` (\`${line}\`)`,
    magnitude: COMPONENT,
    component: own,
    specifier,
  }
}

export function componentRows(input: {
  readonly design: Design
  readonly reads: IdReads
  readonly claims: readonly Claim[]
  readonly resolved: Readonly<Record<string, boolean>>
  readonly cwd: string
}): Row[] {
  const nodes = Object.fromEntries(walkTree(input.design.root).map(({node}) => [node.id, node]))
  return input.claims.flatMap((claim) => {
    const node = nodes[claim.node]
    const specifier = usableSpecifier(claim, input.resolved, input.cwd)
    return node === undefined || specifier === null ? [] : [rowFor(node, claim, specifier, input.reads)]
  })
}
