import {log} from 'evlog'
import {page} from 'vitest/browser'
import {describe, expect, it, onTestFinished} from 'vitest'
import {followRootFibers, rootFibers} from '../../src/react.js'

describe('a page that renders React in more than one root', () => {
  type RootFiber = {stateNode?: {containerInfo?: unknown}}

  const mountRoot = async (name: string): Promise<HTMLElement> => {
    const {createElement} = await import('react')
    const {createRoot} = await import('react-dom/client')
    const host = document.createElement('div')
    document.body.append(host)
    const mounted = createRoot(host)
    onTestFinished(() => {
      mounted.unmount()
      host.remove()
    })
    mounted.render(createElement(() => createElement('h2', null, name)))
    await expect.element(page.getByRole('heading', {name})).toBeVisible()
    return host
  }

  it('finds every root, not only the one whose element comes first', async () => {
    const before = rootFibers().length

    await mountRoot('First root')
    await mountRoot('Second root')

    expect(rootFibers().length).toBe(before + 2)
  })

  it('keeps a root that rendered before the panel began to watch for renders', async () => {
    const early = await mountRoot('Early root')

    const follow = followRootFibers(log)
    const late = await mountRoot('Late root')

    const containers = follow().map((fiber) => (fiber as RootFiber).stateNode?.containerInfo)
    expect(containers).toContain(early)
    expect(containers).toContain(late)
  })
})
