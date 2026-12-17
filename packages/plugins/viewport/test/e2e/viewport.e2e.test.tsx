import {describe, expect, onTestFinished} from 'vitest'
import {cleanup, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {test} from '@conciv/backend-test-utils'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {renderInTestApp, useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp, servePluginBundle} from '@internal/frontend-test-utils/app'
import viewport from '../../src/plugin-experimental.js'

describe('the Viewport tab', () => {
  const VIEWPORT = {id: 'viewport', plugin: viewport}

  const page = () => {
    const style = document.createElement('style')
    style.textContent = ['@media (max-width: 600px) {.vp-page {margin-left: 7px}}', '.vp-wide {width: 100vw}'].join(
      '\n',
    )
    document.head.append(style)
    const narrow = document.createElement('div')
    narrow.className = 'vp-page'
    const wide = document.createElement('div')
    wide.className = 'vp-wide'
    document.body.append(narrow, wide)
    onTestFinished(() => {
      for (const node of [style, narrow, wide]) node.remove()
    })
    return {narrow, wide, width: window.innerWidth}
  }

  test('the person picks a size, the page reflows, and Off puts it back', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = page()
    await renderInTestApp({engine, plugins: [VIEWPORT]})

    await user.click(await screen.findByRole('tab', {name: 'Viewport'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Viewport'})
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at the real window size')

    await user.click(within(panel).getByRole('button', {name: '390 × 844'}))
    await expect.poll(() => window.innerWidth).toBe(390)
    expect(getComputedStyle(fixture.narrow).marginLeft).toBe('7px')
    expect(getComputedStyle(fixture.wide).width).toBe('390px')
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at 390 × 844')

    await user.click(within(panel).getByRole('button', {name: 'Off'}))
    await expect.poll(() => window.innerWidth).toBe(fixture.width)
    expect(getComputedStyle(fixture.wide).width).toBe(`${fixture.width}px`)
    expect(within(panel).getByRole('status')).toHaveTextContent('The page is at the real window size')
  })

  test('turning the plugin off while the page is emulated puts the page back', async ({createEngine}) => {
    const user = userEvent.setup()
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    const fixture = page()
    await renderInTestApp({engine, plugins: [VIEWPORT]})

    await user.click(await screen.findByRole('tab', {name: 'Viewport'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Viewport'})
    await user.click(within(panel).getByRole('button', {name: '390 × 844'}))
    await expect.poll(() => window.innerWidth).toBe(390)

    cleanup()

    await expect.poll(() => window.innerWidth).toBe(fixture.width)
    expect(getComputedStyle(fixture.wide).width).toBe(`${fixture.width}px`)
    expect(document.documentElement.getAttribute('style') ?? '').not.toContain('--conciv-')
  })
})

describe('the size the agent sets', () => {
  test('the agent reflows the page from its tool call and the card shows the size', async () => {
    const user = userEvent.setup()
    const VIEWPORT_BUILD = {
      id: 'viewport',
      dist: import.meta.glob<string>(['../../dist/*.cjs', '../../dist/*.cjs.manifest.json'], {
        query: '?raw',
        import: 'default',
      }),
    }
    const engine = useFakeEngine(
      createFakeEngine(servePluginBundle(VIEWPORT_BUILD, {directory: '/workspace/storefront'})),
    )
    engine.reply(
      FakeLLM.toolCall(
        'c1',
        'viewport_set',
        {size: {width: 390, height: 844}},
        {
          size: {width: 390, height: 844},
          presetId: 'phone',
        },
      ),
      FakeLLM.text('Here is the storefront at phone width'),
    )
    await renderTestApp({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Show me this on a phone')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Show me this on a phone'})
    expect(await within(reply).findByText('Here is the storefront at phone width')).toBeVisible()
    const card = within(within(reply).getByRole('list', {name: 'Execution trace'})).getByRole('listitem')
    expect(within(card).getByRole('button', {name: /Showed the page at 390 × 844/})).toBeVisible()
    expect(within(card).getByRole('status')).toHaveTextContent('The page is at 390 × 844')
  })
})
