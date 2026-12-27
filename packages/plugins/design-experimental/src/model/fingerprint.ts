import {readFingerprint, type Fingerprint} from './tree.js'

const LANES: readonly {readonly seed: number; readonly prime: number}[] = [
  {seed: 0x81_1c_9d_c5, prime: 0x01_00_01_93},
  {seed: 0xcb_f2_9c_e4, prime: 0x85_eb_ca_6b},
]

const RADIX = 36

const fold = (text: string, lane: {readonly seed: number; readonly prime: number}): number => {
  let folded = lane.seed
  for (let at = 0; at < text.length; at += 1) folded = Math.imul(folded ^ text.charCodeAt(at), lane.prime)
  return folded >>> 0
}

export const mintFingerprint = (content: unknown): Fingerprint => {
  const text = JSON.stringify(content)
  return readFingerprint(LANES.map((lane) => fold(text, lane).toString(RADIX)).join('.'))
}
