import {mountShell} from '../utils/mount-shell.js'
import {cleanup, screen} from '@solidjs/testing-library'
import {returningUser} from '../utils/returning-user.js'
import {recordResizeLoops} from '../utils/resize-loops.js'
import {describe, expect, onTestFinished, test} from 'vitest'
import userEvent, {type UserEvent} from '@testing-library/user-event'
import {userEvent as browserUserEvent, cdp, page} from 'vitest/browser'
import {
  type Frame,
  type FrameBox,
  type FrameSample,
  probesIn,
  recordFrames,
  recordReadings,
  recordSettling,
} from '../utils/frames.js'
import {
  boxOn,
  button,
  choosePlace,
  LEFT_TAB,
  letGo,
  PANEL,
  pointAway,
  pressAndMove,
  recordRulers,
  reload,
  SETTINGS,
} from '../utils/launcher-place.js'

describe.skipIf(!navigator.userAgent.includes('Chrome'))('moving between places', () => {
  const OPEN = 'Open conciv chat'
  const MINIMIZE = 'Minimize conciv chat'
  const TAB = 'Show conciv launcher'
  const HEIGHT_HANDLE = 'Resize chat height'
  const NAMES = [OPEN, MINIMIZE, PANEL.name, TAB]
  const SETTLING = {settleMs: 350, stillFrames: 6, mostMs: 1500}
  const RELOAD_MS = 1500
  const HOLD_MS = 100
  const SLOP = 2
  const PULL = 40
  const BREAK_PULL = 120
  const ALONG = 60
  const rubberAt = (distance: number) => (1 - 1 / ((0.55 * distance) / 80 + 1)) * 80
  const STRETCH = rubberAt(PULL)
  const FOOT = 54
  const PAGE_CONTRAST = 100
  const MASCOT = 52
  const TOP_FOOT_PAD = 60

  type Part = 'launcher' | 'panel' | 'tab'
  type Point = {x: number; y: number}
  type Edge = {
    edge: 'left' | 'right' | 'top' | 'bottom'
    corner: 'bottom-left' | 'bottom-right' | 'top-right'
    side: {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
    tab: FrameBox
    drawer: FrameBox
    header: Point
    away: Point
    pulled: FrameBox
    floating: FrameBox
    launcher: Point
    dockAt: Point
    dropTab: FrameBox
    foot: Point
    footOut: FrameBox
  }

  const PARTS: Part[] = ['launcher', 'panel', 'tab']
  const TRAVELLERS: Part[] = ['launcher', 'panel']
  const EDGES: Edge[] = [
    {
      edge: 'left',
      corner: 'bottom-left',
      side: {vertical: 'above', horizontal: 'left'},
      tab: LEFT_TAB,
      drawer: {left: 0, top: 0, width: 500, height: 800},
      header: {x: 200, y: 52},
      away: {x: 1, y: 0},
      pulled: {left: 120, top: 0, width: 500, height: 600},
      floating: {left: 16, top: 124, width: 500, height: 600},
      launcher: {x: 42, y: 758},
      dockAt: {x: 10, y: 400},
      dropTab: LEFT_TAB,
      foot: {x: 300, y: 780},
      footOut: {left: 394, top: 140, width: 500, height: 600},
    },
    {
      edge: 'right',
      corner: 'bottom-right',
      side: {vertical: 'above', horizontal: 'right'},
      tab: {left: 1262, top: 378, width: 18, height: 44},
      drawer: {left: 780, top: 0, width: 500, height: 800},
      header: {x: 980, y: 52},
      away: {x: -1, y: 0},
      pulled: {left: 660, top: 0, width: 500, height: 600},
      floating: {left: 764, top: 124, width: 500, height: 600},
      launcher: {x: 1238, y: 758},
      dockAt: {x: 1270, y: 400},
      dropTab: {left: 1262, top: 378, width: 18, height: 44},
      foot: {x: 1080, y: 780},
      footOut: {left: 486, top: 140, width: 500, height: 600},
    },
    {
      edge: 'top',
      corner: 'top-right',
      side: {vertical: 'below', horizontal: 'right'},
      tab: {left: 618, top: 0, width: 44, height: 18},
      drawer: {left: 0, top: 0, width: 1280, height: 400},
      header: {x: 200, y: 52},
      away: {x: 0, y: 1},
      pulled: {left: 0, top: 120, width: 500, height: 600},
      floating: {left: 764, top: 76, width: 500, height: 600},
      launcher: {x: 1238, y: 42},
      dockAt: {x: 1000, y: 10},
      dropTab: {left: 978, top: 0, width: 44, height: 18},
      foot: {x: 640, y: 370},
      footOut: {left: 166, top: 184, width: 500, height: 600},
    },
    {
      edge: 'bottom',
      corner: 'bottom-right',
      side: {vertical: 'above', horizontal: 'right'},
      tab: {left: 618, top: 782, width: 44, height: 18},
      drawer: {left: 0, top: 400, width: 1280, height: 400},
      header: {x: 200, y: 452},
      away: {x: 0, y: -1},
      pulled: {left: 0, top: 200, width: 500, height: 600},
      floating: {left: 764, top: 124, width: 500, height: 600},
      launcher: {x: 1238, y: 758},
      dockAt: {x: 1000, y: 790},
      dropTab: {left: 978, top: 782, width: 44, height: 18},
      foot: {x: 640, y: 780},
      footOut: {left: 166, top: 26, width: 500, height: 600},
    },
  ]

  function partIn(frame: Frame | undefined, part: Part): FrameSample | null {
    if (!frame) return null
    if (part === 'launcher') return frame[OPEN] ?? frame[MINIMIZE] ?? null
    return frame[part === 'panel' ? PANEL.name : TAB] ?? null
  }

  function isShown(sample: FrameSample | null): sample is FrameSample {
    return sample !== null && sample.shown && sample.box.width > 0 && sample.box.height > 0
  }

  function rounded(box: FrameBox): FrameBox {
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
    }
  }

  function spanning(a: FrameBox, b: FrameBox): FrameBox {
    const left = Math.min(a.left, b.left)
    const top = Math.min(a.top, b.top)
    const right = Math.max(a.left + a.width, b.left + b.width)
    const bottom = Math.max(a.top + a.height, b.top + b.height)
    return {left, top, width: right - left, height: bottom - top}
  }

  function seenInside(sample: FrameSample, span: FrameBox): boolean {
    const wide = {
      left: span.left - SLOP,
      top: span.top - SLOP,
      width: span.width + 2 * SLOP,
      height: span.height + 2 * SLOP,
    }
    return probesIn(sample.box).every(
      (probe, index) =>
        !sample.seen[index] ||
        (probe.x >= wide.left &&
          probe.y >= wide.top &&
          probe.x <= wide.left + wide.width &&
          probe.y <= wide.top + wide.height),
    )
  }

  function insideSpan(box: FrameBox, span: FrameBox): boolean {
    return (
      box.left >= span.left - SLOP &&
      box.top >= span.top - SLOP &&
      box.left + box.width <= span.left + span.width + SLOP &&
      box.top + box.height <= span.top + span.height + SLOP
    )
  }

  function moved(box: FrameBox, by: Point, distance: number): FrameBox {
    return {...box, left: box.left + by.x * distance, top: box.top + by.y * distance}
  }

  function centreIn(box: FrameBox): Point {
    return {x: box.left + box.width / 2, y: box.top + box.height / 2}
  }

  function centredAt(sample: FrameSample | null | undefined, box: FrameBox): boolean {
    if (!sample) return false
    const seen = centreIn(sample.box)
    const want = centreIn(box)
    return Math.abs(seen.x - want.x) <= 0.5 && Math.abs(seen.y - want.y) <= 0.5
  }

  function pointAt(from: Point, by: Point, distance: number): Point {
    return {x: from.x + by.x * distance, y: from.y + by.y * distance}
  }

  function screenAt(side: Edge, local: {along: number; across: number}): Point {
    const {drawer, away} = side
    const docked = {
      x: drawer.left + (away.x < 0 ? drawer.width - 1 : 0),
      y: drawer.top + (away.y < 0 ? drawer.height - 1 : 0),
    }
    return {
      x: Math.abs(away.x) * docked.x + Math.abs(away.y) * local.along + away.x * local.across,
      y: Math.abs(away.y) * docked.y + Math.abs(away.x) * local.along + away.y * local.across,
    }
  }

  function alongOn(side: Edge, point: Point): number {
    return Math.abs(side.away.y) * point.x + Math.abs(side.away.x) * point.y
  }

  function bandDepth(): number {
    const warp = screen.getByRole('dialog', PANEL).querySelector('feDisplacementMap')
    return warp instanceof SVGFEDisplacementMapElement ? warp.scale.baseVal / 2 : 0
  }

  async function pageShowsAt(points: Point[]): Promise<boolean[]> {
    const shot = await page.screenshot({save: false})
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob())
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context?.drawImage(image, 0, 0)
    const ratio = image.width / innerWidth
    return points.map((point) => {
      const [red = 0, green = 0] =
        context?.getImageData(Math.floor(point.x * ratio), Math.floor(point.y * ratio), 1, 1).data ?? []
      return red - green > PAGE_CONTRAST
    })
  }

  async function expectBand(side: Edge, along: number, depth: number): Promise<void> {
    const length = side.away.x ? side.drawer.height : side.drawer.width
    expect(Math.abs(bandDepth() - depth)).toBeLessThan(0.5)
    const points = [
      screenAt(side, {along, across: depth - SLOP}),
      screenAt(side, {along, across: depth + SLOP}),
      screenAt(side, {along: 0, across: SLOP}),
      screenAt(side, {along: length - 1, across: SLOP}),
    ]
    expect(await pageShowsAt(points)).toEqual([depth > SLOP, false, false, false])
  }

  function expectBreakaway(frames: Frame[], side: Edge, to: FrameBox): void {
    const leaving = frames.findIndex((frame) => !centredAt(partIn(frame, 'panel'), side.drawer))
    expect(leaving).toBeGreaterThan(0)
    expect(centredAt(partIn(frames[leaving], 'panel'), moved(side.drawer, side.away, STRETCH))).toBe(true)
    expectPath(frames.slice(leaving), 'panel', moved(side.drawer, side.away, STRETCH), to)
  }

  function footIn(drawer: FrameBox, edge: Edge['edge']): FrameBox {
    const pad = edge === 'top' ? TOP_FOOT_PAD : FOOT
    return {left: drawer.left, top: drawer.top + drawer.height - pad, width: drawer.width, height: FOOT}
  }

  function record(action: () => Promise<unknown>): Promise<Frame[]> {
    return recordSettling(NAMES, action, SETTLING)
  }

  function placeOutside(tab: FrameBox, edge: Edge['edge']): FrameBox {
    if (edge === 'left') return {...tab, left: -tab.width}
    if (edge === 'right') return {...tab, left: tab.left + tab.width}
    if (edge === 'top') return {...tab, top: -tab.height}
    return {...tab, top: tab.top + tab.height}
  }

  function expectTravel(frames: Frame[], part: Part, from: FrameBox, to: FrameBox): void {
    const shown = frames.map((frame) => partIn(frame, part)).filter(isShown)
    const span = spanning(from, to)
    expect(shown.filter((sample) => !seenInside(sample, span))).toEqual([])
    expect(new Set(shown.map((sample) => JSON.stringify(rounded(sample.box)))).size).toBeGreaterThan(3)
  }

  function expectSlide(frames: Frame[], part: Part, from: FrameBox, to: FrameBox): void {
    expectTravel(frames, part, from, to)
    const shown = frames.map((frame) => partIn(frame, part)).filter(isShown)
    expect(rounded(shown.at(-1)?.box ?? from)).toEqual(to)
  }

  function settledAt(frames: Frame[], part: Part): number {
    const states = frames.map((frame) => {
      const sample = partIn(frame, part)
      return sample ? JSON.stringify([sample.box, isShown(sample)]) : 'absent'
    })
    const last = states.at(-1)
    return states.reduce((found, state, index) => (state === last ? found : index + 1), 0)
  }

  function expectContentsKept(frames: Frame[], content: string): void {
    const sizes = frames.flatMap((frame) => {
      const box = isShown(partIn(frame, 'panel')) ? frame[content]?.box : undefined
      return box ? [`${Math.round(box.width)}x${Math.round(box.height)}`] : []
    })
    expect(sizes.length).toBeGreaterThan(3)
    expect(new Set(sizes)).toEqual(new Set(sizes.slice(0, 1)))
  }

  function expectTogether(frames: Frame[]): void {
    expect(Math.abs(settledAt(frames, 'panel') - settledAt(frames, 'tab'))).toBeLessThanOrEqual(1)
  }

  function expectMove(frames: Frame[]): void {
    const blank = frames.flatMap((frame, index) => (PARTS.some((part) => isShown(partIn(frame, part))) ? [] : [index]))
    expect(blank).toEqual([])
    TRAVELLERS.forEach((part) => {
      const first = partIn(frames.at(0), part)
      const last = partIn(frames.at(-1), part)
      if (!first || !last) return
      const span = spanning(first.box, last.box)
      const samples = frames.map((frame) => partIn(frame, part))
      expect(samples.filter(isShown).filter((sample) => !seenInside(sample, span))).toEqual([])
      if (!isShown(first) || !isShown(last)) return
      expect(samples.flatMap((sample, index) => (isShown(sample) ? [] : [index]))).toEqual([])
      if (insideSpan(first.box, last.box) && insideSpan(last.box, first.box)) return
      const boxes = new Set(samples.filter(isShown).map((sample) => JSON.stringify(rounded(sample.box))))
      expect(boxes.size).toBeGreaterThan(3)
    })
  }

  function expectPath(frames: Frame[], part: Part, from: FrameBox, to: FrameBox): void {
    expectMove(frames)
    const samples = frames.map((frame) => partIn(frame, part))
    expect(centredAt(samples.at(0), from)).toBe(true)
    expect(rounded(samples.at(-1)?.box ?? from)).toEqual(rounded(to))
    const span = spanning(from, to)
    expect(samples.filter(isShown).filter((sample) => !seenInside(sample, span))).toEqual([])
    expect(new Set(samples.filter(isShown).map((sample) => JSON.stringify(rounded(sample.box)))).size).toBeGreaterThan(
      3,
    )
  }

  function expectHeld(frames: Frame[], part: Part, box: FrameBox): void {
    const off = frames.map((frame) => partIn(frame, part)).filter((sample) => !centredAt(sample, box))
    expect(off).toEqual([])
  }

  function expectMascotKept(frames: Frame[]): void {
    const stretched = frames
      .map((frame) => partIn(frame, 'launcher'))
      .filter(isShown)
      .filter((sample) => Math.abs(sample.box.width - MASCOT) > 1 || Math.abs(sample.box.height - MASCOT) > 1)
    expect(stretched).toEqual([])
  }

  function expectEnd(frames: Frame[], part: Part, box: FrameBox): void {
    expectMove(frames)
    expect(rounded(partIn(frames.at(-1), part)?.box ?? {left: 0, top: 0, width: 0, height: 0})).toEqual(box)
  }

  function expectRulerTransition(samples: Awaited<ReturnType<typeof recordRulers>>, ticks: {from: number; to: number}) {
    const rulers = samples.map(([ruler]) => ruler ?? 0)
    expect([rulers.at(0), rulers.at(-1)]).toEqual([ticks.from, ticks.to])
    const between = rulers.filter(
      (length) => length > Math.min(ticks.from, ticks.to) && length < Math.max(ticks.from, ticks.to),
    )
    expect(between.length).toBeGreaterThan(1)
  }

  async function preferMotion(value: 'reduce' | 'no-preference'): Promise<void> {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches === (value === 'reduce')) return
    const delivered = new Promise((resolve) => reduced.addEventListener('change', resolve, {once: true}))
    await cdp().send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]})
    await delivered
  }

  async function withMotion(): Promise<UserEvent> {
    await page.viewport(1280, 800)
    document.documentElement.style.background = 'rgb(255, 0, 255)'
    onTestFinished(() => {
      document.documentElement.style.removeProperty('background')
    })
    onTestFinished(() => preferMotion('reduce'))
    await preferMotion('no-preference')
    return userEvent.setup()
  }

  async function mountDocked(side: Pick<Edge, 'edge' | 'corner' | 'side'>, at: {tab: number; entry: string}) {
    cleanup()
    const home = {kind: 'floating', spot: {kind: 'corner', corner: side.corner}, side: side.side}
    await mountShell({
      engine: returningUser({
        'panel-size': {width: 500, height: 600},
        'dock-width': {width: 500},
        'dock-height': {height: 400},
        magnetic: {on: false},
        'launcher-spot': {kind: 'docked', edge: side.edge, tab: at.tab, home},
      }),
      initialEntries: [at.entry],
      settings: SETTINGS,
    })
  }

  async function moveAround(user: UserEvent, side: Edge): Promise<void> {
    const loops = recordResizeLoops()
    await mountDocked(side, {tab: 50, entry: '/'})
    await expect.poll(async () => boxOn(await screen.findByRole('button', {name: TAB}))).toEqual(side.tab)
    const reloading = recordFrames(NAMES, RELOAD_MS)
    await reload(['/'])
    expectSlide(await reloading, 'tab', placeOutside(side.tab, side.edge), side.tab)
    const tab = await screen.findByRole('button', {name: TAB})
    const tabPulled = moved(side.tab, side.away, STRETCH)
    await pressAndMove(tab, pointAt(centreIn(side.tab), side.away, PULL))
    expectHeld(await recordFrames(NAMES, HOLD_MS), 'tab', tabPulled)
    expectPath(await record(letGo), 'tab', tabPulled, side.tab)
    expect(screen.queryByRole('dialog', PANEL)).not.toBeInTheDocument()

    await user.click(button(TAB))
    const edgeDrawer = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(edgeDrawer)).toEqual(side.drawer)
    const length = side.away.x ? 800 : 1280
    const slidDepth = (rubberAt(Math.hypot(PULL, ALONG)) * PULL) / Math.hypot(PULL, ALONG)
    for (const grip of [side.header, side.foot]) {
      const pulled = pointAt(grip, side.away, PULL)
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const target = document.elementFromPoint(grip.x, grip.y)
      await browserUserEvent.pointer([{coords: grip, keys: '[MouseLeft>]'}, {coords: pulled}])
      const holding = recordReadings(bandDepth, {ms: HOLD_MS})
      expectHeld(await recordFrames(NAMES, HOLD_MS), 'panel', side.drawer)
      expect((await holding).filter((depth) => Math.abs(depth - STRETCH) >= 0.5)).toEqual([])
      const along = alongOn(side, pulled)
      await expectBand(side, along, STRETCH)
      const step = along < length / 2 ? ALONG : -ALONG
      const slid = {x: pulled.x + Math.abs(side.away.y) * step, y: pulled.y + Math.abs(side.away.x) * step}
      await browserUserEvent.pointer([{coords: slid}])
      await expect.poll(bandDepth).toBeCloseTo(slidDepth, 1)
      await expectBand(side, along + step, slidDepth)
      const sprung = await record(letGo)
      await expect.poll(bandDepth).toBe(0)
      expectHeld(sprung, 'panel', side.drawer)
      expectMascotKept(sprung)
      expect(await pageShowsAt([screenAt(side, {along: along + step, across: 1})])).toEqual([false])
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      expect(document.elementFromPoint(grip.x, grip.y)).toBe(target)

      await browserUserEvent.pointer([{coords: grip, keys: '[MouseLeft>]'}, {coords: pulled}])
      const glide = await record(() => browserUserEvent.pointer([{coords: pointAt(grip, side.away, BREAK_PULL)}]))
      expectBreakaway(glide, side, grip === side.header ? side.pulled : side.footOut)
      expectMascotKept(glide)
      expect(bandDepth()).toBe(0)
      await browserUserEvent.keyboard('{Escape}')
      await expect.poll(() => boxOn(edgeDrawer)).toEqual(side.drawer)
      await letGo()
    }

    await choosePlace(user, 'Floating')
    await expect.poll(() => boxOn(edgeDrawer)).toEqual(side.floating)
    await user.click(button(MINIMIZE))
    await expect.element(edgeDrawer).not.toBeVisible()
    await browserUserEvent.pointer([{coords: side.launcher, keys: '[MouseLeft>]'}, {coords: side.dockAt}])
    const closedDock = await record(letGo)
    expectEnd(closedDock, 'tab', side.dropTab)
    expectSlide(closedDock, 'tab', placeOutside(side.dropTab, side.edge), side.dropTab)
    const dropped = partIn(closedDock.at(0), 'launcher')
    expect(isShown(dropped)).toBe(true)
    expectTravel(closedDock, 'launcher', dropped?.box ?? side.dropTab, side.dropTab)
    expect(isShown(partIn(closedDock.at(-1), 'launcher'))).toBe(false)
    await user.click(button(TAB))
    await expect.poll(() => boxOn(edgeDrawer)).toEqual(side.drawer)
    await choosePlace(user, 'Floating')
    await expect.poll(() => boxOn(edgeDrawer)).toEqual(side.floating)
    await browserUserEvent.pointer([{coords: side.launcher, keys: '[MouseLeft>]'}, {coords: side.dockAt}])
    const dock = await record(letGo)
    expectEnd(dock, 'panel', side.drawer)
    expect(insideSpan(partIn(dock.at(-1), 'launcher')?.box ?? side.drawer, footIn(side.drawer, side.edge))).toBe(true)
    expect(loops()).toEqual([])
  }

  test.for(EDGES)('every move at the $edge edge keeps its parts on their path', async (side) => {
    await moveAround(await withMotion(), side)
  })

  test('a bottom drawer closes into its tab with its contents kept whole and opens, its header carries it to the top and out to float, and it docks back, goes right and floats again', async () => {
    const user = await withMotion()
    const loops = recordResizeLoops()
    const bottomRight: Pick<Edge, 'edge' | 'corner' | 'side'> = {
      edge: 'bottom',
      corner: 'bottom-right',
      side: {vertical: 'above', horizontal: 'right'},
    }
    await mountDocked(bottomRight, {tab: (970 / 1220) * 100, entry: '/panel?open=true'})
    await expect
      .poll(async () => boxOn(await screen.findByRole('dialog', PANEL)))
      .toEqual({left: 0, top: 400, width: 1280, height: 400})

    const bottomBox = {left: 0, top: 400, width: 1280, height: 400}
    const topBox = {left: 0, top: 0, width: 1280, height: 400}
    const closing = await recordSettling([...NAMES, HEIGHT_HANDLE], () => user.click(button(MINIMIZE)), SETTLING)
    expectEnd(closing, 'tab', {left: 978, top: 782, width: 44, height: 18})
    expectTogether(closing)
    expectContentsKept(closing, HEIGHT_HANDLE)
    const opening = await record(() => user.click(button(TAB)))
    expectEnd(opening, 'panel', bottomBox)
    expectTogether(opening)
    expectTravel(opening, 'panel', {left: 978, top: 782, width: 44, height: 18}, bottomBox)

    const framed = screen.getByRole('dialog', PANEL)
    await browserUserEvent.pointer([{coords: {x: 200, y: 410}, keys: '[MouseLeft>]'}, {coords: {x: 640, y: 0}}])
    await expect.poll(() => boxOn(framed)).toEqual({left: 440, top: 0, width: 500, height: 600})
    expectEnd(await record(letGo), 'panel', topBox)
    expectEnd(await record(() => user.click(button(MINIMIZE))), 'tab', {left: 892, top: 0, width: 44, height: 18})
    expectEnd(await record(() => user.click(button(TAB))), 'panel', topBox)

    await browserUserEvent.pointer([{coords: {x: 200, y: 10}, keys: '[MouseLeft>]'}])
    const floatingBox = {left: 440, top: 100, width: 500, height: 600}
    expectEnd(await record(() => browserUserEvent.pointer([{coords: {x: 640, y: 110}}])), 'panel', floatingBox)
    await letGo()
    await expect.poll(() => boxOn(framed)).toEqual(floatingBox)
    await browserUserEvent.pointer([{coords: {x: 914, y: 734}, keys: '[MouseLeft>]'}, {coords: {x: 914, y: 800}}])
    expectEnd(await record(letGo), 'panel', bottomBox)
    expectEnd(await record(() => user.click(button(MINIMIZE))), 'tab', {left: 892, top: 782, width: 44, height: 18})

    await user.click(button(TAB))
    await expect.poll(() => boxOn(framed)).toEqual(bottomBox)
    const toRight = await record(() => choosePlace(user, 'Right'))
    expectEnd(toRight, 'panel', {left: 780, top: 0, width: 500, height: 800})
    expectMascotKept(toRight)
    const toFloating = await record(() => choosePlace(user, 'Floating'))
    expectEnd(toFloating, 'panel', floatingBox)
    expectMascotKept(toFloating)

    await browserUserEvent.pointer([{coords: {x: 914, y: 734}, keys: '[MouseLeft>]'}, {coords: {x: 500, y: 734}}])
    const unflipped = {...floatingBox, left: 26}
    await expect.poll(() => boxOn(framed)).toEqual(unflipped)
    const flipping = await record(() => browserUserEvent.pointer([{coords: {x: 466, y: 734}}]))
    expect(centredAt(partIn(flipping.at(0), 'panel'), unflipped)).toBe(true)
    expectSlide(flipping, 'panel', unflipped, {...floatingBox, left: 440})
    await browserUserEvent.keyboard('{Escape}')
    await letGo()
    await expect.poll(() => boxOn(framed)).toEqual(floatingBox)

    const widthHandle = screen.getByRole('separator', {name: 'Resize chat width'})
    const lighting = await recordRulers(framed, widthHandle, () => browserUserEvent.hover(widthHandle))
    expectRulerTransition(lighting, {from: 4, to: 8})
    const dimming = await recordRulers(framed, widthHandle, pointAway)
    expectRulerTransition(dimming, {from: 8, to: 4})
    expect(dimming.at(-1)).toEqual(lighting.at(0))
    expect(loops()).toEqual([])
  })
})
