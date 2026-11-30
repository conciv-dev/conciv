import {describe, expect, test} from 'vitest'
import {runS01Driver} from '../../../src/s01/driver/cli.js'
import {canonicalToolName} from '../../../src/s01/driver/records.js'
import {readUsage} from '../../../src/s01/driver/session.js'
import {summariseTurn} from '../../../src/s01/driver/summary.js'
import {silentIo} from '../../utils/s01-driver/io.js'
import {writeRunDir, type RunDirShape} from '../../utils/s01-driver/run-dir.js'

describe('turn log tool names are canonical (S01-turn-log L5)', () => {
  test.for([
    ['spec_record', 'spec_record'],
    ['mcp__conciv__spec_record', 'spec_record'],
    ['mcp__conciv__spec_context', 'spec_context'],
    ['mcp__conciv__overlay_preview', 'overlay_preview'],
    ['page_query', 'page_query'],
    ['execute_typescript', 'other:execute_typescript'],
    ['Edit', 'other:Edit'],
    ['mcp__conciv__page_click', 'other:mcp__conciv__page_click'],
  ] as const)('%s is logged as %s', ([rawName, name]) => {
    expect(canonicalToolName(rawName)).toBe(name)
  })
})

describe('the driver check reads a run directory with the closed exit codes', () => {
  test.for([
    ['a complete run', {}, 0],
    ['a rebase record with no siteKey', {rebase: ({siteKey: _siteKey, ...rest}) => rest}, 3],
    ['a Variant with no turn-00 starting Spec', {startingSpec: false}, 3],
    [
      'a tool name that is not canonical',
      {turn: (turn) => ({...turn, toolCalls: turn.toolCalls.map((call) => ({...call, name: 'Edit'}))})},
      3,
    ],
    ['a turn record under another run id', {turn: (turn) => ({...turn, runId: '20261130T1300Z-other'})}, 3],
    [
      'a bbc.com rebase whose capturePath names npr.org',
      {rebase: (rebase) => ({...rebase, capturePath: 'captures/npr.org/capture.json'})},
      3,
    ],
    [
      'a capturePath that climbs out of its Site',
      {rebase: (rebase) => ({...rebase, capturePath: 'captures/bbc.com/../npr.org/capture.json'})},
      3,
    ],
    [
      'an overlay path outside <pin>/<variantId>/',
      {rebase: (rebase) => ({...rebase, originalOverlayPath: '../v2/head/overlay.ts'})},
      3,
    ],
    [
      'an ok rebase whose regenerated overlay is missing',
      {rebase: (rebase) => ({...rebase, regeneratedOverlayPath: 'rebase/npr.org/overlay.ts'})},
      3,
    ],
  ] satisfies [string, RunDirShape, number][])('%s exits %i', async ([, shape, exit]) => {
    expect(await runS01Driver(['check', writeRunDir(shape)], silentIo())).toBe(exit)
  })

  test.for([
    ['no command', []],
    ['an unknown command', ['score', '/nowhere']],
    ['a missing run directory', ['check', '/nowhere/20261130T1200Z-0.27']],
  ] satisfies [string, string[]][])('%s is an error, exit 4', async ([, args]) => {
    expect(await runS01Driver(args, silentIo())).toBe(4)
  })
})

describe('a Keep commit is attributed to the last checked spec_record input (Amendment g5, E4)', () => {
  const claim = (line: number) => ({
    promptLines: [line, line],
    file: 'src/overlay.ts',
    lines: [line, line],
    direction: 'prompt_to_code',
  })
  const record = (line: number, outcome: string) => ({
    rawName: 'mcp__conciv__spec_record',
    input: {module: 'variant', attribution: [claim(line)]},
    output: {outcome},
    ok: true,
  })
  test.for([
    ['one checked call', [record(5, 'checked')], [claim(5)]],
    ['two checked calls', [record(5, 'checked'), record(7, 'checked')], [claim(7)]],
    ['a refused call after the checked one', [record(5, 'checked'), record(9, 'refused')], [claim(5)]],
    ['no checked call', [record(5, 'refused')], undefined],
  ] as const)('%s', ([, calls, claims]) => {
    expect(summariseTurn(calls).keptClaims).toEqual(claims)
  })
})

describe('turn usage is the tokens the engine recorded for the turn', () => {
  const reported = {
    inputTokens: 1200,
    outputTokens: 340,
    cacheReadTokens: 800,
    cacheWriteTokens: 60,
    totalCostUsd: 0.01,
  }
  test.for([
    [
      'first report',
      null,
      reported,
      {inputTokens: 1200, outputTokens: 340, cacheReadTokens: 800, cacheWriteTokens: 60},
    ],
    ['no cache counts', null, {inputTokens: 9, outputTokens: 2}, {inputTokens: 9, outputTokens: 2}],
    ['nothing reported', null, null, {inputTokens: 0, outputTokens: 0}],
    ['the snapshot did not change', reported, reported, {inputTokens: 0, outputTokens: 0}],
  ] as const)('%s', ([, before, after, usage]) => {
    expect(readUsage(before, after)).toEqual(usage)
  })
})
