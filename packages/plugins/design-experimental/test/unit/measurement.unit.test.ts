import {z} from 'zod'
import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import {unestablishedAt} from '../../src/page/intervals.js'
import type {Declaration} from '../../src/model/declaration.js'
import {MEASURE_REPLY_CEILING} from '../../src/pairing/tolerances.js'
import {statedIntervals, wholeIntervals} from '../../src/page/reply.js'
import {
  MeasurementSchema,
  UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO,
  WholeCssomSchema,
  WholeDomSchema,
  type WholeReading,
} from '../../src/page/measurement.js'

describe('the whole shape a stated interval is read against', () => {
  const WHERE_A_DEFAULT_BELONGS =
    'a default on this field survives WholeDomSchema.partial(), so a later interval silent about it parses with the default present and the merge in wholeDom overwrites what an earlier interval stated: drop the default here and put the value in UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO, which seeds the merge only where nothing was stated before'

  const injectsAValue = (field: unknown): boolean =>
    field instanceof z.ZodDefault || field instanceof z.ZodPrefault || field instanceof z.ZodCatch

  const forcing = (shape: z.ZodRawShape): readonly string[] =>
    Object.entries(shape).flatMap(([name, field]) => (injectsAValue(field) ? [name] : []))

  it('declares no field that puts a value in when a row says nothing, because partial does not suppress one and the merge cannot tell such a value from a statement', () => {
    expect(forcing(WholeDomSchema.shape), WHERE_A_DEFAULT_BELONGS).toEqual([])
    expect(forcing(WholeCssomSchema.shape), WHERE_A_DEFAULT_BELONGS).toEqual([])
    expect(
      Object.keys(UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO).every((name) => name in WholeDomSchema.shape),
      'everything the merge seeds is a field of the whole shape, so the seed cannot drift away from it',
    ).toBe(true)
  })
})

describe('a sheet and a selector a reply says once', () => {
  const SHEET = 'a stylesheet this document adopted, number 0'

  const declared = (input: {readonly property: string; readonly selector: string}): Declaration => ({
    property: input.property,
    value: '4px',
    authored: '4px',
    specificity: [0, 1, 0],
    order: 7,
    sheet: SHEET,
    selector: input.selector,
  })

  const PAGE = declared({property: 'padding', selector: '.page'})

  const SAID_NOWHERE: Declaration = {
    property: 'display',
    value: 'flex',
    authored: 'flex',
    specificity: [0, 0, 0],
    order: 0,
  }

  const CARD = [
    declared({property: 'margin', selector: '.card, .card > *'}),
    declared({property: 'gap', selector: '.card, .card > *'}),
    SAID_NOWHERE,
  ]

  const reading = (width: number): WholeReading => ({
    width,
    interval: unestablishedAt(width),
    taken: {how: 'live'},
    dom: element({
      key: 'root',
      tag: 'body',
      box: {x: 0, y: 0, w: width, h: 40},
      text: null,
      children: [element({key: 'card', tag: 'div', box: {x: 0, y: 0, w: width, h: 20}, text: 'card', children: []})],
    }),
    cssom: [
      {key: 'root', fingerprint: null, declarations: [PAGE], properties: {}, container: null},
      {key: 'card', fingerprint: null, declarations: CARD, properties: {color: `rgb(${width} 0 0)`}, container: null},
    ],
    stamps: [],
    claims: [],
  })

  const readDeclarations = (intervals: readonly unknown[]): readonly (readonly Declaration[])[] => {
    const whole = wholeIntervals(MeasurementSchema.parse({measured: intervals, unserved: [], probes: 0}).measured)
    if (whole.read === 'unstated') throw new Error(whole.detail)
    return whole.readings.flatMap((one) => one.cssom.map((node) => node.declarations))
  }

  const OLDER = [
    {
      width: 375,
      interval: unestablishedAt(375),
      taken: {how: 'live'},
      root: 'root',
      dom: [
        {
          key: 'root',
          fingerprint: null,
          tag: 'body',
          box: {x: 0, y: 0, w: 375, h: 40},
          text: null,
          textBoxes: null,
          rendered: null,
          marks: [],
          role: null,
          label: null,
          children: [],
        },
      ],
      cssom: [{key: 'root', fingerprint: null, declarations: [PAGE], properties: {}, container: null}],
      gone: [],
      stamps: [],
      claims: [],
    },
  ]

  it('states each sheet and selector once as a place its declarations index, reads every value back as it was said, still reads a row stored before any place was said, and refuses a reply that indexes a place it never stated', () => {
    const said = MeasurementSchema.parse(
      statedIntervals({
        readings: [reading(375), reading(768)],
        refusals: [],
        probes: 2,
        instead: 375,
        budget: MEASURE_REPLY_CEILING.bytes,
      }),
    )
    expect(said.measured[0]?.places).toEqual([
      {sheet: SHEET, selector: '.page'},
      {sheet: SHEET, selector: '.card, .card > *'},
    ])
    expect(said.measured.slice(1).every((one) => one.places === undefined)).toBe(true)
    const stated = said.measured.flatMap((one) => one.cssom.flatMap((node) => node.declarations ?? []))
    expect(stated.every((one) => one.sheet === undefined && one.selector === undefined)).toBe(true)
    expect(stated.filter((one) => one.place !== undefined)).toHaveLength(3)
    expect(stated.filter((one) => one.place === undefined)).toEqual([SAID_NOWHERE])
    expect(readDeclarations(said.measured)).toEqual([[PAGE], CARD, [PAGE], CARD])
    expect(readDeclarations(OLDER)).toEqual([[PAGE]])
    const lost = OLDER.map((one) => ({
      ...one,
      cssom: [{...one.cssom[0], declarations: [{...PAGE, sheet: undefined, selector: undefined, place: 3}]}],
    }))
    const unread = wholeIntervals(MeasurementSchema.parse({measured: lost, unserved: [], probes: 0}).measured)
    expect(unread).toEqual({
      read: 'unstated',
      detail: 'the page sent a declaration whose place the reply never stated: root',
    })
  })
})
