import {log} from 'evlog'
import {describe, expect, it, onTestFinished} from 'vitest'
import {makePageIntrospector, type PageFramework, type SolidPage} from '../../src/framework.js'
import type {TreeNode} from '../../src/page-introspect-types.js'
import {mountSolidHost} from '../fixtures/solid-host.js'

describe('choosing the framework a page operation reads', () => {
  const oneRef = (): string => 'e1'

  const componentNames = (nodes: readonly TreeNode[]): string[] =>
    nodes.flatMap((node) => [node.component, ...componentNames(node.children)])

  const solidPage = (framework: PageFramework | null): SolidPage => {
    if (framework?.kind !== 'solid') {
      throw new Error(`the test page did not resolve as a Solid page: ${framework?.kind ?? 'none'}`)
    }
    return framework
  }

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

    const solid = solidPage(framework)
    const reading = hostContainer()
    mountSolidHost(reading)

    expect(componentNames((await solid.introspector.tree(reading, oneRef)).nodes)).toContain('App')

    await mountReactIsland(hostContainer())

    expect((await pageIntrospector())?.kind).toBe('react')
    expect(await solid.introspector.tree(reading, oneRef)).toEqual({
      nodes: [],
      truncated: 0,
      reason: 'no owners seen yet',
    })
  })

  it('prefers React when the page has a React root as well', async () => {
    mountSolidHost(hostContainer())
    await mountReactIsland(hostContainer())

    expect((await makePageIntrospector(log)())?.kind).toBe('react')
  })
})
