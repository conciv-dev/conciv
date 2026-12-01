import {describe, expect, test} from 'vitest'
import {
  anchorClaim,
  buildScript,
  renderOverlay,
  renderPrompt,
  truthClaims,
  type Amendment,
} from '../../src/s04/model.js'
import {applyAmendment, expectedAffirmations, nextOrder, sectionMatches} from '../../src/s04/runner.js'
import {acceptedFormRefusals, decideExit, scoreRun, summarise} from '../../src/s04/score.js'
import type {StepRecord} from '../../src/s04/records.js'
import {parseStoredAttribution} from '../../src/s04/stored-attribution.js'
import {BASE_PROMPT, discard, step, STORED_YAML} from '../utils/s04.js'

describe('the S-04 ground truth', () => {
  test('a script is deterministic and holds 30 amendments, 12 inserts, 9 rewrites and 9 deletions', () => {
    const script = buildScript(11, 30)
    expect(buildScript(11, 30)).toEqual(script)
    const kinds = script.amendments.map((amendment) => amendment.kind)
    expect(kinds.filter((kind) => kind === 'insert')).toHaveLength(12)
    expect(kinds.filter((kind) => kind === 'rewrite')).toHaveLength(9)
    expect(kinds.filter((kind) => kind === 'delete')).toHaveLength(9)
    expect(script.states.slice(3).every((items) => items.length >= 3)).toBe(true)
  })

  test('claims point at the rendered sentence and op lines, and an insert above shifts the later ones', () => {
    const items = buildScript(23, 4).states[3] ?? []
    const prompt = renderPrompt(BASE_PROMPT, items).split('\n')
    const overlay = renderOverlay(items).split('\n')
    const claims = truthClaims(BASE_PROMPT, items)
    expect(claims).toHaveLength(items.length)
    claims.forEach((claim, position) => {
      expect(prompt[claim.promptLine + 5]).toBe(items[position]?.sentence)
      expect(overlay[claim.firstLine - 1]).toBe(items[position]?.ops[0])
      expect(overlay[claim.lastLine - 1]).toBe(items[position]?.ops.at(-1))
    })
    const extra = {id: 'op-99', sentence: 'New one.', ops: ["    {id: 'op-99-1', kind: 'hide', target: {css: '.n'}},"]}
    const shifted = truthClaims(BASE_PROMPT, applyAmendment(items, {kind: 'insert', index: 0, item: extra}))
    expect(shifted[1]?.firstLine).toBe((claims[0]?.firstLine ?? 0) + 1)
    expect(anchorClaim(BASE_PROMPT)).toMatchObject({promptLine: 3, firstLine: 3, lastLine: 5})
  })

  test('a rewrite or delete expects its own record index to be listed, and a delete leaves an anchor behind', () => {
    const items = buildScript(37, 4).states[3] ?? []
    const order = items.map((item) => item.id)
    const live = {items, order}
    const rewrite: Amendment = {kind: 'rewrite', index: 2, item: items[2] ?? null}
    const remove: Amendment = {kind: 'delete', index: 1, item: null}
    expect(expectedAffirmations(live, rewrite)).toEqual([2])
    expect(expectedAffirmations(live, {kind: 'insert', index: 0, item: items[0] ?? null})).toEqual([])
    const afterDelete = nextOrder(live, remove, true, applyAmendment(items, remove))
    expect(afterDelete[1]).toBe('anchor')
    const afterItems = applyAmendment(items, remove)
    expect(
      expectedAffirmations({items: afterItems, order: afterDelete}, {kind: 'rewrite', index: 1, item: null}),
    ).toEqual([2])
    expect(nextOrder(live, remove, false, applyAmendment(items, remove))).toHaveLength(items.length - 1)
  })
})

describe('reading napl records and comparing them with the truth', () => {
  test('the stored attribution napl writes parses into prompt and code ranges', () => {
    expect(parseStoredAttribution(STORED_YAML)).toEqual([
      {promptStart: 5, promptEnd: 5, file: 'src/overlay.ts', firstLine: 6, lastLine: 6},
      {promptStart: 7, promptEnd: 7, file: 'src/overlay.ts', firstLine: 7, lastLine: 7},
      {promptStart: 9, promptEnd: 9, file: 'src/overlay.ts', firstLine: 8, lastLine: 8},
    ])
    expect(parseStoredAttribution('')).toEqual([])
    expect(parseStoredAttribution(STORED_YAML.replaceAll("'", '"'))).toHaveLength(3)
  })

  test('a shifted or wrong stored entry is a mismatch and a stray, so the comparison can fail', () => {
    const truth = [
      {itemId: 'op-1', promptLine: 5, firstLine: 6, lastLine: 6},
      {itemId: 'op-2', promptLine: 7, firstLine: 7, lastLine: 7},
    ]
    const anchor = {itemId: 'anchor', promptLine: 3, firstLine: 3, lastLine: 5}
    const stored = parseStoredAttribution(STORED_YAML)
    expect(sectionMatches(stored, truth, anchor)).toEqual({matching: [true, true], stray: 1, anchorCopies: 0})
    const moved = stored.map((entry) => ({...entry, firstLine: entry.firstLine + 1, lastLine: entry.lastLine + 1}))
    expect(sectionMatches(moved, truth, anchor).matching).toEqual([false, false])
    const withAnchor = [...stored, {promptStart: 3, promptEnd: 3, file: 'src/overlay.ts', firstLine: 3, lastLine: 5}]
    expect(sectionMatches(withAnchor, truth, anchor)).toMatchObject({stray: 1, anchorCopies: 1})
  })
})

describe('the S-04 predicates', () => {
  const steps = Array.from({length: 90}, () => step())
  const discards = Array.from({length: 10}, () => discard())

  test('a clean run passes all five predicates', () => {
    const predicates = scoreRun(steps, discards)
    expect(predicates.map((entry) => entry.pass)).toEqual([true, true, true, true, true])
    expect(decideExit(predicates)).toBe('pass')
  })

  test.for<[string, Partial<StepRecord>, number]>([
    ['a refusal of an accepted input form', {outcomes: {check: 'invalid-candidate', stage: null, commit: null}}, 0],
    [
      'a refusal of an accepted input form at stage',
      {outcomes: {check: 'would-stage', stage: 'mapping-integrity', commit: null}},
      0,
    ],
    [
      'a refusal of an accepted input form at commit',
      {outcomes: {check: 'would-stage', stage: 'staged', commit: 'invalid-candidate'}},
      0,
    ],
    [
      'a listing that does not match the expected records',
      {probe: {outcome: 'would-stage', listed: [1], expected: [2], matches: false}},
      0,
    ],
    ['an untouched op not mapped', {untouched: {total: 3, attributionOk: 3, blameOk: 3, mapped: 2}}, 1],
    ['sections far below 95 percent', {sections: {total: 400, matching: 0, stray: 0, anchorCopies: 0}}, 2],
    ['a failing type check', {tsc: {exitCode: 2, output: 'x'}}, 3],
    ['a step that errored', {error: 'napl add exit 20'}, 0],
  ])('%s fails its predicate', ([, override, index]) => {
    const predicates = scoreRun([step(override), ...steps.slice(1)], discards)
    expect(predicates[index]?.pass).toBe(false)
    expect(decideExit(predicates)).toBe('fail')
  })

  test('a refused dropped-claim probe is reported on its own and is not counted in P1, a refused accepted form is', () => {
    const probed = step({
      kind: 'delete',
      supplied: 'affirmations',
      droppedClaimProbe: {outcome: 'invalid-candidate', exitCode: 20},
    })
    const refusedForm = step({kind: 'delete', outcomes: {check: 'mapping-integrity', stage: null, commit: null}})
    expect(acceptedFormRefusals(probed)).toBe(0)
    expect(acceptedFormRefusals(refusedForm)).toBe(1)
    expect(scoreRun([probed, ...steps.slice(1)], discards)[0]).toMatchObject({value: 0, pass: true})
    expect(scoreRun([refusedForm, ...steps.slice(1)], discards)[0]).toMatchObject({value: 1, pass: false})
    expect(summarise([probed, ...steps.slice(1)], discards)).toMatchObject({
      droppedClaimProbeRun: 1,
      droppedClaimProbeRefused: 1,
      reanchoredDeletions: 1,
    })
  })

  test('a discard that is not byte-equal fails the fifth predicate, and a run with no sections is undecided', () => {
    expect(scoreRun(steps, [discard({byteEqual: false}), ...discards.slice(1)])[4]?.pass).toBe(false)
    const empty = scoreRun([], [])
    expect(empty[1]?.pass).toBe('UNDECIDED')
    expect(decideExit([empty[1] ?? {id: 'x', value: null, threshold: 1, pass: 'UNDECIDED'}])).toBe('UNDECIDED')
  })
})
