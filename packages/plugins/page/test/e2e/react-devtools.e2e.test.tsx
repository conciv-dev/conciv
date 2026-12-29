import {createElement, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {describe, expect, onTestFinished} from 'vitest'
import {page} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {test} from '@conciv/backend-test-utils'
import {openPage} from '../utils/widget-page.js'

describe('the React DevTools panel on a page that renders React', () => {
  test('the React tab lists itself where React is found, the setting takes it away and brings it back, and nothing of the devtools backend reaches the page hook while the setting is off', async ({
    createEngine,
  }) => {
    const Counted = () => {
      const [count] = useState(1)
      return createElement('h2', null, `Counted ${count}`)
    }
    const mountReact = () => {
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      root.render(createElement(Counted))
      onTestFinished(() => {
        root.unmount()
        host.remove()
      })
    }
    const devtoolsSurface = () => {
      const hook: unknown = Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__')
      const member = (name: string): unknown =>
        typeof hook === 'object' && hook !== null ? Reflect.get(hook, name) : undefined
      return {subscribes: typeof member('sub') === 'function', interfaces: member('rendererInterfaces') !== undefined}
    }
    const user = userEvent.setup()
    await openPage(createEngine)
    expect(await screen.findByRole('tab', {name: 'Chat'})).toBeVisible()

    mountReact()
    expect(await screen.findByRole('heading', {name: 'Counted 1'})).toBeVisible()
    expect(await screen.findByRole('tab', {name: 'React'})).toBeVisible()
    expect(devtoolsSurface()).toEqual({subscribes: false, interfaces: false})

    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('switch', {name: 'React DevTools panel'}))
    await expect.element(page.getByRole('tab', {name: 'React'})).not.toBeInTheDocument()
    expect(devtoolsSurface()).toEqual({subscribes: false, interfaces: false})

    await user.click(await screen.findByRole('switch', {name: 'React DevTools panel'}))
    expect(await screen.findByRole('tab', {name: 'React'})).toBeVisible()
  })
})

describe('the React DevTools panel on a page that renders no React', () => {
  test('the widget lists no React tab and the settings page offers no React row, because the page it sits on renders none', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    await openPage(createEngine)

    expect(await screen.findByRole('tab', {name: 'Chat'})).toBeVisible()
    await expect.element(page.getByRole('tab', {name: 'React'})).not.toBeInTheDocument()

    await user.click(await screen.findByRole('link', {name: 'Settings'}))

    expect(await screen.findByRole('heading', {name: 'Settings'})).toBeVisible()
    await expect.element(page.getByRole('switch', {name: 'React DevTools panel'})).not.toBeInTheDocument()
  })
})
