import {page} from 'vitest/browser'
import {rootFibers} from '../../src/react.js'
import {describe, expect, it, onTestFinished} from 'vitest'

describe('a page that renders React in more than one root', () => {
  it('finds every root, not only the one whose element comes first', async () => {
    const {createElement} = await import('react')
    const {createRoot} = await import('react-dom/client')
    const mount = (name: string): void => {
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      onTestFinished(() => {
        root.unmount()
        host.remove()
      })
      root.render(createElement(() => createElement('h2', null, name)))
    }

    const before = rootFibers().length
    mount('First root')
    mount('Second root')
    await expect.element(page.getByRole('heading', {name: 'First root'})).toBeVisible()
    await expect.element(page.getByRole('heading', {name: 'Second root'})).toBeVisible()

    expect(rootFibers().length).toBe(before + 2)
  })
})
