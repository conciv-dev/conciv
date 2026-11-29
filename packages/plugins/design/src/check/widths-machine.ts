export * as WidthsMachine from './widths-machine.js'
import {groupBy} from 'es-toolkit'
import type {Design} from '../model/design.js'
import type {Width} from '../model/check.js'
import {walkTree} from '../model/tree-machine.js'

type Candidate = {readonly width: number; readonly from: string}

export function readWidths(design: Design, queries: readonly number[], variants: readonly number[]): Width[] {
  const own = Math.round(design.root.figma?.box.w ?? design.root.box.w)
  const tags = walkTree(design.root).flatMap(({node}) =>
    node.reflow === undefined ? [] : [{...node.reflow, id: node.id}],
  )
  const floor = Math.min(...tags.flatMap((tag) => (tag.minChildWidth === undefined ? [] : [tag.minChildWidth])))
  const wider = variants.filter((width) => width > own)
  const next = wider.length === 0 ? own : Math.min(...wider)
  const named: Candidate[] = [
    {width: own, from: 'design'},
    ...tags.flatMap((tag) =>
      tag.kind === 'scroll' || tag.breakpoint === undefined ? [] : pair(tag.breakpoint, `${tag.kind} ${tag.id}`),
    ),
    ...queries.flatMap((width) => pair(width, `query ${width}`)),
  ].filter(
    (entry) =>
      entry.width === own || (variants.length === 0 ? !(entry.width < floor) : own < entry.width && entry.width < next),
  )
  return Object.entries(groupBy(named, (entry) => String(entry.width)))
    .map(([width, entries]) => ({width: Number(width), from: entries.map((entry) => entry.from)}))
    .toSorted((a, b) => a.width - b.width)
}

function pair(width: number, from: string): Candidate[] {
  return [
    {width, from},
    {width: width - 1, from: `${from} - 1`},
  ]
}
