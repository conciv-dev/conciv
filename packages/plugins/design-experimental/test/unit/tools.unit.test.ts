import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import {statedIntervals} from '../../src/page/reply.js'
import {unestablishedAt} from '../../src/page/intervals.js'
import {narrowedToAPage} from '../../src/tools/narrowed.js'
import {PAST_THE_DEADLINE} from '../../src/pairing/governs.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'
import {narrowedReadToAPage} from '../../src/tools/narrowed-read.js'
import {freshlyRead, PAGE_REPLY_LIMIT} from '../../src/model/tree.js'
import {MEASURE_REPLY_CEILING} from '../../src/pairing/tolerances.js'
import {readTokenRows, TokenRowSchema} from '../../src/tools/tokens.js'
import {MeasurementSchema, type WholeReading} from '../../src/page/measurement.js'
import {
  CheckInputSchema,
  CheckOutputSchema,
  GetOutputSchema,
  MOST_ENTRIES,
  readWidths,
  RegionSchema,
  WHAT_THIS_ANSWER_MEASURES,
} from '../../src/tools/schemas.js'

describe('the page measurement reply', () => {
  it('fits the longest prefix that leaves room for every omitted width', () => {
    const reading = (width: number): WholeReading => ({
      width,
      interval: unestablishedAt(width),
      taken: {how: 'live'},
      dom: element({key: 'root', tag: 'body', box: {x: 0, y: 0, w: width, h: 20}, text: '測定', children: []}),
      cssom: [{key: 'root', fingerprint: null, declarations: [], properties: {}, container: null}],
      stamps: [],
      claims: [],
    })
    const refusal = {width: 360, instead: 375, reason: 'could not lay out'}
    const input = {readings: [375, 768, 1440].map(reading), refusals: [refusal, refusal], probes: 12, instead: 375}
    const reply = (budget: number) => MeasurementSchema.parse(statedIntervals({...input, budget}))
    const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length
    const full = reply(MEASURE_REPLY_CEILING.bytes)
    expect(full.measured).toHaveLength(3)
    expect(reply(bytes(full))).toEqual(full)
    const cut = (width: number) => ({width, instead: 375, reason: PAGE_REPLY_LIMIT})
    const two = {...full, measured: full.measured.slice(0, 2), unserved: [refusal, cut(1440)]}
    expect(reply(bytes(two))).toEqual(two)
    const overlap = {...refusal, width: 1440}
    expect(statedIntervals({...input, refusals: [refusal, overlap], budget: bytes(two)})).toEqual(two)
    const one = reply(bytes(two) - 1)
    expect(bytes(one)).toBeLessThan(bytes(two))
    expect(readWidths(one.measured, one.unserved)).toMatchObject({
      measured: [375],
      unserved: [refusal],
      transportCut: [cut(768), cut(1440)],
    })
    const none = {...full, measured: [], unserved: [refusal, cut(375), cut(768), cut(1440)]}
    expect(reply(bytes(none))).toEqual(none)
    expect(() => reply(bytes(none) - 1)).toThrow(RangeError)
  })
})

describe('the tool schemas', () => {
  it('takes a region that is a figma node and no other model, refuses a check with no region, answers partially with what is pending, refuses an answer that lists a design node pending although it measured a width and left none unserved, says which intervals it read even when it established none, states every hint its vocabulary could not express rather than dropping it, refuses an answer whose hint names the call that carried it, names the design every row of a pooled list belongs to, and reports an element several designs claim without picking one of them', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)
    const check = {page: null, region: {model: 'fom', key: '1:8'}}
    const metadata = '<frame id="1:8" width="390" height="600"/>'
    expect(CheckInputSchema.parse({...check, document: metadata}).document).toBe(metadata)
    expect(CheckInputSchema.safeParse({...check, document: [metadata, 42]}).success).toBe(false)

    const CHECKED_FRAME = {file: 'figma3-tagged-nodes', node: '100-1110'}
    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'not-yet',
      pairing: {read: 'unpaired', reason: 'no pairing names this region yet'},
      quality: null,
      measures: WHAT_THIS_ANSWER_MEASURES,
      behind: null,
      unsent: [],
      departures: [],
      outscored: [],
      tentative: [],
      lost: [],
      addressed: [],
      readings: [],
      unexplained: [],
      unexpressible: [],
      intervals: [],
      places: [],
      honoured: [],
      unpaired: [],
      ...readWidths([], []),
      pending: [
        {model: 'fom', key: '100-1114'},
        {model: 'fom', key: 'pixels:100-1110'},
      ],
      unreached: [],
      unread: [],
      served: [{...freshlyRead('the Figma REST API'), frame: CHECKED_FRAME}],
      pictures: {held: 'unread', reason: 'this answer kept no picture, so it names no folder'},
      pixels: {
        page: null,
        design: null,
        compared: null,
        differences: [],
        unattributed: [],
        pairs: [],
        sides: [],
        unweighed: [],
        unread: [{level: 'shot', at: null, reason: 'the page was never measured'}],
      },
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(true)
    expect(
      CheckOutputSchema.safeParse({...output, pixels: {...output.pixels, unread: []}}).success,
      'an answer that states no comparison and gives no reason is refused',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          compared: {
            region: {x: 0, y: 0, w: 8, h: 5},
            outside: {left: 'nothing'},
            scale: 1,
            differing: 3,
            unattributed: 0,
            text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
            artwork: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no artwork here', seen: []},
            subpixel: {read: 'still', reason: 'no displacement of half a pixel stops any of these pixels differing'},
          },
          unread: [],
        },
      }).success,
      'a comparison the answer states stands with neither picture kept, because keeping one is a side effect of comparing them',
    ).toBe(true)
    const compared = {
      region: {x: 0, y: 0, w: 8, h: 5},
      outside: {left: 'nothing'},
      scale: 1,
      differing: 3,
      unattributed: 0,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
      artwork: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no artwork here', seen: []},
      subpixel: {read: 'still', reason: 'no displacement of half a pixel stops any of these pixels differing'},
    }
    const pair = {
      level: 'shot',
      target: {model: 'dom', key: '1'},
      design: {model: 'fom', key: '0:3'},
      box: {x: 0, y: 0, w: 8, h: 5},
      cut: {
        sides: 'both',
        inPage: {x: 0, y: 0, w: 8, h: 5},
        inDesign: {x: 2, y: 0, w: 8, h: 5},
        grew: {grew: 'nothing', reason: 'the design states nothing at this node that paints outside its own box'},
      },
      pixels: 40,
      differing: 3,
      excluded: 0,
      registered: {put: 'measured', dx: 0, dy: 0, atZero: 12, atOffset: 12},
    }
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          compared,
          unread: [],
          pairs: [{...pair, pictures: {pictured: 'crops', page: 'a', design: 'b', difference: 'c', alike: false}}],
        },
      }).success,
      'a pair the pass read carries the three crops it cut there, each named by the digest the store keeps it under',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {...output.pixels, compared, unread: [], pairs: [pair]},
      }).success,
      'a pair that says nothing at all about its crops is refused, because a crop nobody took says so with its reason',
    ).toBe(false)
    const outside = {pixels: 320, rows: 40, columns: 0}
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          compared: {
            ...compared,
            outside: {
              left: 'out',
              page: {pixels: 0, rows: 0, columns: 0},
              design: outside,
              reason:
                'the two pictures were overlapped at the corner they share, so 40 rows of the design picture were weighed by nothing here',
            },
          },
          unread: [],
        },
      }).success,
      'a comparison of two pictures of unequal size states what fell outside it, on which side and in which direction, and why no count here weighs it',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          compared: {
            ...compared,
            outside: {left: 'out', page: {pixels: 0, rows: 0, columns: 0}, design: outside},
          },
          unread: [],
        },
      }).success,
      'a comparison that counts pixels outside itself and gives no reason for them is refused, because a figure of the overlap alone is untrue of the two pictures unless it says so',
    ).toBe(false)
    const side = {
      target: {model: 'dom', key: '1'},
      design: {model: 'fom', key: '0:3'},
      box: {x: 0, y: 0, w: 8, h: 5},
      grew: {grew: 'nothing', reason: 'the design states nothing at this node that paints outside its own box'},
      pictures: {
        pictured: 'sides',
        page: 'a',
        design: 'b',
        reason: 'the two pictures cover their frames at two scales',
      },
    }
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {...output.pixels, sides: [side]},
      }).success,
      'a side crop stands where no comparison was made, carrying the two pictures a reader opens and the reason there is no third',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {...output.pixels, compared, unread: [], sides: [side]},
      }).success,
      'an answer that states a comparison carries its pairs, so a side crop beside a comparison is refused rather than left to mean both',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        pixels: {
          ...output.pixels,
          differences: [
            {
              level: 'shot',
              target: {model: 'dom', key: '1'},
              design: {model: 'fom', key: '0:3'},
              box: {x: 0, y: 0, w: 8, h: 5},
              expectedByChance: 0,
            },
          ],
        },
      }).success,
      'a difference standing on a comparison the answer states no region for is refused',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({...output, measured: [1440]}).success,
      'an answer that measured a width and served every width it asked for still lists a design node pending, which is refused, because a node outstanding does follow from the widths where the pixel pass does not',
    ).toBe(false)
    expect(CheckOutputSchema.safeParse({...output, intervals: undefined}).success).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        intervals: [
          {
            design: {file: 'figma3-tagged-nodes', node: '0:1'},
            governs: {from: 360, to: 899},
            interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
            width: 600,
            hints: [],
            unexpressible: [],
            unevaluable: [{key: '0:3', reason: 'it states no auto-layout anywhere'}],
          },
        ],
      }).success,
    ).toBe(true)

    const said = {
      kind: 'gap',
      target: {model: 'dom', key: '4'},
      design: {model: 'fom', key: '100-1114'},
      refused: null,
      statedPx: null,
      reason:
        'the vocabulary cannot express what this gap hint names: amount an authored form carries no absolute length',
    }
    expect(
      CheckOutputSchema.safeParse({...output, unexpressible: [said]}).success,
      'an answer states the hint its vocabulary could not express, beside the hints it could',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse({...output, unexpressible: undefined}).success,
      'an answer that drops a hint without saying so is refused, because the field it would be stated in is required',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({...output, unexpressible: [{...said, reason: ''}]}).success,
      'a hint stated unexpressed says why, rather than going missing with no reason',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({...output, unexpressible: [{...said, amount: {utility: 'gap-[3px]'}}]}).success,
      'a hint stated unexpressed carries no amount, so it can never read as an observation',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        intervals: [
          {
            design: {file: 'figma3-tagged-nodes', node: '0:1'},
            governs: {from: 360, to: 899},
            interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
            width: 600,
            hints: [],
            unevaluable: [],
          },
        ],
      }).success,
      'an interval that could express nothing it read says so too',
    ).toBe(false)

    const unset = {
      kind: 'setup',
      need: 'page',
      run: 'build the region into the page before any pairing can exist',
    }
    const departure = {...unset, suspect: 'page'}
    expect(
      CheckOutputSchema.safeParse({...output, departures: [unset]}).success,
      'every departure names a suspect',
    ).toBe(false)
    expect(CheckOutputSchema.safeParse({...output, departures: [departure]}).success).toBe(true)
    expect(
      CheckOutputSchema.safeParse({...output, departures: [{...departure, run: 'design_check'}]}).success,
      'a hint whose one actionable field names the call that carried it is refused, because a reader who runs it reads the same answer back',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({
        ...output,
        intervals: [
          {
            design: {file: 'figma3-tagged-nodes', node: '0:1'},
            governs: {from: 360, to: 899},
            interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
            width: 600,
            hints: [{...unset, run: 'run design_check again'}],
            unexpressible: [],
            unevaluable: [],
          },
        ],
      }).success,
      'a hint carried at one width is read the same way, so it names no call of its own either',
    ).toBe(false)

    const FRAME = {file: 'figma3-tagged-nodes', node: '0:1'}
    const OTHER_FRAME = {file: 'figma3-other-document', node: '7:2'}
    const readAnswer = {
      design: FRAME,
      regions: [],
      unsent: [],
      unexpressible: [],
      intervals: [],
      places: [],
      accounted: [],
      declared: [],
      unpaired: [],
      overclaimed: [],
      pins: 0,
      ...readWidths([{width: 1440}], []),
      unanswered: [],
      pending: [],
      unreached: [],
      unread: [],
      served: [{...freshlyRead('the Figma REST API'), frame: FRAME}],
    }
    const cut = {
      width: 657,
      instead: 375,
      reason: 'the reading at this width did not fit in what one page reply may carry, so the page never sent it',
    }
    const refused = {width: 360, instead: null, reason: 'no frame governs this width'}
    const sample = readWidths([{width: 375}, {width: 1440}], [cut, refused])
    expect(sample).toEqual({
      measured: [375, 1440],
      sampling: expect.stringContaining('get and check select the same widths'),
      transportCut: [cut],
      unserved: [refused],
    })
    const sampled = GetOutputSchema.parse({...readAnswer, ...sample})
    expect(narrowedReadToAPage({answer: sampled, limit: 1})).toMatchObject({...sample, unanswered: []})
    expect(GetOutputSchema.safeParse({...sampled, unserved: [cut]}).success).toBe(false)
    expect(GetOutputSchema.safeParse({...sampled, sampling: undefined}).success).toBe(false)
    const frame = {design: sampled.design, governs: {from: 1440, to: null}}
    const missed = {
      ...frame,
      reason:
        'the page was not measured at every width this call asked for, so the pairing was read back over fewer readings than it asked for, and the widths are in unserved',
    }
    expect(GetOutputSchema.safeParse({...sampled, unanswered: [missed]}).success).toBe(false)
    const absent = {
      ...frame,
      reason: 'the page measured nothing in the band this frame governs, so there was no page side to pair it against',
    }
    expect(GetOutputSchema.safeParse({...sampled, measured: [375], unanswered: [absent]}).success).toBe(true)
    const timedOut = {...readAnswer, unanswered: [{...frame, reason: PAST_THE_DEADLINE}]}
    const width = {model: 'dom', key: 'width:1440'}
    expect(GetOutputSchema.safeParse({...timedOut, pending: [width]}).success).toBe(false)
    const nodes = [frame.design.node, '0:2'].map((key) => ({model: 'fom', key}))
    const late = GetOutputSchema.parse({...timedOut, pending: nodes})
    expect(narrowedReadToAPage({answer: late, limit: 1}).pending).toEqual(nodes)
    const checked = CheckOutputSchema.parse({...output, ...sample})
    expect(narrowedToAPage({answer: checked, limit: 1})).toMatchObject(sample)
    expect(CheckOutputSchema.safeParse({...checked, transportCut: [refused]}).success).toBe(false)
    expect(CheckOutputSchema.safeParse({...checked, sampling: undefined}).success).toBe(false)

    const readInterval = {
      design: {file: 'figma3-tagged-nodes', node: '0:1'},
      governs: {from: 360, to: 899},
      interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
      width: 600,
      unexpressible: [],
      unevaluable: [],
    }
    expect(
      GetOutputSchema.safeParse({...readAnswer, intervals: [{...readInterval, hints: [unset]}]}).success,
      'the reading answer carries the same hint on the same terms',
    ).toBe(true)
    expect(
      GetOutputSchema.safeParse({
        ...readAnswer,
        intervals: [{...readInterval, hints: [{...unset, run: 'design_get'}]}],
      }).success,
      'a hint the reading answer carries names no reading of its own either, which is the loop a reader fell into',
    ).toBe(false)

    const readAt = {
      design: {model: 'fom', key: '0:3'},
      stated: {model: 'fom', key: '0:3'},
      displaced: null,
      interval: {from: 360, to: 899, fromEdge: 'range', toEdge: 'declared'},
      widths: [600],
      hint: unset,
      says: {answered: 'absent', because: 'untargeted'},
      place: {placed: 'untargeted', reason: 'this finding names no page node at all'},
      pixels: {saw: 'nothing', pictures: {pictured: 'unread', reason: 'this run cut no crop at this node'}},
      pairing: {page: null, source: null},
      assets: {kept: 'none'},
    }
    const cause = {
      cause: {kind: 'setup', states: {}, answer: {answered: 'absent', because: 'untargeted'}},
      weighs: {weighed: 'none', reason: 'the pixel pass weighed no pixel at any pair this cause was read at'},
      seen: [readAt, readAt, readAt],
    }
    const page = narrowedToAPage({
      answer: CheckOutputSchema.parse({
        ...output,
        departures: [departure, departure, departure],
        readings: [cause, cause],
        lost: ['4', '5', '6'].map((key) => ({design: readAt.design, page: {model: 'dom', key}})),
        tentative: ['1', '2', '3'].map((key) => ({design: readAt.design, page: {model: 'dom', key}})),
        unexpressible: [said, said, said],
        unpaired: ['0:1', '0:2', '0:3', '0:4'].map((key) => ({model: 'fom', key})),
      }),
      limit: 2,
    })
    expect(
      {
        departures: page.departures.length,
        unexpressible: page.unexpressible.length,
        unpaired: page.unpaired.length,
        causes: page.readings.length,
        places: page.readings.map((held) => held.seen.length),
      },
      'a page of an answer holds limit entries of each list, and the queue is cut by whole causes in its own order rather than by taking a cause apart',
    ).toEqual({departures: 2, unexpressible: 2, unpaired: 2, causes: 1, places: [2]})
    expect(
      CheckOutputSchema.parse(page).unsent,
      'every list it cut says so, with what it holds, what it left and which route reaches the rest',
    ).toEqual([
      {field: 'departures', held: 2, left: 1, total: 3, reach: 'findings'},
      {field: 'tentative', held: 2, left: 1, total: 3, reach: 'limit'},
      {field: 'lost', held: 2, left: 1, total: 3, reach: 'limit'},
      {field: 'readings', held: 1, left: 1, total: 2, reach: 'findings'},
      {field: 'readings.seen', held: 2, left: 4, total: 6, reach: 'findings'},
      {field: 'unexpressible', held: 2, left: 1, total: 3, reach: 'limit'},
      {field: 'unpaired', held: 2, left: 2, total: 4, reach: 'limit'},
    ])
    expect(
      narrowedToAPage({
        answer: CheckOutputSchema.parse({
          ...output,
          addressed: Array.from({length: MOST_ENTRIES + 2}, () => ({
            design: {model: 'fom', key: '0:3'},
            address: {names: 'unread', node: {model: 'dom', key: '1'}},
          })),
        }),
        limit: 2,
      }).unsent,
      'a list longer than the highest limit this call takes is one no limit carries whole, and it says that rather than promising a route that runs out at the cap',
    ).toEqual([{field: 'addressed', held: 2, left: MOST_ENTRIES, total: MOST_ENTRIES + 2, reach: 'unreachable'}])
    expect(
      narrowedToAPage({answer: CheckOutputSchema.parse(output), limit: 2}).unsent,
      'an answer no list of which was cut names nothing unsent, so an empty unsent says it carries every list whole',
    ).toEqual([])
    const owed = (key: string, units: number) => ({
      frame: FRAME,
      key,
      parent: key === '0:1' ? null : '0:1',
      name: `Frame ${key}`,
      role: 'surface' as const,
      units,
      state: 'unmatched' as const,
      identity: 'unmatched' as const,
      at: [],
      covers: null,
    })
    const read = GetOutputSchema.parse({
      ...readAnswer,
      unpaired: [
        {model: 'fom', key: '0:2', frame: FRAME},
        {model: 'fom', key: '0:3', frame: OTHER_FRAME},
      ],
      accounted: [owed('0:1', 9), owed('0:2', 1), owed('0:3', 1), owed('0:4', 1), owed('0:5', 1), owed('0:6', 1)],
      measured: [360, 768, 1024, 1280, 1440],
      unread: [
        {
          how: 'uncarried',
          frame: FRAME,
          facts: ['tokens'],
          reason: 'this design source does not carry them',
          designSource: 'the Figma REST API',
          call: '/v1/files/:key/variables/local',
        },
      ],
    })
    const narrowed = narrowedReadToAPage({answer: read, limit: null})
    expect(GetOutputSchema.safeParse(narrowed).success, 'a narrowed answer is still an answer this tool may give').toBe(
      true,
    )
    expect(narrowed.accounted.length, 'a list longer than a page comes back a page long').toBe(4)
    expect(
      narrowed.unsent,
      'every list it cut says so, naming what it holds, what it left and that raising limit reaches the rest',
    ).toEqual([{field: 'accounted', held: 4, left: 2, reach: 'limit'}])
    expect(
      narrowed.accounted[0]?.units,
      'the inventory is cut from the bottom, so the region keeps the total of what the page owes',
    ).toBe(9)
    expect(
      {measured: narrowed.measured, unread: narrowed.unread, regions: narrowed.regions},
      'what the answer says about its own wholeness is never a page of itself',
    ).toEqual({measured: read.measured, unread: read.unread, regions: read.regions})
    expect(
      narrowedReadToAPage({answer: read, limit: 6}).unsent,
      'a limit every list fits inside leaves nothing to say',
    ).toEqual([])
    expect(
      new Set(read.unpaired.map((ref) => ref.frame.file)),
      'a list pooled over several designs carries the design each row belongs to, so a reader can tell which of them refused which node',
    ).toEqual(new Set([FRAME.file, OTHER_FRAME.file]))
    const claimant = (named: {file: string; node: string}, design: string) => ({frame: named, design, confidence: 0.9})
    const contest = {
      at: {model: 'dom', key: '/nav'},
      by: [claimant(FRAME, '0:2'), claimant(OTHER_FRAME, '7:3')],
      reason: 'two designs each seat a node of their own on this element',
    }
    expect(GetOutputSchema.safeParse({...readAnswer, overclaimed: [contest]}).success).toBe(true)
    expect(
      GetOutputSchema.safeParse({
        ...readAnswer,
        overclaimed: [{...contest, by: [claimant(FRAME, '0:2'), claimant(FRAME, '0:3')]}],
      }).success,
      'one design seating two of its own nodes on one element is a refusal of that design and no contest between designs, so an answer reporting it as one is refused',
    ).toBe(false)
    expect(
      GetOutputSchema.safeParse({...read, unread: read.unread.map((one) => ({...one, frame: undefined}))}).success,
      'a fact the design source could not read names the frame it was asked of, because one call reads several and a pooled reason says nothing about which of them wants its own calls',
    ).toBe(false)
    const corroborated = {says: 'corroborated', design: '0:2', node: '/nav', confidence: 0.9, margin: 0.5}
    expect(GetOutputSchema.safeParse({...readAnswer, declared: [{...corroborated, frame: FRAME}]}).success).toBe(true)
    expect(
      GetOutputSchema.safeParse({...readAnswer, declared: [{...corroborated, frame: null}]}).success,
      'a declaration read against a design names that design',
    ).toBe(false)
    expect(
      GetOutputSchema.safeParse({
        ...readAnswer,
        declared: [{says: 'absent', frame: FRAME, design: '0:2', node: '/nav', reason: 'it names nothing'}],
      }).success,
      'and absent names none, because absent is what no design of the call holds a node for',
    ).toBe(false)
    expect(
      narrowedReadToAPage({
        answer: GetOutputSchema.parse({...readAnswer, overclaimed: [contest, contest, contest]}),
        limit: 2,
      }).unsent,
      'the double claims are cut like any other list and say so',
    ).toEqual([{field: 'overclaimed', held: 2, left: 1, reach: 'limit'}])
    expect(
      narrowedReadToAPage({
        answer: GetOutputSchema.parse({
          ...readAnswer,
          unpaired: Array.from({length: MOST_ENTRIES + 2}, () => ({model: 'fom', key: '0:3', frame: FRAME})),
        }),
        limit: 2,
      }).unsent,
      'a list no limit this call takes carries whole says so, the way the checking answer does, rather than promising a route that runs out at the cap',
    ).toEqual([{field: 'unpaired', held: 2, left: MOST_ENTRIES, reach: 'unreachable'}])
  })
})

describe('what an answer that measured every width it asked for does and does not claim', () => {
  const THIN_FRAME = {file: 'figma3-desktop', node: '2547:18348'}

  const THIN_DESIGN_SOURCE = {
    how: 'uncarried',
    facts: ['text', 'fills', 'autoLayout'],
    reason: 'this design source does not carry them',
    designSource: 'the Figma desktop server',
    call: 'get_design_context',
  }

  const THE_PIXEL_PASS = {model: 'fom', key: 'pixels:2547:18348'}

  const measuredOverAThinDesignSource = {
    region: {model: 'fom', key: '2547:18348'},
    verdict: 'done',
    pairing: {read: 'stored', revision: '3', age: 0},
    quality: {
      comparison:
        'The design source is the Figma desktop server. Do not compare these counts or the score across design sources.',
      measures:
        'This is coverage and confidence, and it does not say whether a seat is on the element the design states.',
      score: 1,
      distance: 0,
      nodes: 1,
      seated: 1,
      kept: 1,
      localisation: 0,
      missed: 0,
      invented: 0,
      fit: 1,
      decided: 1,
    },
    measures: WHAT_THIS_ANSWER_MEASURES,
    behind: null,
    unsent: [],
    departures: [],
    outscored: [],
    tentative: [],
    lost: [],
    addressed: [],
    readings: [],
    unexplained: [],
    unexpressible: [],
    intervals: [],
    places: [],
    honoured: [],
    unpaired: [],
    ...readWidths([{width: 1440}], []),
    pending: [THE_PIXEL_PASS],
    unreached: [],
    unread: [THIN_DESIGN_SOURCE],
    served: [{...freshlyRead(THIN_DESIGN_SOURCE.designSource), frame: THIN_FRAME}],
    pictures: {held: 'unread', reason: 'this answer kept no picture, so it names no folder'},
    pixels: {
      page: null,
      design: null,
      compared: null,
      differences: [],
      unattributed: [],
      pairs: [],
      sides: [],
      unweighed: [],
      unread: [{level: 'shot', at: null, reason: 'the page was never measured'}],
    },
  }

  it('names the widths it measured beside the facts the design source never carried, because measuring every width and naming what went unread are two answers and neither stands for the other', () => {
    expect(
      CheckOutputSchema.safeParse(measuredOverAThinDesignSource).success,
      'an answer may measure every width it asked for and still name text, fills and autoLayout as unread',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse({
        ...measuredOverAThinDesignSource,
        pending: [THE_PIXEL_PASS, {model: 'fom', key: '2547:18349'}],
      }).success,
      'what measured beside an empty unserved does claim is that no design node is pending, and an answer that lists one over them is refused',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse({...measuredOverAThinDesignSource, unread: []}).success,
      'the same answer over a design source that carried everything is the same shape with nothing unread, so a reader tells them apart by unread and never by what was measured',
    ).toBe(true)
  })
})

describe('a check whose pixel pass has not landed', () => {
  const REGION = {model: 'fom', key: '2671:615'}

  const THE_PIXEL_PASS = {model: 'fom', key: 'pixels:2671:615'}

  const NEVER_COMPARED = {
    page: null,
    design: null,
    compared: null,
    differences: [],
    unattributed: [],
    pairs: [],
    sides: [],
    unweighed: [],
    unread: [
      {
        level: 'shot',
        at: REGION,
        reason: 'the Figma REST API: it did not export the node inside the budget this call gave it',
      },
    ],
  }

  const CROP = {x: 0, y: 0, w: 1024, h: 204}

  const COMPARED = {
    ...NEVER_COMPARED,
    page: 'a page picture of the region',
    design: 'a design export of the region',
    compared: {
      region: {x: 0, y: 0, w: 1024, h: 940},
      outside: {left: 'nothing'},
      scale: 1,
      differing: 85114,
      unattributed: 0,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
      artwork: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no artwork here', seen: []},
      subpixel: {
        read: 'displaced',
        accounted: 1082,
        by: {dx: 0, dy: 0.5},
        resampled: 'page',
        reason: 'these pixels stop differing once the picture of the page is resampled half a pixel down',
      },
    },
    unread: [],
    pairs: [
      {
        level: 'shot',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '2609:1046'},
        box: CROP,
        cut: {
          sides: 'both',
          inPage: CROP,
          inDesign: CROP,
          grew: {grew: 'nothing', reason: 'the design states nothing at this node that paints outside its own box'},
        },
        pixels: 208680,
        differing: 85114,
        excluded: 0,
        registered: {put: 'measured', dx: 5, dy: 1, atZero: 12, atOffset: 44},
        pictures: {pictured: 'crops', page: 'a', design: 'b', difference: 'c', alike: false},
      },
    ],
  }

  const answered = (pixels: {readonly compared: unknown}, pending: readonly unknown[]) => ({
    region: REGION,
    verdict: 'done',
    pairing: {read: 'stored', revision: '911', age: 8089},
    quality: null,
    measures: WHAT_THIS_ANSWER_MEASURES,
    behind: null,
    unsent: [],
    departures: [],
    outscored: [],
    tentative: [],
    lost: [],
    addressed: [],
    readings: [],
    unexplained: [],
    unexpressible: [],
    intervals: [],
    places: [],
    honoured: [],
    unpaired: [],
    ...readWidths([{width: 1440}], []),
    pending,
    unreached: [],
    unread: [],
    served: [{...freshlyRead('the Figma REST API'), frame: {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2671:615'}}],
    pictures:
      pixels.compared === null
        ? {held: 'unread', reason: 'this answer kept no picture, so it names no folder'}
        : {held: 'folder', folder: 'images', suffix: '.png'},
    pixels,
  })

  it('is refused while it reports no pair and no unexplained region as though it had looked, names that pass in pending instead, and drops the entry on the later call that did compare', () => {
    expect(
      CheckOutputSchema.safeParse(answered(NEVER_COMPARED, [])).success,
      'a verdict of done over a pass that compared nothing, with two empty counts and nothing outstanding, is the answer that says no region differed when none was weighed',
    ).toBe(false)
    expect(
      CheckOutputSchema.safeParse(answered(NEVER_COMPARED, [THE_PIXEL_PASS])).success,
      'the same answer stands once it names the pass in pending, over the measured width and the empty unserved that used to forbid every entry there',
    ).toBe(true)
    expect(
      CheckOutputSchema.safeParse(answered(COMPARED, [])).success,
      'the later identical call compared the region, so the pair it cut stands with nothing pending and the two answers are no longer read as one',
    ).toBe(true)
    expect(
      narrowedToAPage({answer: CheckOutputSchema.parse(answered(NEVER_COMPARED, [THE_PIXEL_PASS])), limit: 1}).pending,
      'the page narrowing cuts the lists a limit reaches and never the outstanding work, so the entry survives the cap the tool answers under',
    ).toEqual([THE_PIXEL_PASS])
  })
})

describe('the rows design_query answers from tokens', () => {
  const DECLARATION = {
    property: 'border-radius',
    value: 'calc(var(--radius) + 4px)',
    authored: 'calc(var(--radius) + 4px)',
    specificity: [0, 1, 0] as const,
    order: 7,
    sheet: 'http://localhost:3003/src/styles.css',
    selector: '.rounded-xl',
  }

  const DECLARES = {
    property: '--radius',
    value: '0.625rem',
    authored: '0.625rem',
    specificity: [0, 1, 0] as const,
    order: 1,
    sheet: 'http://localhost:3003/src/styles.css',
    selector: ':root',
  }

  const measured = (variables: Readonly<Record<string, string>> | undefined) => {
    const node = {
      key: '/S0QHjA/ApequQ',
      fingerprint: null,
      declarations: [DECLARES, DECLARATION],
      properties: {},
      container: null,
      variables,
    }
    return [
      {
        width: 1440,
        interval: {from: 1440, to: 1440, fromEdge: 'range' as const, toEdge: 'range' as const},
        taken: 'live' as const,
        cssom: {root: node, byKey: {[node.key]: node}},
        stamps: [],
      },
    ]
  }

  const UNREACHED = {
    facts: ['tokens'],
    designSource: 'the page',
    call: 'design-experimental.measure',
    how: 'unreadable',
    reason: 'the page was not read, so it names nothing here: the tab is no longer open',
  }

  it('answers what the page declares and what it uses as separate rows of one source, resolves each at the element the reading resolved it at, says that an element names a property the page does not have rather than leaving it out, and tells a reading that carried no values from a page that never had them', () => {
    const resolved = readTokenRows({measured: measured({'--radius': '0.625rem'})})
    const use = resolved.find((row) => row.kind === 'use')
    const declared = resolved.find((row) => row.kind === 'declared')

    expect(use).toMatchObject({
      source: 'page',
      token: '--radius',
      value: '0.625rem',
      unresolved: null,
      property: 'border-radius',
      declared: 'calc(var(--radius) + 4px)',
      selector: '.rounded-xl',
      width: 1440,
      taken: 'live',
    })
    expect(
      declared,
      'what the page declares is a row of its own, so counting what this page names takes no second tool and no harvest',
    ).toMatchObject({kind: 'declared', token: '--radius', value: '0.625rem', selector: ':root'})

    const missing = readTokenRows({measured: measured({})}).filter((row) => row.kind === 'use')
    expect(
      missing.map((row) => ({value: row.value, said: row.unresolved})),
      'an element that names a property the page does not have is a row saying so, which is the finding a token table would hide as agreement',
    ).toEqual([{value: null, said: expect.stringContaining('the page does not have it here')}])

    const uncarried = readTokenRows({measured: measured(undefined)}).filter((row) => row.kind === 'use')
    expect(
      uncarried.map((row) => row.unresolved),
      'a reading that carried no resolved values says that, which is a different fact from a page that never gave the property one',
    ).toEqual([expect.stringContaining('carries no resolved value')])

    expect(
      QueryOutputSchema.safeParse({results: resolved, total: resolved.length, next: null, unevaluable: [], unread: []})
        .success,
      'the rows ride in the same results the other froms answer in',
    ).toBe(true)
    expect(
      QueryOutputSchema.safeParse({results: [], total: 0, next: null, unevaluable: [], unread: [UNREACHED]}).success,
      'a page that could not be read answers no rows and names the design source that could not read it',
    ).toBe(true)
    expect(
      QueryOutputSchema.safeParse({results: [], total: 0, next: null, unread: []}).success,
      'an answer that states no count of the rows its predicate could not be evaluated against is refused, because a total nothing qualifies is not established',
    ).toBe(false)
    expect(TokenRowSchema.safeParse({...use, source: 'project'}).success, 'a row names a source this tool reads').toBe(
      false,
    )
  })
})
