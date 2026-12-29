import {log} from 'evlog'
import {describe, expect, it} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import type {TreeNode} from '../../src/page-introspect-types.js'
import {connectSolid} from '../../src/solid/connect.js'
import {detectSolidHost} from '../../src/solid/detect.js'
import type {SolidHost} from '../../src/solid/types.js'
import {mountSolidHost} from '../fixtures/solid-host.js'

describe('reading a Solid 1 host', () => {
  const solidHost = (): SolidHost => {
    const detected = detectSolidHost()
    if (detected.kind !== 'host') throw new Error(`the test page is not a Solid host: ${detected.kind}`)
    return detected.host
  }

  const refAdder = (): ((el: Element) => string) => {
    const refs = new Map<Element, string>()
    return (el) => {
      const held = refs.get(el)
      if (held !== undefined) return held
      const ref = `e${refs.size + 1}`
      refs.set(el, ref)
      return ref
    }
  }

  const componentNames = (nodes: readonly TreeNode[]): string[] =>
    nodes.flatMap((node) => [node.component, ...componentNames(node.children)])

  const hostContainer = (): HTMLElement => {
    const container = document.createElement('div')
    document.body.append(container)
    return container
  }

  it('names the components, maps an element and writes a signal', async () => {
    const addRef = refAdder()
    const container = hostContainer()
    const {introspector} = await connectSolid(solidHost(), log)
    mountSolidHost(container)

    const tree = await introspector.tree(container, addRef)
    const names = componentNames(tree.nodes)
    expect(names).toEqual(expect.arrayContaining(['App', 'Panel', 'RowList', 'For', 'Row']))
    expect(names.some((name) => name.startsWith('[solid-refresh]'))).toBe(false)

    const heading = await introspector.locate(screen.getByRole('heading', {name: 'Panel'}), addRef)
    expect(heading).toMatchObject({component: 'Panel', exact: true, frames: []})
    expect(heading?.stack).toEqual(['Panel', 'App'])

    const row = await introspector.locate(screen.getByText('alpha'), addRef)
    expect(row).toMatchObject({component: 'Row'})

    const note = await introspector.locate(screen.getByText('a note beside the panel'), addRef)
    expect(note).toMatchObject({component: 'Show', exact: true})

    const ownOutput = await introspector.locate(screen.getByText('rendered by App itself'), addRef)
    expect(ownOutput).toMatchObject({component: 'App', exact: false})

    const button = screen.getByRole('button', {name: 'Count is 0'})
    const inspected = await introspector.inspect(button)
    expect(inspected).toMatchObject({component: 'Panel', hooks: []})
    expect(inspected?.state).toEqual([
      {name: null, value: 0, editable: true},
      {name: null, value: {text: 'Panel'}, editable: false},
    ])

    expect(await introspector.override(button, 'state', [0], 4242)).toEqual({ok: true})
    await expect.element(page.getByRole('button', {name: 'Count is 4242'})).toBeVisible()

    const second = within(container).getByText('second of the pair')
    expect(await introspector.locate(second, addRef)).toMatchObject({component: 'Pair'})
    expect(componentNames((await introspector.tree(second, addRef)).nodes)).toContain('Pair')
  })

  it('answers an empty tree, with a reason, before any owner has been created', async () => {
    const container = hostContainer()
    mountSolidHost(container)
    const {introspector} = await connectSolid(solidHost(), log)

    expect(await introspector.tree(container, refAdder())).toEqual({
      nodes: [],
      truncated: 0,
      reason: 'no owners seen yet',
    })
  })

  it('stops reading the page once its connection is disposed, and leaves another connection reading', async () => {
    const container = hostContainer()
    const abandoned = await connectSolid(solidHost(), log)
    const kept = await connectSolid(solidHost(), log)
    abandoned.dispose()
    mountSolidHost(container)

    expect(await abandoned.introspector.tree(container, refAdder())).toEqual({
      nodes: [],
      truncated: 0,
      reason: 'no owners seen yet',
    })
    expect(componentNames((await kept.introspector.tree(container, refAdder())).nodes)).toContain('App')
  })

  it('still names the first row of a list longer than the owner buffer', async () => {
    const labels = Array.from({length: 3_000}, (_, at) => `row ${at + 1}`)
    const container = hostContainer()
    const {introspector} = await connectSolid(solidHost(), log)
    mountSolidHost(container, labels)

    const first = await introspector.locate(within(container).getByText('row 1'), refAdder())
    expect(first).toMatchObject({component: 'Row'})
  })
})
