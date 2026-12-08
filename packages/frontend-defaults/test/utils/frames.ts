export type FrameBox = {left: number; top: number; width: number; height: number}
export type FrameSample = {box: FrameBox; visibility: string; opacity: number}
export type Frame = Record<string, FrameSample | null>

function toBox(rect: DOMRect): FrameBox {
  return {left: rect.left, top: rect.top, width: rect.width, height: rect.height}
}

function intersect(a: FrameBox, b: FrameBox): FrameBox {
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  const right = Math.min(a.left + a.width, b.left + b.width)
  const bottom = Math.min(a.top + a.height, b.top + b.height)
  return {left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top)}
}

function clipped(element: Element, seen: {box: FrameBox; opacity: number}): {box: FrameBox; opacity: number} {
  const parent = element.parentElement
  if (!parent || getComputedStyle(element).position === 'fixed') return seen
  const style = getComputedStyle(parent)
  return clipped(parent, {
    box: style.overflow === 'visible' ? seen.box : intersect(seen.box, toBox(parent.getBoundingClientRect())),
    opacity: seen.opacity * Number(style.opacity),
  })
}

function sample(name: string): FrameSample | null {
  const element = [...document.querySelectorAll('[aria-label]')].find(
    (node) => node.getAttribute('aria-label') === name,
  )
  if (!element) return null
  const style = getComputedStyle(element)
  const seen = clipped(element, {box: toBox(element.getBoundingClientRect()), opacity: Number(style.opacity)})
  return {box: seen.box, visibility: style.visibility, opacity: seen.opacity}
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

type Settling = {settleMs: number; stillFrames: number; mostMs: number}

export async function recordSettling(
  names: string[],
  action: () => Promise<unknown>,
  timing: Settling,
): Promise<Frame[]> {
  const ended = {at: Number.POSITIVE_INFINITY}
  const started = performance.now()
  const frames: Frame[] = []
  const settled = new Promise<Frame[]>((resolve) => {
    const read = (now: number) => {
      frames.push(capture(names))
      const recent = frames.slice(-timing.stillFrames).map((frame) => JSON.stringify(frame))
      const still = recent.length === timing.stillFrames && new Set(recent).size === 1
      if ((still && now - ended.at >= timing.settleMs) || now - started >= timing.mostMs) resolve(frames)
      else requestAnimationFrame(read)
    }
    read(started)
  })
  await action()
  ended.at = performance.now()
  return settled
}
