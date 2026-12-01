import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import type {SessionReplay} from '../../../src/x03/score.js'
import {amendment, eventId} from './amendments.js'

export const HAND_COMPUTED = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../fixtures/x03/kappa-hand-computed.json', import.meta.url)), 'utf8'),
)

export function expandMatrix(matrix: number[][]): {first: number[]; second: number[]} {
  const cells = matrix.flatMap((row, i) => row.flatMap((count, j) => Array.from({length: count}, () => [i + 1, j + 1])))
  return {first: cells.map((pair) => pair[0] ?? 0), second: cells.map((pair) => pair[1] ?? 0)}
}

export function powered(count: number) {
  return Array.from({length: count}, (_, index) =>
    amendment({session: `p${index}`, order: 0, sentence: `Sentence ${index}.`}),
  )
}

export function pairs(count: number, agreeing: number, high: number, low: number) {
  return Array.from({length: count}, (_, index) => ({
    eventId: eventId(`p${index}`, 0),
    first: index < agreeing ? high : low,
    second: index < agreeing ? high : low + 1,
  }))
}

export function replays(total: number, equal: number): SessionReplay[] {
  return Array.from({length: total}, (_, index) => ({
    sessionId: `s${index}`,
    headEqual: index < equal,
    specEqual: index < equal,
    handChecked: null,
  }))
}

export function poweredWithUnparseable(count: number, unparseable: number) {
  return Array.from({length: count}, (_, index) =>
    amendment({session: `p${index}`, order: 0, sentence: `Sentence ${index}.`, proposal: index >= unparseable}),
  )
}
