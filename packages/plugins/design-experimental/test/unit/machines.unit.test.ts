import {describe, expect, it} from 'vitest'
import {readdir, readFile} from 'node:fs/promises'
import type {SettledBy} from '../../src/model/code.js'
import type {ChosenStrategies} from '../../src/model/run.js'
import {reuseMachine} from '../../src/store/code-machine.js'
import type {MeasuredAgainst} from '../../src/model/checkout.js'
import {comparabilityMachine} from '../../src/store/checkout-machine.js'
import {chunkRenderIds, sentBytes} from '../../src/figma/render-chunks-machine.js'

describe('the machines', () => {
  it('keeps every machine free of effect and of services', async () => {
    const machineSources = async (root: URL) => {
      const folders = await readdir(root, {withFileTypes: true})
      const nested = folders
        .filter((entry) => entry.isDirectory())
        .map(async (entry) => {
          const folder = new URL(`${entry.name}/`, root)
          const files = (await readdir(folder)).filter((file) => file.endsWith('-machine.ts'))
          return Promise.all(files.map(async (file) => ({file, text: await readFile(new URL(file, folder), 'utf8')})))
        })
      return (await Promise.all(nested)).flat()
    }
    const sources = await machineSources(new URL('../../src/', import.meta.url))
    const importing = sources.filter(({text}) => text.includes("from 'effect'") || text.includes('../services/'))
    expect(importing).toEqual([])
  })
})

describe('whether a stored pairing may be served as the answer to a call made now', () => {
  const REVISION = '23'

  const UNDER: ChosenStrategies = {
    nearness: 'modal-centre-offset>normalized-gaussian-wasserstein',
    assignment: 'jonker-volgenant>minimum-weight-edge-cover',
    text: 'levels',
    structure: 'flat-assignment',
    naming: 'carried-spine',
  }

  const asked = (
    stored: SettledBy,
    running: SettledBy,
    strategies: {readonly stored: ChosenStrategies; readonly running: ChosenStrategies} = {
      stored: UNDER,
      running: UNDER,
    },
  ) => reuseMachine({revision: REVISION, stored, running, strategies})

  const SETTLED_BY: SettledBy = {version: '1.4.0', commit: 'cafe1', dirty: false, unread: null}

  const INSTALLED: SettledBy = {
    version: '1.4.0',
    commit: null,
    dirty: null,
    unread: 'no commit in the repository this plugin sits in names its own files',
  }

  it('serves what this code settled, re-pairs what another version or another commit settled, and serves a working copy that cannot vouch for itself while saying so', () => {
    expect(asked(SETTLED_BY, SETTLED_BY)).toEqual({state: 'current', version: '1.4.0'})
    expect(
      asked(INSTALLED, INSTALLED),
      'an installed copy has no checkout and nothing to be dirty, so its version is the whole of what names its code',
    ).toEqual({state: 'current', version: '1.4.0'})

    const released = asked({...SETTLED_BY, version: '1.3.0'}, SETTLED_BY)
    expect(released.state, 'the plugin that settled it is not the plugin running, which is what an install sees').toBe(
      'moved',
    )
    expect(released.state === 'moved' ? released.why : []).toEqual([
      `the pairing at revision ${REVISION} was settled by version 1.3.0 of this plugin and this call runs version 1.4.0`,
    ])

    const merged = asked({...SETTLED_BY, commit: 'beef2'}, SETTLED_BY)
    expect(
      merged.state,
      'a version stands still between commits, so in a checkout the commit that last touched this plugin is what moves',
    ).toBe('moved')

    const unnamed = asked({version: null, commit: null, dirty: null, unread: null}, SETTLED_BY)
    expect(unnamed.state, 'a run written before a run named its code names none, and re-pairing is what heals it').toBe(
      'moved',
    )

    const editing = asked({...SETTLED_BY, dirty: true}, {...SETTLED_BY, dirty: true})
    expect(
      editing.state,
      'a working copy proves neither that the code which settled the pairing is the code running nor that it is not, and refusing every reuse mid-edit would leave a person editing a page with no answer at all',
    ).toBe('unvouched')
    expect(editing.state === 'unvouched' ? editing.why.length : 0).toBe(2)
  })

  it('re-pairs what another strategy settled, naming every slot the two compositions differ at', () => {
    const otherAssignment = asked(SETTLED_BY, SETTLED_BY, {
      stored: UNDER,
      running: {...UNDER, assignment: 'greedy-nearest-first'},
    })
    expect(
      otherAssignment.state,
      'a pairing settled by one strategy is not the answer to a call made under another, however current the code that settled it is',
    ).toBe('settled-otherwise')
    expect(otherAssignment.state === 'settled-otherwise' ? otherAssignment.why : []).toEqual([
      `the pairing at revision ${REVISION} was settled by the assignment strategy jonker-volgenant>minimum-weight-edge-cover and this call runs greedy-nearest-first`,
    ])

    const otherTwo = asked(SETTLED_BY, SETTLED_BY, {
      stored: UNDER,
      running: {...UNDER, nearness: 'intersection-over-union', text: 'dice'},
    })
    expect(
      otherTwo.state === 'settled-otherwise' ? otherTwo.why.length : 0,
      'and it says so once per slot, because which slot moved is what a reader of the re-pair needs',
    ).toBe(2)

    const alsoMoved = asked({...SETTLED_BY, commit: 'beef2'}, SETTLED_BY, {
      stored: UNDER,
      running: {...UNDER, assignment: 'greedy-nearest-first'},
    })
    expect(
      alsoMoved.state,
      'code that moved is read first, because a pairing another commit settled cannot be attributed to its strategies either',
    ).toBe('moved')

    const editing = asked(
      {...SETTLED_BY, dirty: true},
      {...SETTLED_BY, dirty: true},
      {
        stored: UNDER,
        running: {...UNDER, assignment: 'greedy-nearest-first'},
      },
    )
    expect(
      editing.state,
      'and a strategy this call does not run is a certainty, so it is answered before the doubts a working copy raises',
    ).toBe('settled-otherwise')
  })
})

describe('what a comparison of two runs says about the difference between them', () => {
  const UNDER: ChosenStrategies = {
    nearness: 'modal-centre-offset>normalized-gaussian-wasserstein',
    assignment: 'jonker-volgenant>minimum-weight-edge-cover',
    text: 'levels',
    structure: 'flat-assignment',
    naming: 'carried-spine',
  }

  const MEASURED: MeasuredAgainst = {
    revision: '11',
    checkout: 'checkout-1',
    branch: 'main',
    head: 'head-1',
    dirty: false,
    treeUnread: null,
    strategies: UNDER,
    tolerances: 'tolerances-1',
    designHash: 'design-1',
    pageHash: 'page-1',
  }

  const other = (over: Partial<MeasuredAgainst>): MeasuredAgainst => ({...MEASURED, revision: '12', ...over})

  const asked = (over: Partial<MeasuredAgainst>) => comparabilityMachine({one: MEASURED, other: other(over)})

  it('reads a deliberate strategy difference as the contest it is, and refuses only what cannot be compared at all', () => {
    expect(
      asked({}),
      'two runs of one composition over one tree and one page differ in nothing, which is the comparison this answer was written for',
    ).toEqual({state: 'comparable', checkout: 'checkout-1', head: 'head-1'})

    const contested = asked({strategies: {...UNDER, assignment: 'greedy-nearest-first'}})
    expect(
      contested.state,
      'a run settled by another strategy over the same tree, design and page is the comparison someone asked for, not a pair of runs that cannot be compared',
    ).toBe('contested')
    expect(contested.state === 'contested' ? contested.differ : []).toEqual([
      'run 11 was settled by the assignment strategy jonker-volgenant>minimum-weight-edge-cover and run 12 by greedy-nearest-first',
    ])
    expect(
      contested.state === 'contested' ? {checkout: contested.checkout, head: contested.head} : null,
      'and it names the one tree both were measured against, because a contest is only a contest where that is shared',
    ).toEqual({checkout: 'checkout-1', head: 'head-1'})

    const alsoMoved = asked({strategies: {...UNDER, assignment: 'greedy-nearest-first'}, head: 'head-2'})
    expect(
      alsoMoved.state,
      'where the code moved too, no difference can be attributed to the strategies, so the answer refuses and says what moved',
    ).toBe('incomparable')
    expect(alsoMoved.state === 'incomparable' ? alsoMoved.why : []).toEqual([
      'run 11 was measured against head-1 and run 12 against head-2',
    ])

    expect(
      asked({tolerances: 'tolerances-2'}),
      'a difference in what the runs tolerated is not a strategy anyone chose between, and it is read as it always was',
    ).toEqual({
      state: 'incomparable',
      why: ['run 11 and run 12 were settled under different tolerances and band tests'],
    })

    const designMoved = asked({designHash: 'design-2'})
    expect(
      designMoved,
      'a design that moved under the same commit makes two runs answers about different subjects',
    ).toEqual({
      state: 'incomparable',
      why: ['run 11 was measured against the design at design-1 and run 12 against the design at design-2'],
    })
    expect(
      asked({pageHash: 'page-2', strategies: {...UNDER, nearness: 'intersection-over-union'}}),
      'and a page that moved refuses even where the strategies are the whole of what the caller changed',
    ).toEqual({
      state: 'incomparable',
      why: ['run 11 was measured against the page at page-1 and run 12 against the page at page-2'],
    })
  })
})

describe('how the design nodes of one render call are split across calls that fit', () => {
  const plain = (count: number, from = 0) =>
    Array.from({length: count}, (_, at) => `${String(2547 + at + from)}:${String(18000 + at + from)}`)

  const instance = (count: number) => plain(count).map((id) => `I${id};2570:1443;2425:4194`)

  const readBytes = (chunk: readonly string[]) => chunk.reduce((held, id) => held + sentBytes(id), 0)

  it('gives every id to exactly one call, keeps each call inside both bounds, and splits on whichever bound bites first', () => {
    const BYTES = 6922
    const COUNT = 60

    const split = chunkRenderIds({ids: plain(212), bytes: BYTES, count: COUNT})

    expect(
      split.map((chunk) => chunk.length),
      'a frame of 212 nodes goes out as four calls, the count bound biting before the byte bound',
    ).toEqual([60, 60, 60, 32])
    expect(
      split.flat(),
      'every id the batch asked for is in exactly one of those calls, in the order it was asked, so none is sent twice and none is dropped',
    ).toEqual(plain(212))
    expect(
      split.every((chunk) => chunk.length <= COUNT && readBytes(chunk) <= BYTES),
      'and no call breaks either bound',
    ).toBe(true)

    expect(
      chunkRenderIds({ids: plain(60), bytes: BYTES, count: COUNT}).length,
      'a batch that fits goes out as one call and is not split for the sake of splitting',
    ).toBe(1)

    const byBytes = chunkRenderIds({ids: instance(400), bytes: BYTES, count: Number.MAX_SAFE_INTEGER})

    expect(
      byBytes.length > 1 && byBytes.every((chunk) => readBytes(chunk) <= BYTES),
      'with the count bound out of the way the byte bound still splits, measured on the ids as they are sent',
    ).toBe(true)
    expect(
      chunkRenderIds({ids: instance(400), bytes: BYTES, count: Number.MAX_SAFE_INTEGER}).length >
        chunkRenderIds({ids: plain(400), bytes: BYTES, count: Number.MAX_SAFE_INTEGER}).length,
      'an instance sub-node id costs more bytes than a plain one, so the same count of them takes more calls, which an id-only bound could not see',
    ).toBe(true)

    const alone = chunkRenderIds({ids: ['a'.repeat(BYTES * 2)], bytes: BYTES, count: COUNT})

    expect(
      alone.map((chunk) => chunk.length),
      'and an id too long to fit a call of its own still goes out, in a call of its own, so what it answers is a fact about that one node and never a silence',
    ).toEqual([1])
  })
})
