import {describe, expect, test} from 'vitest'
import {page, userEvent as browserUserEvent} from 'vitest/browser'
import {cleanup, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {mountShell} from '../utils/mount-shell.js'
import {PLACED_SIZE as SIZE, placedEngine} from '../utils/placed-engine.js'
import {
  DOCKED_LEFT,
  LEFT_TAB,
  PANEL,
  SETTINGS,
  TOP_TAB,
  boxOn,
  button,
  centreOn,
  choosePlace,
  dragTo,
  edgesOn,
  expectNoNotice,
  letGo,
  pointAway,
  pressAndMove,
  reload,
} from '../utils/launcher-place.js'

describe('docking on every edge', () => {
  test('dragged past each edge, closed or open, it docks a drawer whose tab sits where it was released, a tab click opens the drawer and a close returns it into the tab, the one separator resizes it from the keys, a reload keeps the drawer and its size, the panel shortcut opens it as the tab does, and the Position menu lists the five places and moves it to each', async () => {
    await page.viewport(1280, 800)
    const user = userEvent.setup()
    await mountShell({
      engine: placedEngine(SIZE),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await expect.poll(() => edgesOn(launcher)).toMatchObject({right: 1264, bottom: 784})

    await dragTo(launcher, {x: 20, y: 400})
    const leftTab = await screen.findByRole('button', {name: 'Show conciv launcher'})
    await expect.poll(() => boxOn(leftTab)).toEqual(LEFT_TAB)
    expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', PANEL)).not.toBeInTheDocument()

    await user.click(leftTab)
    const panel = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 500, height: 800})
    expect(screen.queryByRole('button', {name: 'Show conciv launcher'})).not.toBeInTheDocument()
    expect(screen.queryByRole('separator', {name: 'Resize chat height'})).not.toBeInTheDocument()
    await user.click(panel)
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 520}})).toHaveFocus()
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 520, height: 800})
    expect(edgesOn(button('Minimize conciv chat'))).toMatchObject({bottom: 799})

    await browserUserEvent.hover(button('Minimize conciv chat'))
    await expect.element(page.getByRole('tooltip', {name: 'Minimize conciv chat'})).toBeVisible()
    await browserUserEvent.pointer([{coords: {x: 300, y: 780}, keys: '[MouseLeft]'}])
    await expect.element(panel).toBeVisible()
    await user.click(button('Minimize conciv chat'))
    await expect.element(panel).not.toBeVisible()
    await expect.element(page.getByRole('button', {name: 'Show conciv launcher'})).toHaveFocus()
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(LEFT_TAB)

    await reload(['/'])
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(LEFT_TAB)
    await user.click(button('Show conciv launcher'))
    const reloaded = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 520, height: 800})

    await browserUserEvent.click(button('Panel position'))
    const places = await screen.findAllByRole('menuitemradio')
    expect(places.map((place) => place.textContent)).toEqual(['Floating', 'Top', 'Bottom', 'Left', 'Right'])
    expect(screen.getByRole('menuitemradio', {name: 'Left', checked: true})).toBeVisible()
    await user.click(screen.getByRole('menuitemradio', {name: 'Right'}))
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 760, top: 0, width: 520, height: 800})
    await choosePlace(user, 'Bottom')
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 400, width: 1280, height: 400})
    await choosePlace(user, 'Top')
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 1280, height: 400})
    await choosePlace(user, 'Left')
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 520, height: 800})
    await choosePlace(user, 'Floating')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
    await expect.poll(() => edgesOn(button('Minimize conciv chat'))).toMatchObject({right: 1264, bottom: 784})

    await dragTo(button('Minimize conciv chat'), {x: 640, y: -40})
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 1280, height: 400})
    await browserUserEvent.click(screen.getByRole('textbox', {name: 'Message the conciv agent'}))
    await user.click(reloaded)
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 400}})).toHaveFocus()
    expect(screen.queryByRole('separator', {name: 'Resize chat width'})).not.toBeInTheDocument()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 420}})).toHaveFocus()
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 1280, height: 420})
    const topSeparator = screen.getByRole('separator', {name: 'Resize chat height'})
    await dragTo(topSeparator, {x: 640, y: centreOn(topSeparator).y + 40})
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 460}})).toBeVisible()
    await expect.poll(() => boxOn(reloaded)).toEqual({left: 0, top: 0, width: 1280, height: 460})

    await reload()
    const topDrawer = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(topDrawer)).toEqual({left: 0, top: 0, width: 1280, height: 460})
    await browserUserEvent.click(await screen.findByRole('textbox', {name: 'Message the conciv agent'}))
    await browserUserEvent.click(screen.getByRole('tab', {name: 'Chat'}))
    await user.click(screen.getByRole('textbox', {name: 'Message the conciv agent'}))
    await user.keyboard('{Escape}')
    await expect.element(topDrawer).not.toBeVisible()
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(TOP_TAB)
    expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()

    await reload(['/'])
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(TOP_TAB)
    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    const fromShortcut = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(fromShortcut)).toEqual({left: 0, top: 0, width: 1280, height: 460})
    await user.click(button('Minimize conciv chat'))
    await expect.element(fromShortcut).not.toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Show conciv launcher'}))
    await expect.poll(() => boxOn(fromShortcut)).toEqual({left: 0, top: 0, width: 1280, height: 460})

    await choosePlace(user, 'Floating')
    await user.click(await screen.findByRole('button', {name: 'Minimize conciv chat'}))
    await expect.element(fromShortcut).not.toBeVisible()
    await dragTo(await screen.findByRole('button', {name: 'Open conciv chat'}), {x: 640, y: 830})
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual({left: 618, top: 782, width: 44, height: 18})
    await user.click(button('Show conciv launcher'))
    await expect.poll(() => boxOn(fromShortcut)).toEqual({left: 0, top: 340, width: 1280, height: 460})

    await choosePlace(user, 'Floating')
    await dragTo(await screen.findByRole('button', {name: 'Minimize conciv chat'}), {x: 1270, y: 400})
    await expect.poll(() => boxOn(fromShortcut)).toEqual({left: 760, top: 0, width: 520, height: 800})
    await user.click(button('Minimize conciv chat'))
    await expect
      .poll(() => boxOn(button('Show conciv launcher')))
      .toEqual({left: 1262, top: 378, width: 18, height: 44})
  })
})

describe('leaving a dock', () => {
  test('a drag inside the session options leaves the drawer docked, a short pull on the docked header springs back and a long one breaks out with the grabbed point of the header under the pointer, a foot pull and a tab pull bring the launcher out under the pointer, Escape in the middle of each puts the dock back and a reload still shows it, and a long pull let go mid-screen floats the panel', async () => {
    await page.viewport(1280, 800)
    const user = userEvent.setup()
    await mountShell({engine: placedEngine({...SIZE, 'launcher-spot': DOCKED_LEFT}), settings: SETTINGS})
    const panel = await screen.findByRole('dialog', PANEL)
    const docked = {left: 0, top: 0, width: 500, height: 800}
    await expect.poll(() => boxOn(panel)).toEqual(docked)

    await user.click(await screen.findByRole('button', {name: 'Session options'}))
    const options = await screen.findByRole('dialog', {name: 'Session options'})
    await dragTo(within(options).getByText('Context'), {x: 640, y: 300})
    await expect.poll(() => boxOn(panel)).toEqual(docked)
    await user.keyboard('{Escape}')
    await expect.element(options).not.toBeVisible()

    await browserUserEvent.pointer([{target: panel, coords: {x: 200, y: 10}, keys: '[MouseLeft>]'}])
    await browserUserEvent.pointer([{coords: {x: 230, y: 40}}])
    await expect.poll(() => boxOn(panel)).toEqual({left: 10, top: 10, width: 500, height: 800})
    await letGo()
    await expect.poll(() => boxOn(panel)).toEqual(docked)
    expect(screen.queryByRole('separator', {name: 'Resize chat height'})).not.toBeInTheDocument()

    await browserUserEvent.pointer([{target: panel, coords: {x: 200, y: 10}, keys: '[MouseLeft>]'}])
    await browserUserEvent.pointer([{coords: {x: 640, y: 60}}])
    expect(await screen.findByRole('separator', {name: 'Resize chat height'})).toBeVisible()
    expect(document.elementFromPoint(640, 60)?.closest('header')?.closest('[role=dialog]')).toBe(panel)
    await browserUserEvent.keyboard('{Escape}')
    await expect.poll(() => boxOn(panel)).toEqual(docked)
    await letGo()
    expect(screen.queryByRole('separator', {name: 'Resize chat height'})).not.toBeInTheDocument()

    await browserUserEvent.pointer([{coords: {x: 300, y: 780}, keys: '[MouseLeft>]'}, {coords: {x: 320, y: 690}}])
    await browserUserEvent.pointer([{coords: {x: 360, y: 560}}, {coords: {x: 420, y: 300}}])
    await expect
      .poll(() => document.elementFromPoint(420, 300)?.closest('button'))
      .toHaveAccessibleName('Minimize conciv chat')
    await browserUserEvent.keyboard('{Escape}')
    await expect.poll(() => boxOn(panel)).toEqual(docked)
    await letGo()
    expect(edgesOn(button('Minimize conciv chat'))).toMatchObject({bottom: 799})

    await reload(['/'])
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(LEFT_TAB)
    await pressAndMove(button('Show conciv launcher'), {x: 209, y: 400})
    await expect
      .poll(() => document.elementFromPoint(209, 400)?.closest('button'))
      .toHaveAccessibleName('Open conciv chat')
    await browserUserEvent.keyboard('{Escape}')
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(LEFT_TAB)
    expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()
    await letGo()

    await reload(['/'])
    await expect.poll(() => boxOn(button('Show conciv launcher'))).toEqual(LEFT_TAB)
    await user.click(button('Show conciv launcher'))
    const reopened = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(reopened)).toEqual(docked)
    await browserUserEvent.pointer([
      {target: reopened, coords: {x: 200, y: 10}, keys: '[MouseLeft>]'},
      {coords: {x: 640, y: 60}},
      {coords: {x: 640, y: 200}},
      {keys: '[/MouseLeft]'},
    ])
    expect(await screen.findByRole('separator', {name: 'Resize chat height'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Show conciv launcher'})).not.toBeInTheDocument()
    await reload()
    expect(await screen.findByRole('separator', {name: 'Resize chat height'})).toBeVisible()
  })
})

describe('moving the floating launcher', () => {
  test('a release near a corner pins it there and a window resize keeps it in that corner, a release mid-screen stays where it was dropped, Shift and an arrow send it to that corner and an arrow alone nudges it, Escape mid-drag puts it back, and the reset puts it back at its default', async () => {
    await page.viewport(1280, 800)
    const user = userEvent.setup()
    await mountShell({
      engine: placedEngine(SIZE),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    await expect
      .poll(async () => edgesOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toMatchObject({right: 1264, bottom: 784})

    await dragTo(button('Open conciv chat'), {x: 1220, y: 60})
    await pointAway()
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 1264, top: 16})
    await page.viewport(1000, 600)
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 984, top: 16})
    await page.viewport(1280, 800)
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 1264, top: 16})

    await dragTo(button('Open conciv chat'), {x: 600, y: 300}, {x: 600, y: 300})
    await pointAway()
    await expect.poll(() => centreOn(button('Open conciv chat'))).toEqual({x: 600, y: 300})
    await reload(['/'])
    await expect
      .poll(async () => centreOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toEqual({x: 600, y: 300})

    await user.tab()
    expect(button('Open conciv chat')).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 16, top: 16})
    await user.keyboard('{ArrowRight}')
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 32, top: 16})

    await pressAndMove(button('Open conciv chat'), {x: 640, y: 400})
    await expect.poll(() => centreOn(button('Open conciv chat'))).toEqual({x: 640, y: 400})
    await browserUserEvent.keyboard('{Escape}')
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 32, top: 16})
    await letGo()
    expect(screen.queryByRole('dialog', PANEL)).not.toBeInTheDocument()

    await user.click(button('Open conciv chat'))
    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Advanced'}))
    await user.click(await screen.findByRole('button', {name: 'Reset position and size'}))
    expect(await screen.findByText('Position and size reset')).toBeVisible()
    await expect.poll(() => edgesOn(button('Minimize conciv chat'))).toMatchObject({right: 1264, bottom: 784})
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
  })
})

describe('saved places', () => {
  test('a saved place of the old shape or a broken one mounts the launcher at its default corner with no error, and at phone width an open drawer is the bottom sheet and a wider window brings the drawer back', async () => {
    await page.viewport(1280, 800)
    await mountShell({
      engine: placedEngine({...SIZE, 'launcher-spot': {triggerCorner: 'top-left'}}),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    await expect
      .poll(async () => edgesOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toMatchObject({right: 1264, bottom: 784})
    expectNoNotice()

    cleanup()
    await mountShell({
      engine: placedEngine({...SIZE, 'launcher-spot': 'garbage'}),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    await expect
      .poll(async () => edgesOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toMatchObject({right: 1264, bottom: 784})
    expectNoNotice()

    cleanup()
    await mountShell({engine: placedEngine({...SIZE, 'launcher-spot': DOCKED_LEFT}), settings: SETTINGS})
    const panel = await screen.findByRole('dialog', PANEL)
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 500, height: 800})
    await page.viewport(375, 800)
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 560}})).toBeVisible()
    expect(screen.queryByRole('separator', {name: 'Resize chat width'})).not.toBeInTheDocument()
    await page.viewport(1280, 800)
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 500, height: 800})
  })
})
