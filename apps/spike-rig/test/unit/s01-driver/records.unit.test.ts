import {describe, expect, test} from 'vitest'
import {runS01Driver} from '../../../src/s01/driver/cli.js'
import {canonicalToolName} from '../../../src/s01/driver/records.js'
import {readUsage} from '../../../src/s01/driver/session.js'
import {claimsToKeep, summariseTurn} from '../../../src/s01/driver/summary.js'
import {capturedIo, silentIo} from '../../utils/s01-driver/io.js'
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
    ['a complete run', {}, 0, ''],
    ['a rebase record with no siteKey', {rebase: ({siteKey: _siteKey, ...rest}) => rest}, 3, 'siteKey'],
    ['a Variant with no turn-00 starting Spec', {startingSpec: false}, 3, 'turn-00/variant.napl is missing'],
    [
      'a tool name that is not canonical',
      {turn: (turn) => ({...turn, toolCalls: turn.toolCalls.map((call) => ({...call, name: 'Edit'}))})},
      3,
      'tool name Edit is not canonical',
    ],
    [
      'a turn record under another run id',
      {turn: (turn) => ({...turn, runId: '20261130T1300Z-other'})},
      3,
      'is not the run directory',
    ],
    ['a turn record under another pin', {turn: (turn) => ({...turn, pin: 'sonnet'})}, 3, 'is not the directory'],
    ['a turn record of another variant', {turn: (turn) => ({...turn, variantId: 'v9'})}, 3, 'is not the file'],
    ['a turn recorded twice', {extraTurns: (turn) => [{...turn, promptId: 'again'}]}, 3, 'turn 1 is recorded twice'],
    [
      'a bbc.com rebase whose capturePath names npr.org',
      {rebase: (rebase) => ({...rebase, capturePath: 'captures/npr.org/capture.json'})},
      3,
      'is not under captures/bbc.com/',
    ],
    [
      'a capturePath that climbs out of its Site',
      {rebase: (rebase) => ({...rebase, capturePath: 'captures/bbc.com/../npr.org/capture.json'})},
      3,
      'is not under captures/bbc.com/',
    ],
    [
      'an overlay path outside <pin>/<variantId>/',
      {rebase: (rebase) => ({...rebase, originalOverlayPath: '../v2/head/overlay.ts'})},
      3,
      'overlay path ../v2/head/overlay.ts is not under',
    ],
    [
      'an ok rebase whose regenerated overlay is missing',
      {rebase: (rebase) => ({...rebase, regeneratedOverlayPath: 'rebase/npr.org/overlay.ts'})},
      3,
      'is missing',
    ],
  ] satisfies [string, RunDirShape, number, string][])('%s exits %i', async ([, shape, exit, problem]) => {
    const captured = capturedIo()
    expect(await runS01Driver(['check', writeRunDir(shape)], captured.io)).toBe(exit)
    expect(captured.err()).toContain(problem)
  })

  test.for([
    ['no command', []],
    ['an unknown command', ['score', '/nowhere']],
    ['a missing run directory', ['check', '/nowhere/20261130T1200Z-0.27']],
    ['a second argument to check', ['check', import.meta.dirname, 'extra']],
  ] satisfies [string, string[]][])('%s is an error, exit 4', async ([, args]) => {
    expect(await runS01Driver(args, silentIo())).toBe(4)
  })
})

describe('a turn is kept only when its last preview is ok, and the commit carries the last checked claims (E4)', () => {
  const claim = (line: number) => ({
    promptLines: [line, line],
    file: 'src/overlay.ts',
    lines: [line, line],
    direction: 'prompt_to_code',
  })
  const preview = (output: unknown, ok = true) => ({
    rawName: 'mcp__conciv__overlay_preview',
    input: {attribution: []},
    output,
    ok,
  })
  const previewOk = preview({ok: true, overlayHash: 'a'.repeat(64)})
  const previewRejected = preview({ok: false, errors: [{path: 'overlay', message: 'bad'}]})
  const previewFailed = preview('the tool failed', false)
  const record = (line: number, outcome: string, attribution: unknown[] = [claim(line)]) => ({
    rawName: 'mcp__conciv__spec_record',
    input: {module: 'variant', attribution, summary: 'turn'},
    output: {outcome},
    ok: true,
  })
  test.for([
    ['one checked call', [previewOk, record(5, 'checked')], [claim(5)]],
    ['two checked calls', [previewOk, record(5, 'checked'), record(7, 'checked')], [claim(7)]],
    ['a refused call after the checked one', [previewOk, record(5, 'checked'), record(9, 'refused')], [claim(5)]],
    ['no checked call', [previewOk, record(5, 'refused')], undefined],
    ['a preview the check rejected and a checked call', [previewRejected, record(5, 'checked')], undefined],
    ['a preview call that failed and a checked call', [previewFailed, record(5, 'checked')], undefined],
    ['a rejected preview followed by an ok one', [previewRejected, previewOk, record(5, 'checked')], [claim(5)]],
    ['an ok preview followed by a rejected one', [previewOk, previewRejected, record(5, 'checked')], undefined],
    ['no preview', [record(5, 'checked')], undefined],
    ['no spec_record', [previewOk], undefined],
    [
      'a checked call whose claims fail the claims schema',
      [previewOk, record(5, 'checked', [{promptLines: [5, 5], file: 'src/overlay.ts'}])],
      undefined,
    ],
  ] as const)('%s', ([, calls, claims]) => {
    expect(claimsToKeep(summariseTurn(calls))).toEqual(claims)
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
