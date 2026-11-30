import {readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {spawnCli} from '../../utils/x03/cli.js'
import {compareReplays, foldAmendments, replayOnFreshWorkspace} from '../../../src/x03/replay.js'
import {amendment, session} from '../../utils/x03/amendments.js'
import {replayEnv, ResultSchema} from '../../utils/x03/napl.js'

describe('replaying recorded amendments onto a fresh workspace', () => {
  test('the same recorded amendments give the same head, and a perturbed amendment gives another', async () => {
    const env = replayEnv()
    const recorded = session('s1')
    const first = await replayOnFreshWorkspace(env, 'one', recorded)
    const second = await replayOnFreshWorkspace(env, 'two', recorded.toReversed())
    expect(first.sentences).toEqual(['Hide the cookie banner.', 'Keep the footer links small.'])
    expect(second.head).toBe(first.head)
    expect(compareReplays(first, second)).toEqual({headEqual: true, specEqual: true})

    const reworded = recorded.map((entry) =>
      entry.order === 0 && entry.proposal !== null
        ? {...entry, proposal: {...entry.proposal, sentence: 'Hide the consent banner.'}}
        : entry,
    )
    const reeditied = recorded.map((entry) =>
      entry.order === 0 ? amendment({order: 0, sentence: 'Hide the cookie banner.', edit: '.a { gone: 1; }'}) : entry,
    )
    const reattributed = recorded.map((entry) =>
      entry.order === 0 && entry.proposal !== null
        ? {
            ...entry,
            proposal: {...entry.proposal, attribution: [{file: 'src/a.css', lines: [2, 3] as [number, number]}]},
          }
        : entry,
    )
    const dropped = recorded.filter((entry) => entry.order !== 2)
    for (const [label, perturbed] of [
      ['reworded', reworded],
      ['re-edited', reeditied],
      ['re-attributed', reattributed],
      ['dropped', dropped],
    ] as const) {
      const changed = await replayOnFreshWorkspace(env, label, perturbed)
      expect(changed.head, label).not.toBe(first.head)
    }
  })

  test('a session with no usable proposal replays to the seed head, and the two replays still compare equal', async () => {
    const env = replayEnv()
    const empty = [amendment({order: 0, sentence: 'unused', proposal: false})]
    const first = await replayOnFreshWorkspace(env, 'one', empty)
    const second = await replayOnFreshWorkspace(env, 'two', [])
    expect(first).toEqual(second)
    expect(first.sentences).toEqual([])
  })

  test.for<[string, string[], string[], boolean, boolean]>([
    ['the same sentences in another order', ['Hide it.', 'Make it big.'], ['Make it big.', 'Hide it.'], false, true],
    [
      'the same sentence with other case, spacing and punctuation',
      ['Hide  the   banner.'],
      ['hide the banner'],
      false,
      true,
    ],
    ['a different sentence', ['Hide the banner.'], ['Hide the footer.'], false, false],
    ['an extra sentence', ['Hide the banner.'], ['Hide the banner.', 'Make it big.'], false, false],
    ['identical heads and sentences', ['Hide the banner.'], ['Hide the banner.'], true, true],
  ])('compareReplays: %s', ([, left, right, sameHead, specEqual]) => {
    expect(compareReplays({head: 'h1', sentences: left}, {head: sameHead ? 'h1' : 'h2', sentences: right})).toEqual({
      headEqual: sameHead,
      specEqual,
    })
  })

  test('a supersede removes what it names and an identical sentence replaces its earlier copy', () => {
    const recorded = [
      amendment({order: 0, sentence: 'Hide the banner.'}),
      amendment({order: 1, sentence: 'Hide the banner.'}),
      amendment({order: 2, sentence: 'Make it big.'}),
      amendment({order: 3, sentence: 'Make it small.', decision: 'supersede', supersedes: ['EV-s1-2']}),
    ]
    expect(foldAmendments(recorded).map((entry) => entry.sentence)).toEqual(['Hide the banner.', 'Make it small.'])
  })

  test('the replay, packet and score commands run end to end and write a run that validate-run accepts', () => {
    const dir = tempDir('pipeline-')
    const reworded = session('s2', 2).map((entry) =>
      entry.order === 0 && entry.proposal !== null
        ? {...entry, proposal: {...entry.proposal, sentence: 'Remove the banner.'}}
        : entry,
    )
    const records = [...session('s1'), ...session('s1', 2), ...session('s2'), ...reworded]
    const amendments = join(dir, 'amendments.jsonl')
    writeFileSync(amendments, records.map((record) => `${JSON.stringify(record)}\n`).join(''))
    const replays = join(dir, 'replays.json')

    const replayed = spawnCli(['replay', '--amendments', amendments, '--root', join(dir, 'work'), '--out', replays])
    expect(replayed.code, replayed.err).toBe(0)
    expect(JSON.parse(readFileSync(replays, 'utf8'))).toEqual([
      {sessionId: 's1', headEqual: true, specEqual: true, handChecked: null},
      {sessionId: 's2', headEqual: false, specEqual: false, handChecked: null},
    ])

    const packeted = spawnCli(['packet', '--amendments', amendments, '--out-dir', join(dir, 'packets'), '--seed', 'x'])
    expect(packeted.code, packeted.err).toBe(0)
    expect(JSON.parse(packeted.out)).toEqual({items: 6})

    const scored = spawnCli([
      'score',
      '--amendments',
      amendments,
      '--replays',
      replays,
      '--runs-dir',
      join(dir, 'runs'),
    ])
    expect(scored.code, scored.err).toBe(0)
    expect(scored.out).toContain('validate-run ok')
    const [runName] = readdirSync(join(dir, 'runs'))
    const result = ResultSchema.parse(JSON.parse(readFileSync(join(dir, 'runs', runName ?? '', 'result.json'), 'utf8')))
    expect(result).toMatchObject({spike: 'X-03', stage: 'A', exit: 'UNDECIDED'})
    expect(result.predicates.map((entry) => entry.value)).toEqual([null, null, null])
    expect(result.notes).toContain('Fewer than 200 amendments')
  })
})
