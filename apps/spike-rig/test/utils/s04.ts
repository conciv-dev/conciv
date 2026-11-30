import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {StepRecordSchema, type DiscardRecord, type StepRecord} from '../../src/s04/records.js'

export const BASE_PROMPT = [
  '---',
  'module: variant',
  'deps: []',
  'roots: [variant]',
  'targets: [typescript]',
  '---',
  '# Variant for fixture.test',
  '',
  'This variant restyles the page fixture.test. Its overlay is the file src/overlay.ts.',
  '',
].join('\n')

export const STORED_YAML = readFileSync(
  fileURLToPath(new URL('../../fixtures/s04/stored-attribution.yaml', import.meta.url)),
  'utf8',
)

export function step(overrides: Partial<StepRecord> = {}): StepRecord {
  return StepRecordSchema.parse({
    workspace: 1,
    step: 1,
    kind: 'insert',
    itemId: 'op-1',
    headBefore: 'a',
    headAfter: 'b',
    transition: 't',
    probe: {outcome: 'would-stage', listed: [], expected: [], matches: true},
    supplied: 'complete-map',
    suppliedEntries: 1,
    carriedByNapl: 0,
    droppedClaimProbe: null,
    outcomes: {check: 'would-stage', stage: 'staged', commit: 'success'},
    headMoved: true,
    tsc: {exitCode: 0, output: ''},
    sections: {total: 4, matching: 4, stray: 0, anchorCopies: 0},
    untouched: {total: 3, attributionOk: 3, blameOk: 3, mapped: 3},
    error: null,
    ms: 1,
    ...overrides,
  })
}

export function discard(overrides: Partial<DiscardRecord> = {}): DiscardRecord {
  return {
    workspace: 1,
    afterStep: 5,
    mutation: 'garbage-in-both',
    restoreExit: 0,
    restoreOutcome: 'plan',
    overlayEqualAfterRestore: true,
    promptEqualAfterRestore: false,
    fallbackUsed: true,
    fallbackSource: 'cat-file',
    promptEqualAfterFallback: true,
    headBlobEqualsRunnerBytes: true,
    byteEqual: true,
    headUnchanged: true,
    statusClean: true,
    error: null,
    ...overrides,
  }
}
