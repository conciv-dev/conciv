const SAMPLES = 40
const PRECISION = 10_000

export const POWER1_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
export const POWER2_OUT = 'cubic-bezier(0.215, 0.61, 0.355, 1)'
export const POWER3_OUT = 'cubic-bezier(0.165, 0.84, 0.44, 1)'
export const POWER3_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)'

function backOutAt(overshoot: number, time: number): number {
  const rest = time - 1
  return 1 + (overshoot + 1) * rest ** 3 + overshoot * rest ** 2
}

export function backOut(overshoot: number): string {
  const stops = Array.from(
    {length: SAMPLES},
    (_, index) => Math.round(backOutAt(overshoot, index / (SAMPLES - 1)) * PRECISION) / PRECISION,
  )
  return `linear(${stops.join(', ')})`
}
