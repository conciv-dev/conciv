import {median} from './stats.js'
import type {WitnessFrame} from './probes.js'

export type FrameClass = 'blank' | 'pending' | 'original' | 'replaced' | 'mixed'

export type Reference = {original: (string | null)[]; replaced: (string | null)[]}

export type FrameAnalysis = {
  classes: FrameClass[]
  applied: boolean
  originalFrames: number
  flickerMs: number
  medianFrameMs: number | null
}

const CLASS_CODES: Record<FrameClass, string> = {blank: 'b', pending: 'p', original: 'o', replaced: 'r', mixed: 'm'}

export function discriminating(reference: Reference): number[] {
  return reference.original.flatMap((before, index) => {
    const after = reference.replaced[index]
    return before !== null && after !== null && after !== undefined && before !== after ? [index] : []
  })
}

function classifyFrame(frame: WitnessFrame, reference: Reference): FrameClass {
  if (frame.blank) return 'blank'
  const votes = discriminating(reference).flatMap((index) => {
    const state = frame.states[index]
    if (state === null || state === undefined) return []
    if (state === reference.original[index]) return ['o']
    return state === reference.replaced[index] ? ['r'] : []
  })
  if (votes.length === 0) return 'pending'
  const replaced = votes.filter((vote) => vote === 'r').length
  if (replaced === votes.length) return 'replaced'
  return replaced === 0 ? 'original' : 'mixed'
}

export function showsReplaced(states: readonly (string | null)[], reference: Reference): boolean {
  return classifyFrame({t: 0, blank: false, states: [...states]}, reference) === 'replaced'
}

function showsOriginal(frameClass: FrameClass): boolean {
  return frameClass === 'original' || frameClass === 'mixed'
}

function lastIndexOf(classes: readonly FrameClass[], wanted: FrameClass): number {
  return classes.findLastIndex((frameClass) => frameClass === wanted)
}

function runDurations(classes: readonly FrameClass[], frames: readonly WitnessFrame[]): number[] {
  const durations: number[] = []
  let runStart: number | undefined
  for (const [index, frameClass] of classes.entries()) {
    const time = frames[index]?.t ?? 0
    if (frameClass === 'replaced' && runStart !== undefined) durations.push(time - runStart)
    if (frameClass === 'replaced') runStart = undefined
    else if (showsOriginal(frameClass)) runStart ??= time
  }
  return durations
}

export function analyseFrames(frames: readonly WitnessFrame[], reference: Reference): FrameAnalysis {
  const classes = frames.map((frame) => classifyFrame(frame, reference))
  const lastReplaced = lastIndexOf(classes, 'replaced')
  const gaps = frames.slice(1).map((frame, index) => frame.t - (frames[index]?.t ?? frame.t))
  const originalFrames = classes.filter((frameClass, index) => index < lastReplaced && showsOriginal(frameClass)).length
  return {
    classes,
    applied: lastReplaced >= 0,
    originalFrames,
    flickerMs: Math.max(0, ...runDurations(classes, frames)),
    medianFrameMs: median(gaps),
  }
}

export function encodeClasses(classes: readonly FrameClass[]): string {
  return classes.map((frameClass) => CLASS_CODES[frameClass]).join('')
}
