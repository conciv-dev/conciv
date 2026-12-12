const SAMPLES = 40
const PRECISION = 10_000

export type Easing = (element: Element) => string

export function themeEase(ease: 'power1-out' | 'power2-out' | 'power3-out' | 'power3-in-out'): Easing {
  return (element) => getComputedStyle(element).getPropertyValue(`--ease-${ease}`)
}

function backOutAt(overshoot: number, time: number): number {
  const rest = time - 1
  return 1 + (overshoot + 1) * rest ** 3 + overshoot * rest ** 2
}

export function backOut(overshoot: number): Easing {
  const stops = Array.from(
    {length: SAMPLES},
    (_, index) => Math.round(backOutAt(overshoot, index / (SAMPLES - 1)) * PRECISION) / PRECISION,
  )
  return () => `linear(${stops.join(', ')})`
}
