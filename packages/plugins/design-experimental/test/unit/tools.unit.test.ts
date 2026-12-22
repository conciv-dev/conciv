import {describe, expect, it} from 'vitest'
import {CheckInputSchema, CheckOutputSchema, RegionSchema} from '../../src/tools/schemas.js'

describe('the tool schemas', () => {
  it('takes a region that is a figma node and no other model, refuses a check with no region, answers partially with what is pending, refuses a complete answer that still lists pending work, says which intervals it read even when it established none, and states every hint its vocabulary could not express rather than dropping it', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)

    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'not-yet',
      hints: [],
      addressed: [],
      departures: [],
      unexpressible: [],
      intervals: [],
      places: [],
      honoured: [],
      unpaired: [],
      complete: false,
      pending: [{model: 'fom', key: '100-1114'}],
      unserved: [],
      unreached: [],
      unread: [],
      served: {door: 'the Figma REST API', read: 'fresh', age: 0},
      pictures: {held: 'unread', reason: 'this answer kept no picture, so it names no folder'},
      pixels: {
        page: null,
        design: null,
        compared: null,
        differences: [],
        unattributed: [],
        pairs: [],
        sides: [],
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
            outside: {page: 0, design: 0},
            scale: 1,
            differing: 3,
            text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
          },
          unread: [],
        },
      }).success,
      'a comparison the answer states stands with neither picture kept, because keeping one is a side effect of comparing them',
    ).toBe(true)
    const compared = {
      region: {x: 0, y: 0, w: 8, h: 5},
      outside: {page: 0, design: 0},
      scale: 1,
      differing: 3,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
    }
    const pair = {
      level: 'shot',
      target: {model: 'dom', key: '1'},
      design: {model: 'fom', key: '0:3'},
      box: {x: 0, y: 0, w: 8, h: 5},
      pixels: 40,
      differing: 3,
      excluded: 0,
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
    const side = {
      target: {model: 'dom', key: '1'},
      design: {model: 'fom', key: '0:3'},
      box: {x: 0, y: 0, w: 8, h: 5},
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
    expect(CheckOutputSchema.safeParse({...output, verdict: 'done', complete: true}).success).toBe(false)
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
  })
})
