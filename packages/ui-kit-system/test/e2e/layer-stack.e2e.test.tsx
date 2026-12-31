import {Menu} from '../../src/menu.js'
import {createStore} from 'solid-js/store'
import {Tooltip} from '../../src/tooltip.js'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {createMemo, Show, untrack} from 'solid-js'
import {render, screen} from '@solidjs/testing-library'
import {Popover, usePopover} from '../../src/popover.js'
import {createListCollection} from '../../src/select.js'
import {EnvironmentProvider} from '../../src/environment.js'
import {AnchoredListbox} from '../../src/anchored-listbox.js'
import type {ChangeDetails} from '../../src/agent/use-machine.js'
import {createEventListener} from '@solid-primitives/event-listener'
import {LayerStackProvider, useLayerStack} from '../../src/layer-stack.js'
import {FloatingPanel, useFloatingPanel} from '../../src/floating-panel.js'

describe('Escape ownership', () => {
  function LaterListener(props: {onEscape: () => void}) {
    createEventListener(
      document,
      'keydown',
      (event) => {
        if (event.key === 'Escape') props.onEscape()
      },
      {capture: true},
    )
    return null
  }
  function Ask(props: {onAsk: (answer: boolean) => void}) {
    const stack = useLayerStack()
    if (!stack) throw new Error('Missing layer stack')
    return (
      <button type="button" onClick={() => props.onAsk(stack.escape())}>
        ask
      </button>
    )
  }

  test('a layer leaves no entry when it unmounts without closing, and escape finds nothing after', async () => {
    function Entering(props: {dismiss: () => void; open: boolean}) {
      const isOpen = createMemo(() => props.open)
      useLayerStack()?.enter(
        untrack(() => props.dismiss),
        {ownsEscape: false, isOpen},
      )
      return null
    }

    const seen: boolean[] = []
    const dismissed: string[] = []
    const [state, setState] = createStore({show: true, inner: true})
    render(() => (
      <LayerStackProvider>
        <Ask onAsk={(answer) => seen.push(answer)} />
        <Show when={state.show}>
          <Entering open dismiss={() => dismissed.push('outer')} />
          <Entering
            open={state.inner}
            dismiss={() => {
              dismissed.push('inner')
              setState('inner', false)
            }}
          />
        </Show>
      </LayerStackProvider>
    ))
    const ask = page.getByRole('button', {name: 'ask'})
    await userEvent.click(ask)
    setState('inner', true)
    await userEvent.click(ask)
    setState('show', false)
    await userEvent.click(ask)
    expect(seen).toEqual([true, true, false])
    expect(dismissed).toEqual(['inner', 'inner'])
  })

  test('a resize takes Escape before an open menu, which leaves nothing behind on unmount', async () => {
    function Resize() {
      const panel = useFloatingPanel({open: true})
      return (
        <FloatingPanel.RootProvider value={panel}>
          <FloatingPanel.ResizeTrigger axis="e" role="separator" aria-label="Resize panel">
            Resize
          </FloatingPanel.ResizeTrigger>
          <Show when={panel().resizing}>Resizing</Show>
        </FloatingPanel.RootProvider>
      )
    }

    const [state, setState] = createStore({show: true, open: false})
    const asked: boolean[] = []
    render(() => (
      <LayerStackProvider>
        <Ask onAsk={(answer) => asked.push(answer)} />
        <Resize />
        <Show when={state.show}>
          <Menu.Root
            onInteractOutside={(event) => event.preventDefault()}
            open={state.open}
            onOpenChange={(details) => setState('open', details.open)}
          >
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Positioner>
              <Menu.Content>
                <Menu.Item value="copy">Copy</Menu.Item>
              </Menu.Content>
            </Menu.Positioner>
          </Menu.Root>
        </Show>
      </LayerStackProvider>
    ))
    const ask = page.getByRole('button', {name: 'ask'})
    await userEvent.click(ask)
    setState('show', false)
    await userEvent.pointer([{target: page.getByRole('separator', {name: 'Resize panel'}), keys: '[MouseLeft>]'}])
    await screen.findByText('Resizing')
    setState({show: true, open: true})
    await screen.findByRole('menuitem', {name: 'Copy'})
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText('Resizing')).not.toBeInTheDocument()
    expect(untrack(() => state.open)).toBe(true)
    await userEvent.keyboard('{Escape}')
    expect(untrack(() => state.open)).toBe(false)
    await userEvent.pointer([{keys: '[/MouseLeft]'}])
    setState('open', true)
    await userEvent.click(ask)
    expect(asked).toEqual([false, true])
    expect(untrack(() => state.open)).toBe(false)
    setState('open', true)
    setState('show', false)
    await userEvent.click(ask)
    expect(asked).toEqual([false, true, false])
  })

  test('document capture dismisses an open Menu before zag and passes the next Escape through', async () => {
    const seen: string[] = []
    const closed: ChangeDetails[] = []
    render(() => (
      <LayerStackProvider>
        <LaterListener onEscape={() => seen.push('later')} />
        <Menu.Root
          onEscapeKeyDown={() => seen.push('zag')}
          onOpenChange={({open}, change) => {
            seen.push(open ? 'open' : 'closed')
            if (!open) closed.push(change)
          }}
        >
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.Item value="copy">Copy</Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      </LayerStackProvider>
    ))
    await userEvent.click(page.getByRole('button', {name: 'Actions'}))
    await screen.findByRole('menuitem', {name: 'Copy'})
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual(['open', 'closed'])
    expect(closed).toMatchObject([{reason: 'escape-key', source: 'keyboard', event: {type: 'keydown', key: 'Escape'}}])
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual(['open', 'closed', 'later'])
  })

  test('the controlled slash list dismisses once and the next Escape reaches the editor', async () => {
    const [state, setState] = createStore({show: true})
    const seen: string[] = []
    render(() => (
      <EnvironmentProvider>
        <input
          aria-label="Editor"
          onKeyDown={(event) => {
            if (event.key === 'Escape') seen.push('editor')
          }}
        />
        <Show when={state.show}>
          <AnchoredListbox.Root
            anchor={{x: 0, y: 0, width: 10, height: 10}}
            collection={createListCollection({items: ['Deploy']})}
            onSelect={(value) => seen.push(value)}
            onDismiss={() => {
              seen.push('list')
              setState('show', false)
            }}
          >
            <AnchoredListbox.Label>Actions</AnchoredListbox.Label>
            <AnchoredListbox.Content>
              <AnchoredListbox.Item item="Deploy" name="Deploy">
                Deploy
              </AnchoredListbox.Item>
            </AnchoredListbox.Content>
          </AnchoredListbox.Root>
        </Show>
      </EnvironmentProvider>
    ))
    await userEvent.click(page.getByRole('textbox', {name: 'Editor'}))
    await screen.findByRole('option', {name: 'Deploy'})
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual(['list'])
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual(['list', 'editor'])
  })

  test('a tooltip fading out after Escape lets the next Escape through', async () => {
    const seen: string[] = []
    render(() => (
      <EnvironmentProvider>
        <LaterListener onEscape={() => seen.push('Escape')} />
        <Tooltip.Root openDelay={0}>
          <Tooltip.Trigger>Copy</Tooltip.Trigger>
          <Tooltip.Content>Copy text</Tooltip.Content>
        </Tooltip.Root>
      </EnvironmentProvider>
    ))
    await userEvent.hover(page.getByRole('button', {name: 'Copy'}))
    await screen.findByRole('tooltip')
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual([])
    await userEvent.keyboard('{Escape}')
    expect(seen).toEqual(['Escape'])
  })

  test('a menu renders standalone and leaves the stack empty after fifty opens and closes', async () => {
    const [state, setState] = createStore({show: false})
    let stack: ReturnType<typeof useLayerStack>
    function Actions() {
      stack = useLayerStack()
      return (
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.Item value="copy">Copy</Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      )
    }
    const entryCount = () => stack?.state.entries.length
    render(() => (
      <LayerStackProvider>
        <Show when={state.show}>
          <Actions />
        </Show>
      </LayerStackProvider>
    ))
    for (let cycle = 0; cycle < 50; cycle++) {
      setState('show', true)
      expect(entryCount()).toBe(1)
      setState('show', false)
      expect(entryCount()).toBe(0)
    }
    expect(stack?.state.issued).toBe(50)
    render(() => <Actions />)
    expect(stack).toBeUndefined()
    await screen.findByRole('menuitem', {name: 'Copy'})
  })

  test('a hundred ordinary keys do not consult or change the open stack', async () => {
    let reads = 0
    let dismissals = 0
    let stack: ReturnType<typeof useLayerStack>
    function Probe() {
      stack = useLayerStack()
      stack?.enter(
        () => {
          dismissals++
        },
        {
          ownsEscape: false,
          isOpen: () => {
            reads++
            return true
          },
        },
      )
      return <input aria-label="Editor" />
    }
    render(() => (
      <LayerStackProvider>
        <Probe />
      </LayerStackProvider>
    ))
    const state = stack?.state
    const entry = state?.entries[0]
    expect(state?.entries).toHaveLength(1)
    const keys = 'a'.repeat(100)
    await userEvent.click(page.getByRole('textbox', {name: 'Editor'}))
    await userEvent.keyboard(keys)
    expect(screen.getByRole('textbox', {name: 'Editor'})).toHaveValue(keys)
    expect(reads).toBe(0)
    expect(dismissals).toBe(0)
    expect(stack?.state).toBe(state)
    expect(stack?.state.entries[0]).toBe(entry)
    await userEvent.keyboard('{Escape}')
    expect(reads).toBe(1)
    expect(dismissals).toBe(1)
  })

  test('a popover can clear a search on the first Escape and close on the second', async () => {
    function Search() {
      const [state, setState] = createStore({query: 'opus'})
      const api = usePopover({
        onEscapeKeyDown: (event) => {
          if (!state.query) return
          event.preventDefault()
          setState('query', '')
        },
      })
      return (
        <Popover.RootProvider value={api}>
          <Popover.Trigger>Models</Popover.Trigger>
          <Popover.Positioner>
            <Popover.Content aria-label="Models">
              <input aria-label="Search" value={state.query} />
            </Popover.Content>
          </Popover.Positioner>
        </Popover.RootProvider>
      )
    }
    render(() => (
      <LayerStackProvider>
        <Search />
      </LayerStackProvider>
    ))
    await userEvent.click(page.getByRole('button', {name: 'Models'}))
    await screen.findByRole('textbox', {name: 'Search'})
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('textbox', {name: 'Search'})).toHaveValue('')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', {name: 'Models'})).not.toBeInTheDocument()
  })
})
