import {describe, expect, test} from 'vitest'
import {decideExit, evaluatePredicates} from '../../../src/s02/evaluate.js'
import {analyseFrames} from '../../../src/s02/frames.js'
import {buildProbes} from '../../../src/s02/probes.js'
import {median, percentile} from '../../../src/s02/stats.js'
import {extensionMainThreadMs} from '../../../src/s02/trace.js'
import {REFERENCE, framesFrom} from '../../utils/s02/frames.js'
import {twentySites, type SiteShape} from '../../utils/s02/measurements.js'

describe('the frame recording is read as original-then-replaced frames', () => {
  test.for([
    {codes: 'pprrrr', applied: true, original: 0, flicker: 0},
    {codes: 'bbrrrr', applied: true, original: 0, flicker: 0},
    {codes: 'poorrr', applied: true, original: 2, flicker: 33.4},
    {codes: 'ommrrr', applied: true, original: 3, flicker: 50.1},
    {codes: 'rrooorr', applied: true, original: 3, flicker: 50.1},
    {codes: 'pzzrrr', applied: true, original: 0, flicker: 0},
    {codes: 'ooooo', applied: false, original: 0, flicker: 0},
  ])('frames $codes', ({codes, applied, original, flicker}) => {
    const analysis = analyseFrames(framesFrom(codes), REFERENCE)
    expect([analysis.applied, analysis.originalFrames, Number(analysis.flickerMs.toFixed(1))]).toEqual([
      applied,
      original,
      flicker,
    ])
    expect(analysis.medianFrameMs).toBeCloseTo(16.7, 5)
  })
})

describe('the instrument reads its inputs as defined', () => {
  test('percentiles are nearest rank and the median averages the middle pair', () => {
    const values = Array.from({length: 20}, (_value, index) => index + 1)
    expect([percentile(values, 0.95), percentile(values, 0.5), median(values), percentile([], 0.95)]).toEqual([
      19,
      10,
      10.5,
      null,
    ])
  })

  test('extension main-thread time is the merged length of extension script events only', () => {
    const script = (name: string, ts: number, dur: number, url: string) => ({
      ph: 'X',
      name,
      ts,
      dur,
      args: {data: {url}},
    })
    const extension = 'chrome-extension://abc/content.js'
    const events = [
      script('EvaluateScript', 0, 5000, extension),
      script('v8.compile', 100, 2000, extension),
      script('FunctionCall', 9000, 1000, extension),
      script('FunctionCall', 20000, 7000, 'http://site.test/app.js'),
      {ph: 'B', name: 'FunctionCall', ts: 30000, args: {data: {url: extension}}},
    ]
    expect(extensionMainThreadMs(events)).toBe(6)
  })

  test('probes cover every op kind and every declared css property, once each', () => {
    const target = {css: 'main p'}
    const probes = buildProbes({
      v: 1,
      css: '/* c */ h1, h2 { color: red; margin: 0 }\n@media (min-width: 1px) { p { color: blue } }\nh1 { color: green }',
      ops: [
        {id: 'a', kind: 'hide', target},
        {id: 'b', kind: 'setText', target, text: 't'},
        {id: 'c', kind: 'setAttr', target, name: 'title', value: 'v'},
        {id: 'd', kind: 'addClass', target, class: 'k'},
        {id: 'e', kind: 'removeClass', target, class: 'k'},
        {id: 'f', kind: 'setStyle', target, props: {color: 'red', width: '1px'}},
        {id: 'g', kind: 'insert', target, position: 'after', html: '<p>x</p>'},
        {id: 'h', kind: 'move', target: {css: 'li', nth: 2}, to: target, position: 'before'},
      ],
    })
    expect(probes.map((probe) => `${probe.selector}#${probe.nth}:${probe.check}`)).toEqual([
      'h1, h2#0:style:color',
      'h1, h2#0:style:margin',
      'h1#0:style:color',
      'main p#0:visible',
      'main p#0:text',
      'main p#0:attr:title',
      'main p#0:class',
      'main p#0:style:color',
      'main p#0:style:width',
      'main p#0:siblings',
      'li#2:position',
    ])
  })
})

describe('the four S-02 predicates are decided only when twenty Sites support them', () => {
  const failing = (count: number, shape: Partial<SiteShape>) => (index: number) => (index < count ? shape : {})
  const cases: {name: string; change: (index: number) => Partial<SiteShape>; sites?: number; pass: unknown[]}[] = [
    {name: 'all within budget', change: () => ({}), pass: [true, true, true, true]},
    {name: '2 of 20 over 16 ms', change: failing(2, {scriptMs: 17}), pass: [true, true, true, true]},
    {name: '3 of 20 over 16 ms', change: failing(3, {scriptMs: 17}), pass: [false, true, true, true]},
    {name: 'median added 17 ms fails the Site', change: failing(3, {addedMs: 17}), pass: [false, true, true, true]},
    {
      name: '2 over and 1 contended',
      change: (index) =>
        index < 2 ? {scriptMs: 17} : index === 2 ? {status: {kind: 'UNDECIDED', reason: 'contention'}} : {},
      pass: ['UNDECIDED', 'UNDECIDED', true, true],
    },
    {name: 'flicker p95 at 100 ms', change: failing(20, {flickerMs: 100}), pass: [true, true, true, true]},
    {name: 'flicker p95 over 100 ms on 3', change: failing(3, {flickerMs: 100.1}), pass: [true, true, false, true]},
    {
      name: 'replaced frames in exactly 5 % of loads',
      change: (index) => (index === 0 ? {badFrameLoads: 10} : {}),
      pass: [true, true, true, true],
    },
    {
      name: 'replaced frames in 5.5 % of loads',
      change: (index) => (index === 0 ? {badFrameLoads: 11} : {}),
      pass: [true, false, true, true],
    },
    {name: 're-apply p95 over 16 ms', change: () => ({reapplyMs: 16.5}), pass: [true, true, true, false]},
    {name: 'a 3 Site pilot', change: () => ({}), sites: 3, pass: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED', 'UNDECIDED']},
  ]

  test.for(cases)('$name', ({change, sites, pass}) => {
    const all = twentySites(change).slice(0, sites ?? 20)
    const predicates = evaluatePredicates(all)
    expect(predicates.map((entry) => entry.pass)).toEqual(pass)
  })

  test('a decided failure outranks an undecided predicate and nothing else passes', () => {
    const results = evaluatePredicates(twentySites(failing(3, {scriptMs: 17})))
    expect(decideExit(results)).toBe('fail')
    expect(decideExit(evaluatePredicates(twentySites().slice(0, 3)))).toBe('UNDECIDED')
    expect(decideExit(evaluatePredicates(twentySites()))).toBe('pass')
  })
})
