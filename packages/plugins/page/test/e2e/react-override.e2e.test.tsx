import {page} from 'vitest/browser'
import {test} from '@conciv/backend-test-utils'
import {reactIntrospector} from '../../src/react.js'
import {describe, expect, onTestFinished} from 'vitest'

describe('a prop override on a React page', () => {
  test('reaches the page although another registrant without overrides took the hook first', async () => {
    const renderers = new Map<number, unknown>()
    let nextId = 0
    Reflect.set(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
      supportsFiber: true,
      renderers,
      inject: (renderer: unknown) => {
        const id = ++nextId
        renderers.set(id, renderer)
        return id
      },
      onScheduleFiberRoot: () => {},
      onCommitFiberRoot: () => {},
      onPostCommitFiberRoot: () => {},
      onCommitFiberUnmount: () => {},
    })
    onTestFinished(() => {
      Reflect.deleteProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__')
    })

    const hook = Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__') as {inject: (r: unknown) => number}
    hook.inject({version: '', bundleType: 0})

    const {instrument} = await import('bippy')
    instrument({})

    const {createElement} = await import('react')
    const {createRoot} = await import('react-dom/client')
    const Labelled = ({label}: {label: string}) => createElement('h2', null, label)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    onTestFinished(() => {
      root.unmount()
      host.remove()
    })
    root.render(createElement(Labelled, {label: 'before'}))

    await expect.element(page.getByRole('heading', {name: 'before'})).toBeVisible()

    const heading = host.querySelector('h2')
    expect(heading).not.toBeNull()
    const result = await reactIntrospector.override(heading as Element, 'props', ['label'], 'after')

    expect([...renderers.keys()].length).toBeGreaterThan(1)
    expect(result).toEqual({ok: true})
    await expect.element(page.getByRole('heading', {name: 'after'})).toBeVisible()
  })
})
