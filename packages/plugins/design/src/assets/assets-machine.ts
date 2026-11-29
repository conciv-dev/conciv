export * as AssetsMachine from './assets-machine.js'
import {groupBy} from 'es-toolkit'
import type {Box, DesignNode, Layer} from '../model/design.js'
import {walkTree} from '../model/tree-machine.js'

export type Ext = 'png' | 'svg'

export type Wanted = {
  readonly id: string
  readonly ext: Ext
  readonly box: Box
  readonly stack: readonly Layer[] | null
  readonly backdrop: string | null
}

export type AssetFile = {readonly id: string; readonly file: string; readonly bytes: Uint8Array}

export type Source =
  | {readonly type: 'cache'}
  | {readonly type: 'rest'; readonly exported: number; readonly cropped: number; readonly why: string | null}

const VECTORS = ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'ELLIPSE', 'REGULAR_POLYGON']
const GROUPS = ['FRAME', 'GROUP', 'INSTANCE', 'COMPONENT']
export const PUBLIC_PREFIX = '/design/'
export const PUBLIC_FOLDER = 'public/design'

export function wantedAssets(root: DesignNode): Wanted[] {
  const visits = walkTree(root)
  const parents = Object.fromEntries(visits.map((visit) => [visit.node.id, visit.parent]))
  const covered: string[] = []
  return visits.flatMap(({node, parent}): Wanted[] => {
    if (parent !== null && covered.includes(parent.id)) {
      covered.push(node.id)
      return []
    }
    const box = node.figma?.box ?? node.box
    const stack = stackLayers(node)
    if (stack !== null) return [{id: node.id, ext: 'png', box, stack, backdrop: backdrop(node, parents)}]
    const ext = assetKind(node)
    if (ext === null) return []
    covered.push(node.id)
    return [{id: node.id, ext, box: strokedBox(box, node.figma?.fields.strokeWeight ?? 0), stack: null, backdrop: null}]
  })
}

function stackLayers(node: DesignNode): readonly Layer[] | null {
  const stack = node.figma?.fields.stack ?? []
  return stack.length > 0 && node.children.length > 0 ? stack : null
}

function strokedBox(box: Box, weight: number): Box {
  return {
    x: box.w >= weight ? box.x : Math.floor(box.x + box.w / 2 - weight / 2),
    y: box.h >= weight ? box.y : Math.floor(box.y + box.h / 2 - weight / 2),
    w: Math.max(box.w, weight),
    h: Math.max(box.h, weight),
  }
}

function backdrop(node: DesignNode, parents: Readonly<Record<string, DesignNode | null>>): string | null {
  const solid = (node.figma?.fields.fills ?? []).findLast((paint) => paint.type === 'solid')
  if (solid?.color !== undefined) return solid.color
  const parent = parents[node.id] ?? null
  return parent === null ? null : backdrop(parent, parents)
}

function assetKind(node: DesignNode): Ext | null {
  const facts = node.figma
  if (facts === undefined || node.implied === true) return null
  if (facts.fields.image === true) return 'png'
  if (VECTORS.includes(facts.type) || node.kind.type === 'image') return 'svg'
  if (GROUPS.includes(facts.type) && node.children.length > 0 && allVectors(node)) return 'svg'
  return null
}

function allVectors(node: DesignNode): boolean {
  return node.children.every((child) => {
    const facts = child.figma
    if (facts === undefined) return false
    if (VECTORS.includes(facts.type)) return true
    const painted = facts.fields.fills !== undefined || facts.fields.strokes !== undefined
    return GROUPS.includes(facts.type) && !painted && child.children.length > 0 && allVectors(child)
  })
}

export function fileName(id: string, ext: Ext): string {
  return `${id.replaceAll(/[^A-Za-z0-9_]/gu, '-')}.${ext}`
}

export function cacheNames(entry: Wanted): string[] {
  return [fileName(entry.id, entry.ext), fileName(entry.id, 'png')]
}

export function exportIds(wanted: readonly Wanted[], ext: Ext): string[] {
  return wanted.filter((entry) => entry.ext === ext && entry.stack === null).map((entry) => entry.id)
}

export function batches(ids: readonly string[], size: number): string[][] {
  return Array.from({length: Math.ceil(ids.length / size)}, (_unused, index) =>
    ids.slice(index * size, (index + 1) * size),
  )
}

export function halved(size: number): number | null {
  return size > 1 ? Math.ceil(size / 2) : null
}

export function cropBox(box: Box, ratio: number): Box | null {
  const at = {
    x: Math.round(box.x * ratio),
    y: Math.round(box.y * ratio),
    w: Math.round(box.w * ratio),
    h: Math.round(box.h * ratio),
  }
  return at.w <= 0 || at.h <= 0 ? null : at
}

export function shownLayers(entry: Wanted): Layer[] {
  const backdropLayer: Layer[] =
    entry.backdrop === null ? [] : [{type: 'backdrop', blend: 'NORMAL', opacity: 1, color: entry.backdrop}]
  const layers = (entry.stack ?? []).map(({ref: _ref, handles: _handles, stops: _stops, ...shown}) => shown)
  return [...backdropLayer, ...layers]
}

export function withAssets(node: DesignNode, files: readonly AssetFile[], wanted: readonly Wanted[]): DesignNode {
  const children = node.children.map((child) => withAssets(child, files, wanted))
  const facts = node.figma
  if (facts === undefined) return {...node, children}
  const {stack, ...fields} = facts.fields
  const file = files.find((each) => each.id === node.id)
  if (file === undefined) return {...node, children, figma: {...facts, fields}}
  const asset = `${PUBLIC_PREFIX}${file.file}`
  const entry = wanted.find((each) => each.id === node.id)
  if (stack === undefined || entry === undefined || entry.stack === null)
    return {...node, children: [], figma: {...facts, fields: {...fields, asset}}}
  return {...node, children, figma: {...facts, fields: {...fields, asset, assetLayers: shownLayers(entry)}}}
}

export function assetsLine(input: {
  readonly files: readonly AssetFile[]
  readonly wanted: number
  readonly source: Source
  readonly notes: readonly string[]
}): string {
  if (input.wanted === 0) return 'assets: the frame has no image or vector nodes'
  const counts = Object.entries(groupBy(input.files, (file) => file.file.split('.').at(-1) ?? ''))
    .map(([ext, list]) => `${list.length} ${ext}`)
    .join(', ')
  const {source} = input
  const from =
    source.type === 'cache' ? 'cache' : `figma rest ${source.exported}, crop from the frame render ${source.cropped}`
  const why = source.type === 'rest' && source.why !== null ? ` (rest: ${source.why})` : ''
  const notes = input.notes.length === 0 ? '' : `; flattened with notes: ${input.notes.join(', ')}`
  return `assets: ${counts} of ${input.wanted} nodes, from ${from}${why}${notes}`
}
