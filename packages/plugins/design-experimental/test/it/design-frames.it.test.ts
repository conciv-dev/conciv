import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {findingsAtIntervals} from '../../src/check/at-intervals.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {designErrors} from '../../src/errors/errors.js'
import {settleTarget, type SettledFrame} from '../../src/pairing/settle.js'
import {GET_DEADLINE} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {DesignSource} from '../../src/services/design-source.js'
import {Measurer} from '../../src/services/measurer.js'
import type {DesignRef, IntervalFindings, Region} from '../../src/tools/schemas.js'
import {CORPUS_TAB} from '../utils/corpus/measurer.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'

describe('a design target is a frame per width, so each interval is read against the frame that governs it', () => {
  const PROJECT = '/repo'

  const PAGE = {route: '/pricing-02', tab: CORPUS_TAB}

  const FILE = 'OeGlUQ32uOTCQS1uxqMzTL'

  const DESKTOP: DesignRef = {file: FILE, node: '2547:18355'}

  const MOBILE: DesignRef = {file: FILE, node: '2547:18354'}

  const DESKTOP_WIDTH = 1440

  const MOBILE_WIDTH = 375

  const BELOW_EVERY_FRAME = 360

  const DESKTOP_LINE = '2547:18356'

  const MOBILE_LINE = '2547:18357'

  const DESKTOP_SAYS = 'Pro plan'

  const MOBILE_SAYS = 'Pro tier'

  const DESKTOP_RENDERS = 'Pro plan for teams'

  const MOBILE_RENDERS = 'Pro tier for teams'

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const text = (content: string): FomNode['text'] => ({
    content,
    case: 'original',
    typography: {
      family: 'Inter',
      weight: 400,
      size: 16,
      lineHeight: 24,
      letterSpacing: 0,
      capHeight: 0,
      baseline: 0,
    },
  })

  const frameOfWidth = (said: {
    readonly node: string
    readonly line: string
    readonly width: number
    readonly says: string
  }): Tree<FomNode> => {
    const line: FomNode = {
      key: said.line,
      fingerprint: readFingerprint(`fp-${said.line}`),
      name: 'Plan name',
      kind: 'text',
      box: {x: 0, y: 0, w: said.width, h: 24},
      text: text(said.says),
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [],
    }
    const root: FomNode = {
      key: said.node,
      fingerprint: readFingerprint(`fp-${said.node}`),
      name: 'Pricing 02',
      kind: 'frame',
      box: {x: 0, y: 0, w: said.width, h: 24},
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: {axis: 'column', gap: 0, padding: null, align: 'start', justify: 'start', wrap: false, grow: false},
      reflow: null,
      sizing: {h: 'fill', v: 'hug'},
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [line],
    }
    return {root, byKey: {[root.key]: root, [line.key]: line}}
  }

  const FRAMES: Readonly<Record<string, Tree<FomNode>>> = {
    [DESKTOP.node]: frameOfWidth({
      node: DESKTOP.node,
      line: DESKTOP_LINE,
      width: DESKTOP_WIDTH,
      says: DESKTOP_SAYS,
    }),
    [MOBILE.node]: frameOfWidth({node: MOBILE.node, line: MOBILE_LINE, width: MOBILE_WIDTH, says: MOBILE_SAYS}),
  }

  const UNPASTED = 'this run reads the two kit frames the playground states, and nothing was pasted into it'

  const kitFrames: DesignSource = {
    read: (input) => {
      if ('pasted' in input) return Effect.die(UNPASTED)
      const held = FRAMES[input.ref.node]
      return held === undefined
        ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${input.ref.file} ${input.ref.node}`}))
        : Effect.succeed(held)
    },
    shoot: () => Effect.never,
  }

  const pageAtWidth = (said: {readonly width: number; readonly renders: string}): Tree<DomNode> => {
    const line: DomNode = {
      key: 'line',
      fingerprint: readFingerprint('fp-line'),
      tag: 'h2',
      box: {x: 0, y: 0, w: said.width, h: 24},
      text: said.renders,
      textBoxes: null,
      rendered: said.renders,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const root: DomNode = {
      key: 'body',
      fingerprint: readFingerprint('fp-body'),
      tag: 'body',
      box: {x: 0, y: 0, w: said.width, h: 24},
      text: null,
      textBoxes: null,
      rendered: said.renders,
      marks: [],
      role: null,
      label: null,
      children: [line],
    }
    return {root, byKey: {body: root, line}}
  }

  const styles = (): Tree<CssomNode> => {
    const root: CssomNode = {
      key: 'body',
      fingerprint: readFingerprint('fp-body-style'),
      declarations: [],
      properties: {},
      container: null,
    }
    const line: CssomNode = {
      key: 'line',
      fingerprint: readFingerprint('fp-line-style'),
      declarations: [],
      properties: {},
      container: null,
    }
    return {root, byKey: {body: root, line}}
  }

  const reading = (said: {
    readonly width: number
    readonly interval: WidthRun
    readonly renders: string
  }): Measured => ({
    width: said.width,
    interval: said.interval,
    taken: 'live',
    dom: pageAtWidth({width: said.width, renders: said.renders}),
    cssom: styles(),
    stamps: [],
  })

  const PROBED = 4

  const measuring = (readings: readonly Measured[]): Measurer => ({
    read: () =>
      Effect.succeed({value: readings, complete: true, pending: [], unserved: [], probes: PROBED, said: null}),
  })

  const settling = (input: {readonly readings: readonly Measured[]; readonly directory: string}) =>
    settleTarget({
      session: SessionId.make('ses_corpus'),
      designs: [DESKTOP, MOBILE],
      document: null,
      page: PAGE,
      region: null,
      widths: [DESKTOP_WIDTH, MOBILE_WIDTH],
      boundaries: [],
      deadline: GET_DEADLINE,
    }).pipe(
      Effect.provide(
        Layer.mergeAll(Layer.succeed(DesignSource)(kitFrames), Layer.succeed(Measurer)(measuring(input.readings))),
      ),
      Effect.provide(corpusSettleServices({project: PROJECT, directory: input.directory})),
      Effect.scoped,
      Effect.orDie,
    )

  const readFindings = (frame: SettledFrame): readonly IntervalFindings[] => {
    const region: Region = {model: 'fom', key: frame.design.node}
    return findingsAtIntervals({frame, dialect: DIALECT, resolver: ladderResolver, region})
  }

  const designKeys = (findings: readonly IntervalFindings[]): readonly string[] =>
    findings.flatMap((at) => at.hints.flatMap((hint) => ('design' in hint ? [hint.design.key] : [])))

  const DESKTOP_RUN: WidthRun = {from: 1440, to: 1920, fromEdge: 'declared', toEdge: 'range'}

  const MOBILE_RUN: WidthRun = {from: 375, to: 1439, fromEdge: 'range', toEdge: 'declared'}

  const NARROW_RUN: WidthRun = {from: 360, to: 374, fromEdge: 'range', toEdge: 'bisected'}

  it('governs the desktop width by the desktop frame and the narrower widths by the mobile frame, and reports each deviation at the frame that states that width and at no other', async () => {
    const settled = await Effect.runPromise(
      settling({
        directory: tempDir('design-frames-'),
        readings: [
          reading({width: DESKTOP_WIDTH, interval: DESKTOP_RUN, renders: DESKTOP_RENDERS}),
          reading({width: MOBILE_WIDTH, interval: MOBILE_RUN, renders: MOBILE_RENDERS}),
        ],
      }),
    )

    const [desktop, mobile] = settled.frames
    const [desktopSaid = [], mobileSaid = []] = settled.frames.map((frame) => readFindings(frame))
    const said = {desktop: desktopSaid, mobile: mobileSaid}

    expect(settled.frames.map((frame) => frame.design.node)).toEqual([DESKTOP.node, MOBILE.node])
    expect(desktop?.band).toEqual({from: DESKTOP_WIDTH, to: null})
    expect(mobile?.band).toEqual({from: MOBILE_WIDTH, to: DESKTOP_WIDTH - 1})
    expect(desktop?.readings.map((one) => one.width)).toEqual([DESKTOP_WIDTH])
    expect(mobile?.readings.map((one) => one.width)).toEqual([MOBILE_WIDTH])
    expect(said.desktop.map((at) => at.width)).toEqual([DESKTOP_WIDTH])
    expect(said.mobile.map((at) => at.width)).toEqual([MOBILE_WIDTH])
    expect(said.desktop.map((at) => at.design.node)).toEqual([DESKTOP.node])
    expect(said.mobile.map((at) => at.design.node)).toEqual([MOBILE.node])
    expect(said.desktop.map((at) => at.governs)).toEqual([{from: DESKTOP_WIDTH, to: null}])
    expect(designKeys(said.desktop)).toContain(DESKTOP_LINE)
    expect(designKeys(said.desktop)).not.toContain(MOBILE_LINE)
    expect(designKeys(said.mobile)).toContain(MOBILE_LINE)
    expect(designKeys(said.mobile)).not.toContain(DESKTOP_LINE)
    expect(settled.unserved).toEqual([])
  })

  it('says a width no frame is drawn at or below is unserved, names the widths the target does state, and judges it against neither frame', async () => {
    const settled = await Effect.runPromise(
      settling({
        directory: tempDir('design-frames-unserved-'),
        readings: [
          reading({width: BELOW_EVERY_FRAME, interval: NARROW_RUN, renders: MOBILE_RENDERS}),
          reading({width: MOBILE_WIDTH, interval: MOBILE_RUN, renders: MOBILE_RENDERS}),
          reading({width: DESKTOP_WIDTH, interval: DESKTOP_RUN, renders: DESKTOP_RENDERS}),
        ],
      }),
    )

    const governed = settled.frames.flatMap((frame) => frame.readings.map((one) => one.width))

    expect(settled.unserved).toEqual([
      {
        width: BELOW_EVERY_FRAME,
        instead: null,
        reason: expect.stringContaining('375px, 1440px'),
      },
    ])
    expect(settled.unserved[0]?.reason).toContain('no frame of this target is drawn at or below 360px')
    expect(governed).not.toContain(BELOW_EVERY_FRAME)
    expect(governed.toSorted((left, right) => left - right)).toEqual([MOBILE_WIDTH, DESKTOP_WIDTH])
    expect(settled.complete).toBe(false)
  })
})
