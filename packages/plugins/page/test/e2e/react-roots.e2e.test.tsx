import {describe, expect} from 'vitest'
import {screen} from '@solidjs/testing-library'
import {z} from 'zod'
import {test} from '@conciv/backend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'
import rootsReader from '../fixtures/plugins/roots-reader.js'

describe("a plugin follows the page's React roots", () => {
  test("a plugin's reader of the React roots runs again when the app mounts and when it unmounts, and not when it re-renders", async ({
    createEngine,
  }) => {
    const engine = await createEngine({}, {plugins: ['@internal/plugin-page']})
    const served = await engine.event('rpc.experimental.page.permissions.synced', {
      data: {sessionId: engine.session.id, allow: true},
    })
    await renderTestApp({engine, plugins: [pageTestPlugin, {id: 'roots-reader', plugin: rootsReader}]})
    await served.arrived
    expect(await screen.findByText('Roots reader ready')).toBeVisible()

    const Reads = z.object({runs: z.number(), roots: z.number()})
    const operation = {sessionId: engine.session.id, input: {}, reading: true, name: 'roots.read'}
    const read = async () => Reads.parse(await engine.rpc.call('experimental.page', 'operate', operation))
    const before = await read()
    expect(before.roots).toBe(0)
    const {createRoot} = await import('react-dom/client')
    const {flushSync} = await import('react-dom')
    const {createElement} = await import('react')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    flushSync(() => root.render(createElement('p', null, 'Monstera')))
    expect(screen.getByText('Monstera')).toBeVisible()
    expect(await read()).toEqual({runs: before.runs + 1, roots: 1})

    flushSync(() => root.render(createElement('p', null, 'Fiddle leaf fig')))
    expect(screen.getByText('Fiddle leaf fig')).toBeVisible()
    expect(await read()).toEqual({runs: before.runs + 1, roots: 1})

    root.unmount()
    expect(screen.queryByText('Fiddle leaf fig')).not.toBeInTheDocument()
    expect(await read()).toEqual({runs: before.runs + 2, roots: 0})
    container.remove()
  })
})
