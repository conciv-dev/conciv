import {mkdirSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {RebaseRecordSchema, TurnRecordSchema, type RebaseRecord, type TurnRecord} from '../../../src/s01/turn-log.js'
import {validTurnLogLines} from '../turn-log-fixtures.js'

export type RunDirShape = {
  turn?: (turn: TurnRecord) => unknown
  rebase?: (rebase: RebaseRecord & {siteKey: string}) => unknown
  startingSpec?: boolean
  extraTurns?: (turn: TurnRecord) => unknown[]
}

function fixtureTurn(): TurnRecord {
  return TurnRecordSchema.parse(validTurnLogLines['../../fixtures/s01-turn-log/valid/turn-kept.json'])
}

function fixtureRebase(): RebaseRecord {
  return RebaseRecordSchema.parse(validTurnLogLines['../../fixtures/s01-turn-log/valid/rebase-ok.json'])
}

export function writeRunDir(shape: RunDirShape = {}): string {
  const turn = fixtureTurn()
  const rebase = {...fixtureRebase(), siteKey: 'bbc.com', capturePath: 'captures/bbc.com/capture.json'}
  const runDir = join(tempDir('s01-check-'), turn.runId)
  const variantDir = join(runDir, turn.pin, turn.variantId)
  mkdirSync(join(variantDir, 'turn-00'), {recursive: true})
  if (shape.startingSpec !== false)
    writeFileSync(join(variantDir, 'turn-00', 'variant.napl'), '---\nmodule: variant\n---\n')
  for (const overlay of [rebase.originalOverlayPath, rebase.regeneratedOverlayPath]) {
    mkdirSync(dirname(join(variantDir, overlay)), {recursive: true})
    writeFileSync(join(variantDir, overlay), 'export const overlay = {v: 1, ops: []}\n')
  }
  const lines = [shape.turn?.(turn) ?? turn, ...(shape.extraTurns?.(turn) ?? []), shape.rebase?.(rebase) ?? rebase]
  writeFileSync(
    join(runDir, turn.pin, `${turn.variantId}.jsonl`),
    `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`,
  )
  return runDir
}
