import type {WitnessFrame} from '../../../src/s02/probes.js'

export const REFERENCE = {original: ['a', 'x'], replaced: ['b', 'y']}

const STATES: Record<string, {blank: boolean; states: (string | null)[]}> = {
  o: {blank: false, states: ['a', 'x']},
  r: {blank: false, states: ['b', 'y']},
  m: {blank: false, states: ['a', 'y']},
  p: {blank: false, states: [null, null]},
  b: {blank: true, states: ['a', 'x']},
  z: {blank: false, states: ['other', 'y']},
}

export function framesFrom(codes: string, intervalMs = 16.7): WitnessFrame[] {
  return Array.from(codes, (code, index) => ({t: index * intervalMs, ...(STATES[code] ?? {blank: false, states: []})}))
}
