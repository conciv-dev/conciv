import type {JSX} from 'solid-js'
import {clamp} from 'es-toolkit'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'
import type {Box} from '../launcher/layout.js'

export type Bend = {edge: TriggerEdge; depth: number; peak: number}

type Point = {x: number; y: number}
type Bow = {edge: TriggerEdge; across: number; length: number; peak: number; shift: Point}

const DOCKED_ORIGIN: Record<TriggerEdge, string> = {left: '0 0', top: '0 0', right: '100% 0', bottom: '0 100%'}

function spanOn(bend: Bend, box: Box): {across: number; length: number} {
  return isSideEdge(bend.edge) ? {across: box.width, length: box.height} : {across: box.height, length: box.width}
}

function stretchFor(bend: Bend, across: number): number {
  return across > 0 ? (across + Math.max(0, bend.depth)) / across : 1
}

export function bowAt(options: {bend: Bend; length: number; at: number}): number {
  const {bend, length, at} = options
  const peak = clamp(bend.peak, 0, length)
  const reach = at <= peak ? peak : length - peak
  if (reach <= 0) return bend.depth
  const share = (at - peak) / reach
  return bend.depth * Math.max(0, 1 - share * share)
}

function pointAt(bow: Bow, inward: number, along: number): string {
  const x = bow.edge === 'left' ? inward : bow.edge === 'right' ? bow.across - inward : along
  const y = bow.edge === 'top' ? inward : bow.edge === 'bottom' ? bow.across - inward : along
  return `${(x - bow.shift.x).toFixed(2)} ${(y - bow.shift.y).toFixed(2)}`
}

function bowSegments(options: {bow: Bow; ends: number; crest: number; reverse: boolean}): string {
  const {bow, ends, crest, reverse} = options
  const {length, peak} = bow
  const first = `Q ${pointAt(bow, crest, peak / 2)} ${pointAt(bow, crest, peak)}`
  const second = `Q ${pointAt(bow, crest, (peak + length) / 2)} ${pointAt(bow, ends, length)}`
  if (!reverse) return `L ${pointAt(bow, ends, 0)} ${first} ${second}`
  const back = `Q ${pointAt(bow, crest, (peak + length) / 2)} ${pointAt(bow, crest, peak)}`
  const home = `Q ${pointAt(bow, crest, peak / 2)} ${pointAt(bow, ends, 0)}`
  return `L ${pointAt(bow, ends, length)} ${back} ${home}`
}

function bowFor(options: {bend: Bend; box: Box; shift?: Point}): {bow: Bow; rest: number; crest: number} {
  const {bend, box, shift = {x: 0, y: 0}} = options
  const {across, length} = spanOn(bend, box)
  const stretch = stretchFor(bend, across)
  return {
    bow: {edge: bend.edge, across, length, peak: clamp(bend.peak, 0, length), shift},
    rest: across / stretch,
    crest: (across + bend.depth) / stretch,
  }
}

export function bendStyle(options: {bend: Bend; box: Box}): JSX.CSSProperties {
  const {bend} = options
  const {bow, rest, crest} = bowFor(options)
  const stretch = stretchFor(bend, bow.across)
  const path = `M ${pointAt(bow, 0, 0)} ${bowSegments({bow, ends: rest, crest, reverse: false})} L ${pointAt(bow, 0, bow.length)} Z`
  return {
    'transform-origin': DOCKED_ORIGIN[bend.edge],
    scale: isSideEdge(bend.edge) ? `${stretch} 1` : `1 ${stretch}`,
    'clip-path': `path('${path}')`,
  }
}

export function bandStyle(options: {
  bend: Bend
  box: Box
  shift: Point
  inset: number
  thickness: number
}): JSX.CSSProperties {
  const {inset, thickness} = options
  const {bow, rest, crest} = bowFor(options)
  const outer = bowSegments({bow, ends: rest - inset, crest: crest - inset, reverse: false})
  const inner = bowSegments({bow, ends: rest - inset - thickness, crest: crest - inset - thickness, reverse: true})
  return {'clip-path': `path('M ${pointAt(bow, rest - inset, 0)} ${outer} ${inner} Z')`}
}

export function bentBox(options: {box: Box; bend: Bend | null}): Box {
  const {box, bend} = options
  if (!bend || bend.depth <= 0) return box
  const {depth, edge} = bend
  if (edge === 'left') return {...box, width: box.width + depth}
  if (edge === 'right') return {...box, left: box.left - depth, width: box.width + depth}
  if (edge === 'top') return {...box, height: box.height + depth}
  return {...box, top: box.top - depth, height: box.height + depth}
}
