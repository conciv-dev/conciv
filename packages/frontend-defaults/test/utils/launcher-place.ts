import {expect} from 'vitest'
import {cdp, userEvent as browserUserEvent} from 'vitest/browser'
import {cleanup, render, screen, within} from '@solidjs/testing-library'
import type {UserEvent} from '@testing-library/user-event'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {expectConnectionClosed, openConnection} from './connection-card.js'
import {recordSettling} from './frames.js'
import {mountShell} from './mount-shell.js'
import {returningUser} from './returning-user.js'

type Point = {x: number; y: number}

const HALF_PX = 0.5

export const SETTINGS: ConcivSettingsInit = {modal: {position: 'bottom-right'}}
export const PANEL = {name: 'conciv chat agent'}
export const DOCKED_LEFT = {
  kind: 'docked',
  edge: 'left',
  tab: 50,
  home: {
    kind: 'floating',
    spot: {kind: 'corner', corner: 'bottom-right'},
    side: {vertical: 'above', horizontal: 'right'},
  },
}
export const BOTTOM_LEFT = {
  kind: 'floating',
  spot: {kind: 'corner', corner: 'bottom-left'},
  side: {vertical: 'above', horizontal: 'left'},
}
export const LEFT_TAB = {left: 0, top: 378, width: 18, height: 44}
export const TOP_TAB = {left: 772, top: 0, width: 44, height: 18}

export function boxOn(element: Element) {
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
  const {left, top, width, height} = element.getBoundingClientRect()
  return {left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height)}
}

export async function closeByBorder(
  user: UserEvent,
  options: {panel: HTMLElement; border: string; drag?: Point},
): Promise<void> {
  const box = boxOn(options.panel)
  await browserUserEvent.dblClick(screen.getByRole('separator', {name: options.border}))
  await expect.element(options.panel).not.toBeVisible()
  await user.click(await screen.findByRole('button', {name: 'Show conciv launcher'}))
  await expect.poll(() => boxOn(options.panel)).toEqual(box)
  if (!options.drag) return
  render(hostPageLink)
  const from = centreOn(screen.getByRole('separator', {name: options.border}))
  const to = {x: from.x + options.drag.x, y: from.y + options.drag.y}
  await nativeMouse({type: 'mousePressed', at: from})
  for (let step = 1; step <= NATIVE_STEPS; step++)
    await nativeMouse({
      type: 'mouseMoved',
      at: {x: from.x + (options.drag.x * step) / NATIVE_STEPS, y: from.y + (options.drag.y * step) / NATIVE_STEPS},
    })
  await expect.element(options.panel).not.toBeVisible()
  await nativeMouse({type: 'mouseReleased', at: to})
  await expect.element(options.panel).not.toBeVisible()
  await user.click(await screen.findByRole('button', {name: 'Show conciv launcher'}))
  await expect.poll(() => boxOn(options.panel)).toEqual(box)
}

export async function dragBelowAndBack(options: {
  panel: HTMLElement
  border: string
  below: Point
  back: Point
}): Promise<void> {
  const separator = screen.getByRole('separator', {name: options.border})
  const from = centreOn(separator)
  await pressAndMove(separator, {x: from.x + options.below.x, y: from.y + options.below.y})
  await expect.element(options.panel).not.toBeVisible()
  await browserUserEvent.pointer([{coords: {x: from.x + options.back.x, y: from.y + options.back.y}}])
  await expect.element(options.panel).toBeVisible()
  await letGo()
}

const NATIVE_STEPS = 12

async function nativeMouse(options: {type: 'mousePressed' | 'mouseMoved' | 'mouseReleased'; at: Point}): Promise<void> {
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
  const frame = window.frameElement?.getBoundingClientRect() ?? {left: 0, top: 0, width: innerWidth}
  const scale = frame.width / innerWidth
  await cdp().send('Input.dispatchMouseEvent', {
    type: options.type,
    x: frame.left + options.at.x * scale,
    y: frame.top + options.at.y * scale,
    button: 'left',
    buttons: options.type === 'mouseReleased' ? 0 : 1,
    clickCount: options.type === 'mouseMoved' ? 0 : 1,
  })
}

function hostPageLink(): HTMLAnchorElement {
  const link = document.createElement('a')
  link.href = '#host'
  link.textContent = 'The host page link'
  Object.assign(link.style, {position: 'fixed', inset: '0'})
  return link
}

export function edgesOn(element: Element) {
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
  const {left, top, right, bottom} = element.getBoundingClientRect()
  return {left: Math.round(left), top: Math.round(top), right: Math.round(right), bottom: Math.round(bottom)}
}

export function centreOn(element: Element): Point {
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
  const {left, top, width, height} = element.getBoundingClientRect()
  return {x: Math.round(left + width / 2), y: Math.round(top + height / 2)}
}

export const button = (name: string) => screen.getByRole('button', {name})

const RULER_SETTLE_MS = 400

export function rulersBy(panel: Element, handle: Element): (number | null)[] {
  return [...(handle.getAttribute('data-axis') ?? '')].map((axis) => {
    const ruler = panel.querySelector(`[data-part=ruler][data-axis=${axis}]`)
    if (!ruler) return null
    const {width, height} = boxOn(ruler)
    return axis === 'n' || axis === 's' ? height : width
  })
}

export async function recordRulers(panel: Element, handle: Element, action: () => Promise<unknown>) {
  const samples: ReturnType<typeof rulersBy>[] = []
  const ended = {at: Number.POSITIVE_INFINITY}
  const frame = {id: 0}
  const sampled = new Promise<ReturnType<typeof rulersBy>[]>((resolve) => {
    const read = (now: number) => {
      samples.push(rulersBy(panel, handle))
      if (now - ended.at >= RULER_SETTLE_MS) resolve(samples)
      else frame.id = requestAnimationFrame(read)
    }
    read(performance.now())
  })
  try {
    await action()
  } catch (error) {
    cancelAnimationFrame(frame.id)
    throw error
  }
  ended.at = performance.now()
  return sampled
}

export async function mountCornered(size: {width: number; height: number}): Promise<HTMLElement> {
  cleanup()
  await mountShell({engine: returningUser({'panel-size': size, 'launcher-spot': BOTTOM_LEFT}), settings: SETTINGS})
  return screen.findByRole('dialog', PANEL)
}

export async function recordResize(action: () => Promise<unknown>) {
  const frames = await recordSettling([PANEL.name], action, {settleMs: 200, stillFrames: 4, mostMs: 4000})
  return frames.flatMap((frame) => {
    const box = frame[PANEL.name]?.box
    return box ? [{left: Math.round(box.left), top: Math.round(box.top), bottom: Math.round(box.top + box.height)}] : []
  })
}

function edgeLabel(tab: HTMLElement): {label: Element; signal: Element; text: Element} {
  const text = within(tab).getByText('needs you')
  const label = text.closest('[aria-hidden=true]')
  const signal = label?.firstElementChild
  if (!label || !signal) throw new Error(`no label with a signal in ${tab.getAttribute('aria-label')}`)
  return {label, signal, text}
}

export async function expectOpticalLabel(tab: HTMLElement): Promise<void> {
  await browserUserEvent.hover(tab)
  await expect
    .poll(() => {
      const parts = edgeLabel(tab)
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const label = parts.label.getBoundingClientRect()
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const signal = parts.signal.getBoundingClientRect()
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const text = parts.text.getBoundingClientRect()
      return {
        glyphAtStart: Math.abs(signal.left - label.left) <= HALF_PX,
        textCentred: Math.abs(text.left - signal.right - (label.right - text.right)) <= HALF_PX,
        textShown: text.width > 0 && label.right - text.right > 1,
      }
    })
    .toEqual({glyphAtStart: true, textCentred: true, textShown: true})
  await pointAway()
  tab.blur()
  await expect
    .poll(() => {
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const count = edgeLabel(tab).signal.firstElementChild?.getBoundingClientRect()
      if (!count) throw new Error('the waiting tab shows no count')
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- maintainer approval 2026-12-08, docs/agents/testing.md: the path a part moves along is the behaviour and no role query sees it
      const shown = tab.getBoundingClientRect()
      return {
        circle: Math.abs(count.width - count.height) <= HALF_PX,
        centred: Math.abs(count.left + count.width / 2 - (shown.left + shown.width / 2)) <= HALF_PX,
      }
    })
    .toEqual({circle: true, centred: true})
}

export async function dragTo(target: Element, ...path: Point[]): Promise<void> {
  await browserUserEvent.pointer([
    {target, keys: '[MouseLeft>]'},
    ...path.map((coords) => ({coords})),
    {keys: '[/MouseLeft]'},
  ])
}

export async function pressAndMove(target: Element, ...path: Point[]): Promise<void> {
  await browserUserEvent.pointer([{target, keys: '[MouseLeft>]'}, ...path.map((coords) => ({coords}))])
}

export async function letGo(): Promise<void> {
  await browserUserEvent.pointer([{keys: '[/MouseLeft]'}])
}

export async function pointAway(): Promise<void> {
  await browserUserEvent.pointer([{coords: {x: 640, y: 400}}])
}

export function expectNoNotice(): void {
  expect(screen.getByRole('alert', {name: 'conciv alerts'}).textContent).toBe('')
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getAllByRole('status')).toEqual([screen.getByRole('status', {name: 'conciv announcements'})])
}

export async function reload(entries?: string[]): Promise<void> {
  cleanup()
  await mountShell({engine: returningUser({}), settings: SETTINGS, ...(entries ? {initialEntries: entries} : {})})
}

export async function openPositionMenu(user: UserEvent): Promise<void> {
  const card = await openConnection(user)
  await user.click(within(card).getByRole('button', {name: 'Panel position'}))
}

export async function choosePlace(user: UserEvent, name: string): Promise<void> {
  await openPositionMenu(user)
  await user.click(await screen.findByRole('menuitemradio', {name}))
  await expectConnectionClosed()
}

export async function reopenOverDelayedLoader(user: UserEvent, pane: HTMLElement): Promise<void> {
  expect(await within(pane).findByRole('progressbar', {hidden: true})).not.toBeVisible()
  expect(await within(pane).findByRole('progressbar')).toBeVisible()
  await expect
    .poll(() => pane.getAnimations({subtree: true}).some((animation) => animation.playState === 'finished'))
    .toBe(true)
  await user.click(button('Minimize conciv chat'))
  await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
  expect(await screen.findByRole('dialog', PANEL)).toBeVisible()
  expect(within(pane).getByRole('progressbar')).toBeVisible()
}
