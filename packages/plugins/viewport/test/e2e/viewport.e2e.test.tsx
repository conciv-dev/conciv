import {page} from 'vitest/browser'
import {install} from '../../src/runtime.js'
import {test} from '@conciv/backend-test-utils'
import userEvent from '@testing-library/user-event'
import {describe, expect, onTestFinished} from 'vitest'
import {screen, within} from '@solidjs/testing-library'
import viewport from '../../src/plugin-experimental.js'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {renderInTestApp, useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp, servePluginBundle} from '@internal/frontend-test-utils/app'
import {
  buildPage,
  documentState,
  mountComponent,
  openViewportTab,
  PHONE,
  placeWidgetOverThePage,
  settled,
  TABLET,
  withoutGlobal,
} from '../utils/emulated-page.js'

describe('a person looks at their page as a phone', () => {
  test('the page reflows to the phone on a canvas with its size above it, and Off puts it back', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = buildPage()
    await renderTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})

    const panel = await openViewportTab(user)
    const onTheCanvas = () =>
      screen.queryAllByRole('spinbutton', {name: /^Width/}).filter((node) => !panel.contains(node))

    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at the real window size')
    expect(onTheCanvas()[0] ?? null).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(fixture.card).marginLeft).toBe('7px')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(fixture.wide).width).toBe('390px')
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at 390 × 844')
    await expect.poll(() => onTheCanvas()).toHaveLength(1)

    const written = onTheCanvas()[0] ?? fixture.card

    expect(written).toBeVisible()
    expect(written).toHaveValue('390')
    expect(document.documentElement).toHaveAttribute('data-conciv-viewport', '390x844')
    expect(within(panel).getByRole('radio', {name: 'Off'})).toBeVisible()

    await user.click(within(panel).getByRole('radio', {name: 'Off'}))
    await expect.poll(() => window.innerWidth).toBe(fixture.width)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(fixture.card).marginLeft).toBe('0px')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(fixture.wide).width).toBe(`${fixture.width}px`)
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at the real window size')
    expect(document.documentElement).not.toHaveAttribute('data-conciv-viewport')
    expect(onTheCanvas()[0] ?? null).not.toBeInTheDocument()
  })
})

describe('a person types a size of their own', () => {
  test('the fields follow the page until Custom unlocks them, the page follows the size they pause on, and the swap turns it on its side', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = buildPage()
    await renderInTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)
    const width = () => within(panel).getByRole('spinbutton', {name: /^Width/})
    const height = () => within(panel).getByRole('spinbutton', {name: /^Height/})
    const taller = () => within(panel).getAllByRole('button', {name: 'increment value'})[1] ?? height()
    const shown: number[] = []
    const watch = () => shown.push(window.innerWidth)
    window.addEventListener('resize', watch)
    onTestFinished(() => {
      window.removeEventListener('resize', watch)
      install().set(null)
    })

    expect(within(panel).getByRole('radio', {name: 'Off'})).toBeChecked()
    expect(width()).toHaveValue(String(fixture.width))
    expect(width()).toBeEnabled()

    await user.click(within(panel).getByRole('radio', {name: 'Custom'}))

    await user.clear(width())
    await user.type(width(), '1390')
    await expect.poll(() => window.innerWidth).toBe(1390)

    expect(shown.filter((seen) => seen < 200)).toEqual([])
    expect(within(panel).getByRole('radio', {name: 'Custom'})).toBeChecked()

    await user.clear(height())
    await user.type(height(), '320{Enter}')
    await expect.poll(() => window.innerHeight).toBe(320)

    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at 1390 × 320')

    await user.click(taller())
    await expect.poll(() => window.innerHeight).toBe(321)

    expect(height()).toHaveValue('321')

    await user.click(within(panel).getByRole('button', {name: 'Swap width and height'}))
    await expect.poll(() => window.innerWidth).toBe(321)

    expect(width()).toHaveValue('321')
    expect(height()).toHaveValue('1390')
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at 321 × 1390')
  })
})

describe('a person puts the page back to the real window', () => {
  test('a preset fills the fields it locks, and Off chooses Off instead of the preset it kept', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = buildPage()
    await renderInTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)
    onTestFinished(() => install().set(null))

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    expect(within(panel).getByRole('radio', {name: 'Phone'})).toBeChecked()
    expect(within(panel).getByRole('spinbutton', {name: /^Width/})).toHaveValue('390')
    const mark = [...document.querySelectorAll('[data-scope="segment-group"][data-part="indicator"]')].find((node) =>
      panel.contains(node),
    )

    expect(mark).toHaveStyle({transitionProperty: 'left, top, width, height'})
    expect(within(panel).getByRole('spinbutton', {name: /^Height/})).toHaveValue('844')
    await user.type(within(panel).getByRole('spinbutton', {name: /^Width/}), 'aaadas')

    expect(within(panel).getByRole('spinbutton', {name: /^Width/})).toHaveValue('390')
    expect(within(panel).getByRole('radio', {name: 'Phone'})).toBeChecked()

    await user.type(within(panel).getByRole('spinbutton', {name: /^Width/}), '5')

    expect(within(panel).getByRole('radio', {name: 'Custom'})).toBeChecked()
    expect(within(panel).getByRole('radio', {name: 'Phone'})).not.toBeChecked()
    expect(within(panel).getByRole('spinbutton', {name: /^Width/})).toHaveValue('3905')

    await user.click(within(panel).getByRole('radio', {name: 'Off'}))
    await expect.poll(() => window.innerWidth).toBe(fixture.width)

    expect(within(panel).getByRole('radio', {name: 'Off'})).toBeChecked()
    expect(within(panel).getByRole('radio', {name: 'Phone'})).not.toBeChecked()
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at the real window size')
  })
})

describe('a person reaches for the controls beside the page itself', () => {
  test('the toolbar on the canvas picks a device and the panel follows it', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = buildPage()
    await renderTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)
    onTestFinished(() => install().set(null))

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    const beside = screen.getAllByRole('radio', {name: 'Tablet'}).filter((node) => !panel.contains(node))
    const onTheCanvas = beside[0] ?? fixture.card

    expect(beside).toHaveLength(1)
    expect(onTheCanvas).toBeVisible()

    await user.click(onTheCanvas)
    await expect.poll(() => window.innerWidth).toBe(768)

    expect(within(panel).getByRole('radio', {name: 'Tablet'})).toBeChecked()
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at 768 × 1024')
    expect(screen.getAllByRole('spinbutton', {name: /^Width/}).filter((node) => !panel.contains(node))[0]).toHaveValue(
      '768',
    )
  })
})

describe('the page the person was reading stays where they were', () => {
  test('the place they had scrolled to survives the phone, the tablet and Off', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    buildPage()
    await renderInTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)
    placeWidgetOverThePage()
    onTestFinished(() => window.scrollTo(0, 0))

    window.scrollTo(0, 400)

    expect(window.scrollY).toBe(400)

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    expect(window.scrollY).toBe(400)

    await user.click(within(panel).getByRole('radio', {name: 'Tablet'}))
    await expect.poll(() => window.innerWidth).toBe(768)

    expect(window.scrollY).toBe(400)

    await user.click(within(panel).getByRole('radio', {name: 'Off'}))
    await expect.poll(() => window.innerWidth).not.toBe(768)

    expect(window.scrollY).toBe(400)
  })
})

describe('an app that asks about its own size in javascript', () => {
  test('a question asked at startup follows the device and tells the app when it changes', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    buildPage()
    const runtime = install()
    onTestFinished(() => runtime.set(null))
    const asked = window.matchMedia('(max-width: 600px)')
    const answers: boolean[] = []
    asked.addEventListener('change', () => answers.push(asked.matches))
    await renderInTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)

    expect(asked.matches).toBe(false)

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => asked.matches).toBe(true)

    expect(answers).toEqual([true])

    await user.click(within(panel).getByRole('radio', {name: 'Tablet'}))
    await expect.poll(() => asked.matches).toBe(false)

    expect(answers).toEqual([true, false])
  })
})

describe('a page built from web components', () => {
  test('a component mounted before the phone and one mounted after both follow the device', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    buildPage()
    const early = mountComponent()
    await renderInTestApp({engine, plugins: [{id: 'viewport', plugin: viewport}]})
    const panel = await openViewportTab(user)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(early).marginLeft).toBe('0px')

    await user.click(within(panel).getByRole('radio', {name: 'Phone'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(early).marginLeft).toBe('5px')

    const late = mountComponent()
    await settled()

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(late).marginLeft).toBe('5px')

    await user.click(within(panel).getByRole('radio', {name: 'Tablet'}))
    await expect.poll(() => window.innerWidth).toBe(768)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(early).marginLeft).toBe('0px')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(late).marginLeft).toBe('0px')

    await user.click(within(panel).getByRole('radio', {name: 'Off'}))
    await expect.poll(() => window.innerWidth).not.toBe(768)

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(early).marginLeft).toBe('0px')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(late).marginLeft).toBe('0px')
  })
})

describe('the agent shows the user a phone layout', () => {
  test('the tool call reflows the page and reads back in its card', async () => {
    const user = userEvent.setup()
    const bundle = {
      id: 'viewport',
      dist: import.meta.glob<string>(['../../dist/*.cjs', '../../dist/*.cjs.manifest.json'], {
        query: '?raw',
        import: 'default',
      }),
    }
    const engine = useFakeEngine(createFakeEngine(servePluginBundle(bundle, {directory: '/workspace/storefront'})))
    engine.reply(
      FakeLLM.toolCall('c1', 'viewport_set', {size: PHONE}, {size: PHONE, presetId: 'phone'}),
      FakeLLM.text('Here is the storefront at phone width'),
    )
    await renderTestApp({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Show me this on a phone')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Show me this on a phone'})
    expect(await within(reply).findByText('Here is the storefront at phone width')).toBeVisible()
    const card = within(within(reply).getByRole('list', {name: 'Execution trace'})).getByRole('listitem')
    const trigger = within(card).getByRole('button', {name: 'succeeded Called viewport_set'})
    expect(trigger).toBeVisible()
    await user.click(trigger)
    expect(within(card).getByText(/width: 390, height: 844/)).toBeVisible()
  })
})

describe('the widget stays usable while the page is a phone', () => {
  test('it is lifted out of the emulated page, put back when the page is, and its stylesheets are left alone', async () => {
    const element = document.createElement('div')
    element.setAttribute('data-conciv-root', '')
    element.style.pointerEvents = 'none'
    element.style.position = 'fixed'
    element.style.inset = '0'
    document.body.append(element)
    const root = element.attachShadow({mode: 'open'})
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(
      '.vp-panel {width: 100%; outline: 7px solid GrayText} @media (max-width: 600px) {.vp-panel {outline-width: 3px}}',
    )
    root.adoptedStyleSheets = [sheet]
    const panel = document.createElement('div')
    panel.className = 'vp-panel'
    panel.textContent = 'the panel'
    root.append(panel)
    const runtime = install()
    onTestFinished(() => {
      runtime.set(null)
      element.remove()
    })

    buildPage()

    runtime.set(PHONE)
    await settled()
    const centred = runtime.box() ?? {x: 0, y: 0, width: 0, height: 0}

    expect(window.innerWidth).toBe(390)
    expect(centred.x).toBeGreaterThan(0)
    expect(document.documentElement).toHaveAttribute('data-conciv-viewport', '390x844')
    expect(element).toHaveAttribute('popover', 'manual')
    expect(getComputedStyle(panel).outlineWidth).toBe('7px')

    sheet.replaceSync(
      '.vp-panel {width: 100%; outline: 7px solid GrayText} @media (max-width: 600px) {.vp-panel {outline-width: 2px}}',
    )
    await settled()

    expect(getComputedStyle(panel).outlineWidth).toBe('7px')

    runtime.set(null)
    await settled()

    expect(document.documentElement).not.toHaveAttribute('data-conciv-viewport')
    expect(element).not.toHaveAttribute('popover')
    expect(getComputedStyle(panel).outlineWidth).toBe('7px')
  })
})

describe('nothing of ours is left behind', () => {
  test('ten rounds of sizes leave the document exactly as it was found, down to a key this browser never defined', async () => {
    const fixture = buildPage()
    mountComponent()
    withoutGlobal('pageYOffset')
    const runtime = install()
    onTestFinished(() => runtime.set(null))
    const before = documentState()

    for (const size of [
      PHONE,
      TABLET,
      {width: 1024, height: 768},
      {width: 320, height: 568},
      {width: 412, height: 915},
    ]) {
      runtime.set(size)
      await settled()
      runtime.set(null)
      await settled()
      runtime.set({width: size.height, height: size.width})
      await settled()
      runtime.set(null)
      await settled()
    }

    expect(documentState()).toEqual(before)
    expect(Object.hasOwn(window, 'pageYOffset')).toBe(false)
    expect(window.innerWidth).toBe(fixture.width)
    expect(runtime.box()).toBeNull()
  })
})

describe('an emulated page is the same as a really-resized one', () => {
  test('every answer the page gets matches a window really resized to the device, at the top and scrolled', async () => {
    const host = {width: window.innerWidth, height: window.innerHeight}
    const fixture = buildPage()
    const lead = document.createElement('div')
    lead.style.marginTop = '24px'
    lead.textContent = 'lead'
    document.body.prepend(lead)
    const runtime = install()
    onTestFinished(async () => {
      runtime.set(null)
      lead.remove()
      window.scrollTo(0, 0)
      await page.viewport(host.width, host.height)
    })
    const answers = () => ({
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
      card: getComputedStyle(fixture.card).marginLeft,
      // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
      wide: getComputedStyle(fixture.wide).width,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      narrow: window.matchMedia('(max-width: 600px)').matches,
      scrollY: window.scrollY,
    })

    await page.viewport(PHONE.width, PHONE.height)
    await settled()
    const realTop = answers()
    window.scrollTo(0, 300)
    await settled()
    const realScrolled = answers()
    window.scrollTo(0, 0)
    await page.viewport(host.width, host.height)
    await settled()

    runtime.set(PHONE)
    await settled()
    const emulatedTop = answers()
    window.scrollTo(0, 300)
    await settled()
    const emulatedScrolled = answers()
    window.scrollTo(0, 0)

    expect(emulatedTop).toEqual(realTop)
    expect(emulatedScrolled).toEqual(realScrolled)
  })
})

describe('the page sits in the middle of the window', () => {
  test('the frame is centred on the real window, says the device it holds, and the page inside reflows to it', async () => {
    const fixture = buildPage()
    const runtime = install()
    const real = runtime.real.innerWidth()
    onTestFinished(() => runtime.set(null))

    expect(runtime.box()).toBeNull()

    runtime.set(PHONE)
    await settled()

    const framed = runtime.box()

    expect(document.documentElement).toHaveAttribute('data-conciv-viewport', '390x844')
    expect(framed?.x).toBe(Math.max(0, (real - PHONE.width) / 2))
    expect(framed?.y).toBe(0)
    expect(framed?.height).toBe(PHONE.height)
    expect(framed?.width).toBeLessThanOrEqual(PHONE.width)
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the plugin's whole job is making the page's own CSS resolve as if the window were the device, so what the page lays out from its own media query and its own 100vw is the subject here, not a detail behind it; the lengths are the fixture's stylesheet, not a design token
    expect(getComputedStyle(fixture.card).marginLeft).toBe('7px')

    runtime.set(null)
    await settled()

    expect(runtime.box()).toBeNull()
  })
})

describe('a drag inside the widget while the page is a phone', () => {
  test('a pointer event in the widget reports the real window, and one in the page the page', async () => {
    const fixture = buildPage()
    const host = document.createElement('div')
    host.setAttribute('data-conciv-root', '')
    host.style.cssText = 'position: fixed; inset: 0; pointer-events: none'
    document.body.append(host)
    const root = host.attachShadow({mode: 'open'})
    const handle = document.createElement('div')
    handle.textContent = 'the launcher'
    root.append(handle)
    const runtime = install()
    onTestFinished(() => {
      runtime.set(null)
      host.remove()
    })
    const seen = {widget: {x: 0, y: 0}, page: {x: 0, y: 0}}
    handle.addEventListener('pointerdown', (event) => {
      seen.widget = {x: event.clientX, y: event.clientY}
    })
    fixture.card.addEventListener('pointerdown', (event) => {
      seen.page = {x: event.clientX, y: event.clientY}
    })

    const dragged: number[] = []
    const whileDragging = (event: PointerEvent) => dragged.push(event.clientX)
    window.addEventListener('pointermove', whileDragging)
    onTestFinished(() => window.removeEventListener('pointermove', whileDragging))

    runtime.set(PHONE)
    await settled()
    const box = runtime.box()
    const press = {clientX: 300, clientY: 40, bubbles: true, composed: true}
    handle.dispatchEvent(new MouseEvent('pointerdown', press))
    fixture.card.dispatchEvent(new MouseEvent('pointerdown', press))

    expect(box?.x).toBeGreaterThan(0)
    expect(seen.widget).toEqual({x: 300, y: 40})
    expect(seen.page).toEqual({x: 300 - (box?.x ?? 0), y: 40})

    const held = {...press, pointerId: 7}
    handle.dispatchEvent(new PointerEvent('pointerdown', held))
    fixture.card.dispatchEvent(new PointerEvent('pointermove', held))
    handle.dispatchEvent(new PointerEvent('pointerup', held))
    await settled()
    fixture.card.dispatchEvent(new PointerEvent('pointerdown', held))
    fixture.card.dispatchEvent(new PointerEvent('pointermove', held))

    expect(dragged).toEqual([300, 300 - (box?.x ?? 0)])
  })
})
