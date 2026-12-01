import {describe, expect, test} from 'vitest'
import {decideExit, evaluatePredicates} from '../../../src/s02/evaluate.js'
import {analyseFrames, showsReplaced} from '../../../src/s02/frames.js'
import {buildProbes} from '../../../src/s02/probes.js'
import {median, percentile} from '../../../src/s02/stats.js'
import {extensionMainThreadMs, parseTrace, scriptCostFrom} from '../../../src/s02/trace.js'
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

describe('a navigation step counts as re-applied only when its probes show the replaced state', () => {
  test.for([
    {name: 'every probe replaced', states: ['b', 'y'], replaced: true},
    {name: 'every probe original', states: ['a', 'x'], replaced: false},
    {name: 'one probe still original', states: ['a', 'y'], replaced: false},
    {name: 'the other probe still original', states: ['b', 'x'], replaced: false},
    {name: 'targets missing from the page', states: [null, null], replaced: false},
    {name: 'no states read', states: [], replaced: false},
    {name: 'a probe at a third value beside a replaced probe', states: ['other', 'y'], replaced: true},
    {name: 'probes at third values only', states: ['other', 'else'], replaced: false},
  ])('$name', ({states, replaced}) => {
    expect(showsReplaced(states, REFERENCE)).toBe(replaced)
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
    expect([
      percentile(values.slice(0, 12), 0.95),
      percentile(values.slice(0, 10), 0.91),
      percentile([7], 0.95),
    ]).toEqual([12, 10, 7])
  })

  test.for([
    {name: 'an empty stream', text: '', events: null, scriptMs: null},
    {name: 'text that is not JSON', text: 'not json', events: null, scriptMs: null},
    {name: 'an object without trace events', text: '{"unrelated":1}', events: null, scriptMs: null},
    {name: 'an empty event list', text: '{"traceEvents":[]}', events: null, scriptMs: null},
    {name: 'an empty bare array', text: '[]', events: null, scriptMs: null},
    {name: 'an array of one empty event', text: '[{}]', events: null, scriptMs: null},
    {name: 'metadata events only', text: '{"traceEvents":[{"ph":"M"}]}', events: null, scriptMs: null},
    {name: 'a complete event without a duration', text: '[{"ph":"X","ts":1}]', events: null, scriptMs: null},
    {name: 'a complete event without a start', text: '[{"ph":"X","dur":2}]', events: null, scriptMs: null},
    {name: 'a duration on a begin event', text: '[{"ph":"B","ts":1,"dur":2}]', events: null, scriptMs: null},
    {name: 'a bare array of events', text: '[{"ph":"X","ts":1,"dur":2}]', events: 1, scriptMs: 0},
    {name: 'a trace object', text: '{"traceEvents":[{"ph":"X","ts":1,"dur":2},{"ph":"M"},7]}', events: 2, scriptMs: 0},
    {
      name: 'a trace with an extension script',
      text: '[{"ph":"X","ts":1000,"dur":5000,"args":{"data":{"url":"chrome-extension://a/c.js"}}}]',
      events: 1,
      scriptMs: 5,
    },
  ])('a trace read as $name is $events events or missing', ({text, events, scriptMs}) => {
    const parsed = parseTrace(text)
    const cost = scriptCostFrom(parsed)

    expect(parsed?.length ?? null).toBe(events)
    expect([cost.traceMissing, cost.scriptMs]).toEqual([events === null, scriptMs])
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
    expect(
      decideExit(evaluatePredicates(twentySites(() => ({loads: 1, appliedFrameLoads: 1, navigationLoads: 1})))),
    ).toBe('UNDECIDED')
  })
})

describe('a measurement that cannot support a predicate leaves it undecided with a named reason', () => {
  const sitesFrom = (first: number, last: number, shape: Partial<SiteShape>) => (index: number) =>
    index >= first && index <= last ? shape : {}
  const cadence = analyseFrames(framesFrom('oorrrr', 40), REFERENCE).medianFrameMs
  const five = {configuredLoads: 5, loads: 5, frameLoads: 5, appliedFrameLoads: 5, navigationLoads: 5}
  const fiveWith = (site: number, shape: Partial<SiteShape>) => (index: number) =>
    index === site ? {...five, ...shape} : five
  const none: string[] = []
  const U = 'UNDECIDED'
  const cases: {
    name: string
    change: (index: number) => Partial<SiteShape>
    sites?: number
    pass: unknown[]
    reasons: string[][]
  }[] = [
    {
      name: 'a complete clean run',
      change: () => ({}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'every load has an empty trace',
      change: () => ({traceMissingLoads: 20, scriptMs: 0}),
      pass: [U, true, true, true],
      reasons: [['trace-missing'], none, none, none],
    },
    {
      name: 'one load of one Site has an empty trace',
      change: sitesFrom(3, 3, {traceMissingLoads: 1}),
      pass: [U, true, true, true],
      reasons: [['trace-missing'], none, none, none],
    },
    {
      name: 'a navigation of one SPA Site has an empty trace',
      change: sitesFrom(15, 15, {navigationTraceMissingLoads: 1}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['trace-missing']],
    },
    {
      name: 'the overlay never applied during the performance loads',
      change: () => ({notAppliedLoads: 20, scriptMs: 0, addedMs: 0}),
      pass: [U, true, true, U],
      reasons: [['overlay-not-applied'], none, none, ['overlay-not-applied']],
    },
    {
      name: 'the overlay missed one load of one Site',
      change: sitesFrom(16, 16, {notAppliedLoads: 1}),
      pass: [U, true, true, U],
      reasons: [['overlay-not-applied'], none, none, ['overlay-not-applied']],
    },
    {
      name: 'one applied flicker load of twenty on every Site',
      change: () => ({appliedFrameLoads: 1, flickerMs: 0}),
      pass: [true, U, U, true],
      reasons: [none, ['sites-undecided'], ['short-sample'], none],
    },
    {
      name: '19 applied flicker loads on one Site',
      change: sitesFrom(0, 0, {appliedFrameLoads: 19}),
      pass: [true, true, U, true],
      reasons: [none, none, ['short-sample'], none],
    },
    {
      name: '19 performance loads on one Site',
      change: sitesFrom(4, 4, {loads: 19}),
      pass: [U, true, true, true],
      reasons: [['short-sample'], none, none, none],
    },
    {
      name: 'one navigation sample on one SPA Site and none on the others',
      change: (index) => (index === 15 ? {navigationLoads: 1} : index > 15 ? {navigationLoads: 0} : {}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['short-sample']],
    },
    {
      name: 'one SPA Site short of navigations while the pool is large',
      change: sitesFrom(19, 19, {navigationLoads: 19}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['short-sample']],
    },
    {
      name: 'a SPA Site with three navigation steps and one navigation per load',
      change: sitesFrom(17, 17, {navigationSteps: 3}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['short-sample']],
    },
    {
      name: 'a run of one load per Site (--cold 1 --warm 0)',
      change: () => ({loads: 1, appliedFrameLoads: 1, navigationLoads: 1, flickerMs: 0}),
      pass: [U, U, U, U],
      reasons: [['short-sample'], ['sites-undecided'], ['short-sample'], ['short-sample']],
    },
    {
      name: 'a witness sampling every 40 ms',
      change: () => ({frameIntervalMs: cadence}),
      pass: [true, U, U, true],
      reasons: [none, ['low-cadence'], ['low-cadence'], none],
    },
    {
      name: 'a witness sampling every 100 ms on every css-only Site',
      change: (index) => (index % 10 < 5 ? {frameIntervalMs: 100} : {}),
      pass: [true, U, U, true],
      reasons: [none, ['low-cadence'], ['low-cadence'], none],
    },
    {
      name: 'a witness sampling every 20 ms',
      change: () => ({frameIntervalMs: 20}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'a witness sampling every 20.1 ms on one css-only Site',
      change: sitesFrom(2, 2, {frameIntervalMs: 20.1}),
      pass: [true, U, U, true],
      reasons: [none, ['low-cadence'], ['low-cadence'], none],
    },
    {
      name: 'no sampling interval on one css-only Site',
      change: sitesFrom(2, 2, {frameIntervalMs: null}),
      pass: [true, U, U, true],
      reasons: [none, ['low-cadence'], ['low-cadence'], none],
    },
    {
      name: 'only the last applied load of one css-only Site sampled at 100 ms',
      change: sitesFrom(3, 3, {lowCadenceLoads: 1}),
      pass: [true, U, U, true],
      reasons: [none, ['low-cadence'], ['low-cadence'], none],
    },
    {
      name: 'only the last applied load of one dom Site sampled at 100 ms',
      change: sitesFrom(7, 7, {lowCadenceLoads: 1}),
      pass: [true, true, U, true],
      reasons: [none, none, ['low-cadence'], none],
    },
    {
      name: 'a slow-sampled load that never applied does not void the css-only share',
      change: sitesFrom(3, 3, {frameLoads: 21, appliedFrameLoads: 20, lowCadenceLoads: 1}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'the overlay never re-applied on any navigation step',
      change: () => ({navigationNotAppliedLoads: 20, reapplyMs: 0}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['overlay-not-applied']],
    },
    {
      name: 'the overlay missed the last navigation step of one SPA Site',
      change: sitesFrom(18, 18, {navigationNotAppliedLoads: 1}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['overlay-not-applied']],
    },
    {
      name: 'one voided Site and one failing Site',
      change: (index) =>
        index === 0 ? {slowScriptLoads: 20, slowScriptMs: 50} : index === 9 ? {traceMissingLoads: 1} : {},
      pass: [U, true, true, true],
      reasons: [['trace-missing', 'site-failed:site-0.test'], none, none, none],
    },
    {
      name: 'two failing flicker Sites beside a Site with too few applied loads',
      change: (index) =>
        index < 2 ? {slowFlickerLoads: 20, slowFlickerMs: 500} : index === 12 ? {appliedFrameLoads: 19} : {},
      pass: [true, true, U, true],
      reasons: [none, none, ['short-sample', 'site-failed:site-0.test', 'site-failed:site-1.test'], none],
    },
    {
      name: '19 Sites that would all pass',
      change: () => ({}),
      sites: 19,
      pass: [U, U, U, U],
      reasons: [['incomplete-run'], ['incomplete-run'], ['incomplete-run'], ['incomplete-run']],
    },
    {
      name: '21 Sites that would all pass',
      change: () => ({}),
      sites: 21,
      pass: [U, U, U, U],
      reasons: [['incomplete-run'], ['incomplete-run'], ['incomplete-run'], ['incomplete-run']],
    },
    {
      name: 'a --cold 3 --warm 2 run with every load applied',
      change: () => five,
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'a --cold 3 --warm 2 run with one unapplied load on a SPA Site',
      change: fiveWith(17, {notAppliedLoads: 1}),
      pass: [U, true, true, U],
      reasons: [['overlay-not-applied'], none, none, ['overlay-not-applied']],
    },
    {
      name: 'a --cold 3 --warm 2 run with one unapplied flicker load',
      change: fiveWith(2, {appliedFrameLoads: 4}),
      pass: [true, true, U, true],
      reasons: [none, none, ['short-sample'], none],
    },
    {
      name: 'a --cold 3 --warm 2 run with a Site of four performance loads',
      change: fiveWith(4, {loads: 4}),
      pass: [U, true, true, true],
      reasons: [['short-sample'], none, none, none],
    },
    {
      name: 'a --cold 3 --warm 2 run with a SPA Site of four navigation samples',
      change: fiveWith(16, {navigationLoads: 4}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['short-sample']],
    },
    {
      name: 'a --cold 15 --warm 15 run that measured twenty loads per Site',
      change: () => ({configuredLoads: 30}),
      pass: [U, U, U, U],
      reasons: [['short-sample'], ['sites-undecided'], ['short-sample'], ['short-sample']],
    },
    {
      name: 'a --cold 15 --warm 15 run with ten flicker loads that never applied',
      change: () => ({configuredLoads: 30, loads: 30, frameLoads: 30, appliedFrameLoads: 20, navigationLoads: 30}),
      pass: [true, U, U, true],
      reasons: [none, ['sites-undecided'], ['short-sample'], none],
    },
    {
      name: 'a run that measured no loads',
      change: () => ({configuredLoads: 0, loads: 0, frameLoads: 0, appliedFrameLoads: 0, navigationLoads: 0}),
      pass: [U, U, U, U],
      reasons: [['sites-undecided'], ['no-sites'], ['no-samples'], ['no-samples']],
    },
    {
      name: 'a navigation step failed on a SPA Site',
      change: sitesFrom(17, 17, {navigationFailures: ['step 0 did not run']}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['navigation-failed']],
    },
    {
      name: 'a SPA Site was contended',
      change: sitesFrom(15, 15, {status: {kind: 'UNDECIDED', reason: 'contention'}}),
      pass: [true, true, true, U],
      reasons: [none, none, none, ['sites-undecided']],
    },
    {
      name: 'one load in twenty over 16 ms on three Sites',
      change: sitesFrom(0, 2, {slowScriptLoads: 1}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'two loads in twenty over 16 ms on three Sites',
      change: sitesFrom(0, 2, {slowScriptLoads: 2}),
      pass: [false, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'one flicker load in twenty over 100 ms on three Sites',
      change: sitesFrom(0, 2, {slowFlickerLoads: 1}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'two flicker loads in twenty over 100 ms on three Sites',
      change: sitesFrom(0, 2, {slowFlickerLoads: 2}),
      pass: [true, true, false, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'one slow re-apply per SPA Site',
      change: sitesFrom(15, 19, {slowReapplyLoads: 1}),
      pass: [true, true, true, true],
      reasons: [none, none, none, none],
    },
    {
      name: 'two slow re-applies per SPA Site',
      change: sitesFrom(15, 19, {slowReapplyLoads: 2}),
      pass: [true, true, true, false],
      reasons: [none, none, none, none],
    },
    {
      name: 'a three Site pilot',
      change: () => ({}),
      sites: 3,
      pass: [U, U, U, U],
      reasons: [['incomplete-run'], ['incomplete-run'], ['incomplete-run'], ['incomplete-run']],
    },
  ]

  test.for(cases)('$name', ({change, sites, pass, reasons}) => {
    const all = twentySites(change)
    const predicates = evaluatePredicates(sites === 21 ? [...all, ...all.slice(0, 1)] : all.slice(0, sites ?? 20))
    expect([predicates.map((entry) => entry.pass), predicates.map((entry) => entry.reasons)]).toEqual([pass, reasons])
  })
})
