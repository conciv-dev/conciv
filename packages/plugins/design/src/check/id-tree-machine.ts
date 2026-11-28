export * as IdTreeMachine from './id-tree-machine.js'
import {createHash} from 'node:crypto'
import type {Box} from '../model/design.js'
import type {Live, LiveStyles} from '../model/live.js'
import {BoxMachine} from '../geometry/box-machine.js'

export type Fom = {
  readonly nodeId: string
  readonly instance: string | null
  readonly confidence: number
  readonly margin: number
  readonly round: number
}

export type Dom = {
  readonly path: string
  readonly instance: string | null
  readonly box: Box
  readonly at: Box
  readonly text: string
  readonly drawn: boolean
  readonly kids: number
}

export type Cssom = LiveStyles & {readonly path: string; readonly columns: number | null}

export type Src = {
  readonly at: string | null
  readonly site: string | null
  readonly element: string
  readonly classes: readonly string[]
  readonly parent: string | null
}

export type IdNode = {
  readonly id: string
  readonly dom: readonly Dom[]
  readonly cssom: readonly Cssom[]
  readonly src: Src
  readonly fom: readonly Fom[]
  readonly children: readonly IdNode[]
}

export type Mapping = Readonly<Record<string, {readonly nodes: readonly Fom[]}>>

export type IdTree = {readonly root: IdNode; readonly changed: readonly string[]; readonly hash: string}

type Draft = {
  readonly id: string
  readonly dom: readonly Dom[]
  readonly cssom: readonly Cssom[]
  readonly src: Src
  readonly kids: readonly string[]
}

type Drafts = {
  readonly byId: Readonly<Record<string, Draft>>
  readonly order: readonly string[]
  readonly tops: readonly string[]
}

const ROOT_ID = ''
const ROOT_SRC: Src = {at: null, site: null, element: 'body', classes: [], parent: null}

export function buildIdTree(input: {
  readonly live: Live
  readonly sheets: string
  readonly mapping: Mapping
  readonly previous: IdTree | null
  readonly revote: boolean
  readonly catalog: string
  readonly shiftPx: number
}): IdTree {
  const drafts = input.live.children.reduce((state, element) => visit(state, element, null), {
    byId: {},
    order: [],
    tops: [],
  } as Drafts)
  const before =
    input.previous === null ? {} : Object.fromEntries(walkIds(input.previous.root).map((node) => [node.id, node]))
  const moved = drafts.order.filter((id) => {
    const draft = drafts.byId[id]
    const old = before[id]
    return draft !== undefined && old !== undefined && changedSince(draft, old, input.shiftPx)
  })
  const changed = input.revote ? [...drafts.order] : [...new Set(moved.flatMap((id) => under(drafts, id)))]
  const build = (id: string): IdNode => {
    const draft = drafts.byId[id]
    return {
      id,
      dom: draft?.dom ?? [],
      cssom: draft?.cssom ?? [],
      src: draft?.src ?? ROOT_SRC,
      fom: draft === undefined || changed.includes(id) ? [] : (input.mapping[id]?.nodes ?? []),
      children: (draft?.kids ?? []).map(build),
    }
  }
  const root: IdNode = {...build(ROOT_ID), children: drafts.tops.map(build)}
  const sites = drafts.order.map((id) => {
    const draft = drafts.byId[id]
    return [id, draft?.dom, draft?.cssom, draft?.src]
  })
  const hash = createHash('sha256')
    .update(JSON.stringify({sheets: input.sheets, sites, catalog: input.catalog}))
    .digest('hex')
  return {root, changed, hash}
}

export function walkIds(node: IdNode): IdNode[] {
  return [node, ...node.children.flatMap(walkIds)]
}

function visit(state: Drafts, element: Live, above: Live | null): Drafts {
  const recorded = element.key === null ? state : record(state, element, element.key, above)
  const holder = element.key === null ? above : element
  return element.children.reduce((next, child) => visit(next, child, holder), recorded)
}

function paintedBox(element: Live): Box {
  const {bounds, textBox} = element
  return (bounds.w === 0 || bounds.h === 0) && textBox !== null ? textBox : bounds
}

function record(state: Drafts, element: Live, key: string, above: Live | null): Drafts {
  const parent = above?.key ?? null
  const existing = state.byId[key]
  const created = existing === undefined
  const draft: Draft = existing ?? {
    id: key,
    dom: [],
    cssom: [],
    src: {at: element.source, site: element.site, element: element.tag.toLowerCase(), classes: element.hints, parent},
    kids: [],
  }
  const box = BoxMachine.rounded(paintedBox(element))
  const origin = above === null ? {x: 0, y: 0} : BoxMachine.rounded(paintedBox(above))
  const next: Draft = {
    ...draft,
    dom: [
      ...draft.dom,
      {
        path: element.path,
        instance: element.instance,
        box,
        at: {...box, x: box.x - origin.x, y: box.y - origin.y},
        text: ownText(element),
        drawn: element.drawn || element.styles.gradient !== null,
        kids: element.children.length,
      },
    ],
    cssom: [...draft.cssom, {...element.styles, path: element.path, columns: element.columns}],
  }
  const holder = parent === null ? undefined : state.byId[parent]
  const byId = {
    ...state.byId,
    [key]: next,
    ...(created && holder !== undefined && parent !== null ? {[parent]: {...holder, kids: [...holder.kids, key]}} : {}),
  }
  return {
    byId,
    order: created ? [...state.order, key] : state.order,
    tops: created && holder === undefined ? [...state.tops, key] : state.tops,
  }
}

function changedSince(draft: Draft, old: IdNode, shiftPx: number): boolean {
  if (draft.src.element !== old.src.element || draft.src.classes.join(' ') !== old.src.classes.join(' ')) return true
  return draft.dom.some((dom, index) => {
    const was = old.dom.find((entry) => entry.instance !== null && entry.instance === dom.instance) ?? old.dom[index]
    if (was === undefined) return false
    const style = draft.cssom[index]
    const wasStyle = old.cssom[old.dom.indexOf(was)]
    const restyled =
      style !== undefined &&
      wasStyle !== undefined &&
      (style.display !== wasStyle.display || style.flexDirection !== wasStyle.flexDirection)
    return restyled || Math.abs(dom.at.x - was.at.x) > shiftPx || Math.abs(dom.at.y - was.at.y) > shiftPx
  })
}

function under(drafts: Drafts, id: string): string[] {
  return [id, ...(drafts.byId[id]?.kids ?? []).flatMap((kid) => under(drafts, kid))]
}

function ownText(live: Live): string {
  if (live.text !== '' || live.children.length === 0) return live.text
  return live.children.every((child) => child.styles.display === 'inline') ? allText(live) : ''
}

function allText(live: Live): string {
  return [live.text, ...live.children.map(allText)].filter(Boolean).join(' ')
}

export type Named = {
  readonly id: string | null
  readonly selector: string | null
  readonly source: string | null
  readonly confidence: number | null
  readonly margin: number | null
}

export type IdReads = {
  readonly sites: readonly IdNode[]
  readonly site: (id: string) => IdNode | undefined
  readonly of: (node: string) => readonly Live[]
  readonly readNode: (element: Live) => string | null
  readonly mapped: (node: string) => boolean
  readonly named: (node: string) => Named
}

export function selector(id: string, instance: string | null): string {
  if (instance !== null) return `[data-conciv-instance=${JSON.stringify(instance)}]`
  return `[data-conciv-key=${JSON.stringify(id)}]`
}

export function walkLive(live: Live): Live[] {
  return [live, ...live.children.flatMap(walkLive)]
}

export function readIds(root: IdNode, live: Live | null): IdReads {
  const sites = walkIds(root)
  const byId = Object.fromEntries(sites.map((site) => [site.id, site]))
  const elements = Object.fromEntries(live === null ? [] : walkLive(live).map((element) => [element.path, element]))
  const holders: Readonly<Record<string, {readonly site: IdNode; readonly entry: Fom}>> = Object.fromEntries(
    sites.flatMap((site) => site.fom.map((entry) => [entry.nodeId, {site, entry}] as const)),
  )
  const domFor = (node: string): readonly Dom[] => {
    const holder = holders[node]
    if (holder === undefined) return []
    const {instance} = holder.entry
    return holder.site.dom.filter((dom) => instance === null || dom.instance === instance)
  }
  const nodesAt: Readonly<Record<string, string>> = Object.fromEntries(
    Object.keys(holders)
      .flatMap((node) => domFor(node).map((dom) => [dom.path, node] as const))
      .toReversed(),
  )
  const of = (node: string) => domFor(node).flatMap((dom) => elements[dom.path] ?? [])
  return {
    sites,
    site: (id) => byId[id],
    of,
    readNode: (element) => nodesAt[element.path] ?? null,
    mapped: (node) => holders[node] !== undefined,
    named: (node) => {
      const holder = holders[node]
      if (holder === undefined) return {id: null, selector: null, source: null, confidence: null, margin: null}
      return {
        id: holder.site.id,
        selector: selector(holder.site.id, holder.entry.instance),
        source: of(node)[0]?.source ?? null,
        confidence: holder.entry.confidence,
        margin: holder.entry.margin,
      }
    },
  }
}
