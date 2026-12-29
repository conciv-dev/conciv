import {log} from 'evlog'
import {describe, expect, it, onTestFinished} from 'vitest'
import {makePageIntrospector} from '../../src/framework.js'
import {mountSolidHost} from '../fixtures/solid-host.js'

describe('choosing the framework a page operation reads', () => {
  const hostContainer = (): HTMLElement => {
    const container = document.createElement('div')
    document.body.append(container)
    onTestFinished(() => container.remove())
    return container
  }

  const mountReactIsland = async (container: HTMLElement): Promise<void> => {
    const {createElement} = await import('react')
    const {createRoot} = await import('react-dom/client')
    const root = createRoot(container)
    onTestFinished(() => root.unmount())
    root.render(createElement('p', null, 'a React island'))
    await expect.poll(() => container.textContent).toBe('a React island')
  }

  it('picks Solid on a Solid page, says which major answered, and gives way to a React island that mounts later', async () => {
    mountSolidHost(hostContainer())
    const pageIntrospector = makePageIntrospector(log)

    const framework = await pageIntrospector()

    expect(framework?.kind).toBe('solid')
    expect(framework).toMatchObject({major: 1})

    const [first, second] = await Promise.all([pageIntrospector(), pageIntrospector()])

    expect(first).toBe(second)

    await mountReactIsland(hostContainer())

    expect((await pageIntrospector())?.kind).toBe('react')
  })

  it('prefers React when the page has a React root as well', async () => {
    mountSolidHost(hostContainer())
    await mountReactIsland(hostContainer())

    expect((await makePageIntrospector(log)())?.kind).toBe('react')
  })
})
