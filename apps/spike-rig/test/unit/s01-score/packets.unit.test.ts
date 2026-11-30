import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {flat, makeRun, PIN_CHEAP, PIN_DEAR, RUN_ID} from '../../utils/s01-score/run-fixture.js'
import {PacketEntriesSchema, readPacket} from '../../utils/s01-score/rate.js'
import {score} from '../../utils/s01-score/score-run.js'

describe('the S-01 rater packets', () => {
  test('hold no pin, run or Variant, differ in order between raters, and keep the key with the analyst', async () => {
    const fixture = makeRun({
      pins: [PIN_CHEAP, PIN_DEAR],
      turn: (_pin, variantId, turnIndex) => (flat(variantId, turnIndex) === 5 ? {snapshot: 'same'} : {}),
    })
    await score(fixture, [PIN_CHEAP, PIN_DEAR])
    const packets = join(fixture.runDir, 'score', 'packets')
    const grep = (needle: string, dir: string) => spawnSync('grep', ['-rl', needle, dir], {encoding: 'utf8'}).status
    expect([PIN_CHEAP, PIN_DEAR, RUN_ID, 'model-'].map((needle) => grep(needle, packets))).toEqual([1, 1, 1, 1])
    expect([PIN_CHEAP, PIN_DEAR].map((needle) => grep(needle, join(fixture.runDir, 'score', 'analyst')))).toEqual([
      0, 0,
    ])

    const [first, second] = ['R1', 'R2'].map((rater) =>
      readPacket(fixture.runDir, rater).items.map((item) => item.itemId),
    )
    expect(first).toHaveLength(2 * 59 + 12)
    expect(first?.every((itemId) => /^[ce]-[0-9a-f]{12}$/.test(itemId))).toBe(true)
    expect(first?.toSorted()).toEqual(second?.toSorted())
    expect(first).not.toEqual(second)

    const entries = PacketEntriesSchema.parse(
      JSON.parse(readFileSync(join(packets, 'R1', 'packet.json'), 'utf8')),
    ).items
    const revising = entries.filter(
      (entry) => entry.prompt === 'Please change region 4 of the page in variant v1 as described',
    )
    expect(revising).toHaveLength(2)
    expect(revising[0]?.context).toEqual({
      label: 'earlier request',
      text: 'Please change region 2 of the page in variant v1 as described',
    })
    expect(revising[0]?.amendment?.before).toEqual([])
    expect(revising[0]?.amendment?.after).toEqual(['Sentence v1-t04 is here.'])
    expect(
      entries.filter((entry) => entry.prompt === 'Please change region 5 of the page in variant v1 as described'),
    ).toHaveLength(0)

    const refused = await score(makeRun({leak: PIN_CHEAP}))
    expect(refused.code).toBe(3)
    expect(refused.text).toContain(`holds ${PIN_CHEAP}`)
  })
})
