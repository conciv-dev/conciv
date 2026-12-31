import {rootFibers} from '../../src/react.js'
import {describe, expect, it, onTestFinished} from 'vitest'

describe('a page that renders React in more than one root', () => {
  it('finds every root, not only the one whose element comes first', async () => {
    const {createElement} = await import('react')
    const {createRoot} = await import('react-dom/client')
    const First = () => createElement('h2', null, 'First root')
    const Second = () => createElement('h2', null, 'Second root')
    const mount = (component: () => ReturnType<typeof createElement>): void => {
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      onTestFinished(() => {
        root.unmount()
        host.remove()
      })
      root.render(createElement(component))
    }

    const before = rootFibers().length
    mount(First)
    mount(Second)
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(rootFibers().length).toBe(before + 2)
  })
})
