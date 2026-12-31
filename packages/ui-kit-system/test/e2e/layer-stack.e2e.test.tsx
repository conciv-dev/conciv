import {Menu} from '../../src/menu.js'
import {createStore} from 'solid-js/store'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {createMemo, Show, untrack} from 'solid-js'
import {LayerStackProvider, useLayerStack} from '../../src/layer-stack.js'

describe('Escape ownership', () => {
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
      useLayerStack()?.enter(
        untrack(() => props.dismiss),
        createMemo(() => props.open),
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

  test('a positioner tracks its open layer and leaves nothing behind on unmount', async () => {
    const [state, setState] = createStore({show: true, open: false})
    const asked: boolean[] = []
    render(() => (
      <LayerStackProvider>
        <Ask onAsk={(answer) => asked.push(answer)} />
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
    setState('open', true)
    await userEvent.click(ask)
    expect(asked).toEqual([false, true])
    expect(untrack(() => state.open)).toBe(false)
    setState('open', true)
    setState('show', false)
    await userEvent.click(ask)
    expect(asked).toEqual([false, true, false])
  })
})
