import {makeEventListener} from '@solid-primitives/event-listener'

export type FrameBox = {left: number; top: number; width: number; height: number}
export type FrameSample = {box: FrameBox; shown: boolean; seen: boolean[]}
export type Frame = Record<string, FrameSample | null>

export function probesIn(box: FrameBox): {x: number; y: number}[] {
  const right = box.left + box.width - 1
  const bottom = box.top + box.height - 1
  return [
    {x: box.left + 1, y: box.top + 1},
    {x: right, y: box.top + 1},
    {x: box.left + 1, y: bottom},
    {x: right, y: bottom},
    {x: box.left + box.width / 2, y: box.top + box.height / 2},
  ]
}

function sample(name: string): FrameSample | null {
  const element = [...document.querySelectorAll('[aria-label]')].find(
    (node) => node.getAttribute('aria-label') === name,
  )
  if (!element) return null
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: this samples the path the launcher and panel move along, the behaviour the motion journeys test, and it serves only them; the parts travel by inline left/top the place machine writes each frame, so they run no animation the Web Animations API can read and state no resting fact mid-flight
  const {left, top, width, height} = element.getBoundingClientRect()
  const box = {left, top, width, height}
  return {
    box,
    shown: element.checkVisibility({opacityProperty: true, visibilityProperty: true}),
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, as above: checkVisibility above answers display, visibility and opacity, but nothing states that a part is the one painted on top at a point, and a part sliding under another layer is what these journeys watch for
    seen: probesIn(box).map((point) => element.contains(document.elementFromPoint(point.x, point.y))),
  }
}

function capture(names: string[]): Frame {
  return Object.fromEntries(names.map((name) => [name, sample(name)]))
}

export function recordFrames(names: string[], ms: number): Promise<Frame[]> {
  const frames: Frame[] = []
  const started = performance.now()
  return new Promise((resolve) => {
    const read = (now: number) => {
      frames.push(capture(names))
      if (now - started < ms) requestAnimationFrame(read)
      else resolve(frames)
    }
    read(started)
  })
}

const LANDING_MS = 5_000

export function recordReadings(reading: () => number, timing: {ms: number; fromRelease?: boolean}): Promise<number[]> {
  const readings: number[] = []
  const begun = performance.now()
  const start = {at: timing.fromRelease ? Number.POSITIVE_INFINITY : begun}
  const stopListening = timing.fromRelease ? makeEventListener(window, 'pointerup', landed, {capture: true}) : undefined
  function landed() {
    start.at = performance.now()
    stopListening?.()
  }
  return new Promise((resolve) => {
    const read = (now: number) => {
      readings.push(reading())
      if (now - start.at < timing.ms && now - begun < LANDING_MS + timing.ms) requestAnimationFrame(read)
      else {
        stopListening?.()
        resolve(readings)
      }
    }
    read(begun)
  })
}

type Settling = {settleMs: number; stillFrames: number; mostMs: number}

export async function recordSettling(
  names: string[],
  action: () => Promise<unknown>,
  timing: Settling,
): Promise<Frame[]> {
  const ended = {at: Number.POSITIVE_INFINITY}
  const begun = performance.now()
  const frames: Frame[] = []
  const settled = new Promise<Frame[]>((resolve) => {
    const read = (now: number) => {
      frames.push(capture(names))
      const recent = frames.slice(-timing.stillFrames).map((frame) => JSON.stringify(frame))
      const still = recent.length === timing.stillFrames && new Set(recent).size === 1
      const late = now - begun >= LANDING_MS + timing.mostMs
      if ((still && now - ended.at >= timing.settleMs) || now - ended.at >= timing.mostMs || late) resolve(frames)
      else requestAnimationFrame(read)
    }
    read(begun)
  })
  try {
    await action()
  } finally {
    ended.at = performance.now()
  }
  return settled
}
