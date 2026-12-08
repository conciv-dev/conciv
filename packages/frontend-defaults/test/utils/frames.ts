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

export function recordFrames(names: string[], ms: number): Promise<Frame[]> {
  const frames: Frame[] = []
  const started = performance.now()
  return new Promise((resolve) => {
    const read = (now: number) => {
      frames.push(Object.fromEntries(names.map((name) => [name, sample(name)])))
      if (now - started < ms) requestAnimationFrame(read)
      else resolve(frames)
    }
    read(started)
  })
}
