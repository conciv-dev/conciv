import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {scoreRun, type ScoreOutcome} from '../../../src/s01/score/run.js'
import {S01ResultSchema} from '../../../src/validate-run.js'
import {PIN_CHEAP, type RunFixture} from './run-fixture.js'

export type PinScoreFile = ReturnType<typeof S01ResultSchema.parse>

export function score(fixture: RunFixture, order: string[] = [PIN_CHEAP]): Promise<ScoreOutcome> {
  return scoreRun({
    runDir: fixture.runDir,
    cheapestFirst: order,
    corpusDir: fixture.corpusDir,
    sheetsDir: existsSync(fixture.sheetsDir) ? fixture.sheetsDir : undefined,
  })
}

export function readScore(fixture: RunFixture, pin: string = PIN_CHEAP): PinScoreFile {
  return S01ResultSchema.parse(JSON.parse(readFileSync(join(fixture.runDir, 'score', pin, 'score.json'), 'utf8')))
}

export function readPass(file: PinScoreFile, id: string): boolean | 'UNDECIDED' | undefined {
  return file.predicates.find((entry) => entry.id === id)?.pass
}

export function passes(file: PinScoreFile): (boolean | 'UNDECIDED')[] {
  return file.predicates.map((entry) => entry.pass)
}

export function writeManifest(fixture: RunFixture): void {
  writeFileSync(
    join(fixture.runDir, 'manifest.json'),
    JSON.stringify({
      v: 1,
      spike: 'S-01',
      sliceId: 'fixture',
      startedAt: '2026-12-06T10:00:00Z',
      endedAt: '2026-12-06T12:00:00Z',
      repoSha: 'abcdef1234567',
      node: 'v26.13.1',
      machine: {cpuModel: 'test cpu', cores: 4, memGb: 8},
      command: 'fixture',
    }),
  )
}

export function readReport(fixture: RunFixture): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(join(fixture.runDir, 'score', 'report.json'), 'utf8'))
  return typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {}
}
