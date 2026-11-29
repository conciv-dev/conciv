export * as ProgressMachine from './progress-machine.js'
import {isEqual, range} from 'es-toolkit'
import type {Box, DesignNode} from '../model/design.js'
import type {ChangedRegion, Coverage, Progress, Round, Row} from '../model/check.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Tolerances} from '../tolerances.js'
import {walkIds, type IdNode} from './id-tree-machine.js'

export type ChangedPixels = {
  readonly mismatch: number
  readonly mask: Uint8Array
  readonly width: number
  readonly height: number
  readonly scale: number
}

type Edges = {readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number}

const RATIO_DIGITS = 1e6
const UNCHANGED_NOTE = 'your edits since the last check changed no pixels'

export function rowKey(row: Row): string {
  return JSON.stringify([row.node, row.magnitude, row.text, row.width ?? null])
}

export function readProgress(input: {
  readonly rounds: readonly Round[]
  readonly now: {
    readonly rows: readonly Row[]
    readonly coverage: Coverage
    readonly pixels: {readonly share: number} | null
  }
  readonly changed: ChangedPixels | null
  readonly ids: IdNode
  readonly root: DesignNode
  readonly rules: Tolerances
}): Progress | null {
  const {rounds, now} = input
  const before = rounds.at(-1)
  if (before === undefined) return null
  const earlier = before.rows.map(rowKey)
  const present = now.rows.map(rowKey)
  const kept = now.rows
    .filter((row) => earlier.includes(rowKey(row)))
    .map((row) => ({node: row.node, id: row.id, text: row.text, repeat: repeat(rounds, rowKey(row))}))
  const changed = input.changed === null ? null : readChanged(input.changed, input.ids, input.root, input.rules)
  const still = changed?.ratio === 0 && kept.length > 0 && reflowHeld(before.rows, now.rows)
  return {
    closed: before.rows.filter((row) => !present.includes(rowKey(row))).length,
    opened: now.rows.filter((row) => !earlier.includes(rowKey(row))).length,
    kept,
    mapped: {
      gained: before.coverage.missing.filter((node) => !now.coverage.missing.includes(node)),
      lost: now.coverage.missing.filter((node) => !before.coverage.missing.includes(node)),
    },
    pixels: {now: now.pixels?.share ?? null, before: before.pixels?.share ?? null},
    changed,
    note: still ? UNCHANGED_NOTE : null,
  }
}

function reflowHeld(before: readonly Row[], now: readonly Row[]): boolean {
  const keys = (rows: readonly Row[]) =>
    rows
      .filter((row) => row.magnitude === 'reflow')
      .map(rowKey)
      .toSorted()
  return isEqual(keys(before), keys(now))
}

function repeat(rounds: readonly Round[], key: string): number {
  const back = rounds.toReversed()
  const ended = back.findIndex((round) => !round.rows.some((row) => rowKey(row) === key))
  return ended === -1 ? back.length : ended
}

function readChanged(
  pixels: ChangedPixels,
  ids: IdNode,
  root: DesignNode,
  rules: Tolerances,
): NonNullable<Progress['changed']> {
  const found = regions(pixels, rules)
  const shown = found.slice(0, rules.changedRegions)
  const sites = walkIds(ids)
  const names = Object.fromEntries(walkTree(root).map(({node}) => [node.id, node.figma?.name ?? '']))
  return {
    ratio: Math.round(pixels.mismatch * RATIO_DIGITS) / RATIO_DIGITS,
    regions: shown.map((region) => ({box: region, ids: regionIds(region, sites, names, rules)})),
    truncated: shown.length < found.length,
    count: found.length,
  }
}

function regions(pixels: ChangedPixels, rules: Tolerances): Box[] {
  return cluster(pixels, rules)
    .map((edges) => {
      const x = Math.floor(edges.x1 / pixels.scale)
      const y = Math.floor(edges.y1 / pixels.scale)
      return {x, y, w: Math.ceil((edges.x2 + 1) / pixels.scale) - x, h: Math.ceil((edges.y2 + 1) / pixels.scale) - y}
    })
    .filter((region) => Math.max(region.w, region.h) >= rules.changedMinSide)
    .filter((region) => region.w * region.h >= rules.changedMinArea)
    .toSorted((a, b) => b.w * b.h - a.w * a.h || a.y - b.y || a.x - b.x)
}

function join(a: Edges, b: Edges): Edges {
  return {x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2)}
}

function cluster(pixels: ChangedPixels, rules: Tolerances): Edges[] {
  const {mask, width, height} = pixels
  const side = rules.changedTile
  const columns = Math.ceil(width / side)
  const rows = Math.ceil(height / side)
  const tiles = new Map<number, Edges>()
  mask.forEach((value, index) => {
    if (value !== 1) return
    const x = index % width
    const y = (index - x) / width
    const tile = Math.floor(y / side) * columns + Math.floor(x / side)
    const point = {x1: x, y1: y, x2: x, y2: y}
    tiles.set(tile, join(tiles.get(tile) ?? point, point))
  })
  const keys = [...tiles.keys()]
  const near = (tile: number) => {
    const gap = rules.changedGapTiles
    const cx = tile % columns
    const cy = (tile - cx) / columns
    const xs = range(Math.max(0, cx - gap), Math.min(columns - 1, cx + gap) + 1)
    return range(Math.max(0, cy - gap), Math.min(rows - 1, cy + gap) + 1).flatMap((ny) =>
      xs.map((nx) => ny * columns + nx),
    )
  }
  const seen = new Set<number>()
  return keys.flatMap((start) => {
    if (seen.has(start)) return []
    seen.add(start)
    const queue = [start]
    const found: {edges: Edges | null} = {edges: null}
    for (const tile of queue) {
      near(tile)
        .filter((next) => tiles.has(next) && !seen.has(next))
        .forEach((next) => {
          seen.add(next)
          queue.push(next)
        })
      const own = tiles.get(tile)
      if (own !== undefined) found.edges = found.edges === null ? own : join(found.edges, own)
    }
    const {edges} = found
    return edges === null ? [] : [edges]
  })
}

function regionIds(
  region: Box,
  sites: readonly IdNode[],
  names: Readonly<Record<string, string>>,
  rules: Tolerances,
): ChangedRegion['ids'] {
  return sites
    .flatMap((site) => {
      const best = site.dom
        .map((dom) => ({dom, overlap: BoxMachine.overlapArea(region, dom.box), size: BoxMachine.area(dom.box)}))
        .toSorted((a, b) => b.overlap - a.overlap || a.size - b.size)[0]
      return best === undefined || best.overlap <= 0 ? [] : [{site, ...best}]
    })
    .toSorted((a, b) => b.overlap - a.overlap || a.size - b.size)
    .slice(0, rules.changedIds)
    .map(({site, dom, overlap}) => {
      const node = site.fom.find((entry) => entry.instance === null || entry.instance === dom.instance)?.nodeId ?? null
      return {
        id: site.id,
        node,
        name: node === null ? null : (names[node] ?? null),
        source: site.src.at,
        overlap: Math.round((overlap / BoxMachine.area(region)) * RATIO_DIGITS) / RATIO_DIGITS,
      }
    })
}
