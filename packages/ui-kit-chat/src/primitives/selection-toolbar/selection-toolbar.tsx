import {createMemo, createSignal, onMount, Show, splitProps, type Accessor, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {runClick} from '../util/run-click.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {useComposer} from '../../store/chat-context.js'
import {Primitive} from '../util/primitive.js'

export type SelectionInfo = {text: string; rect: DOMRect}

export function useSelectionToolbarInfo(): Accessor<SelectionInfo | null> {
  const [info, setInfo] = createSignal<SelectionInfo | null>(null)
  const update = () => {
    const selection = document.getSelection()
    const text = selection?.toString().trim() ?? ''
    if (!selection || text.length === 0 || selection.rangeCount === 0) {
      setInfo(null)
      return
    }
    setInfo({text, rect: selection.getRangeAt(0).getBoundingClientRect()})
  }
  onMount(() => {
    makeEventListener(document, 'selectionchange', update)
  })
  return info
}

function Root(props: JSX.HTMLAttributes<HTMLDivElement>): JSX.Element {
  const info = useSelectionToolbarInfo()
  return (
    <Show when={info()}>
      <Primitive.div {...props} />
    </Show>
  )
}

function Quote(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const composer = useComposer()
  const [machine, rest] = splitProps(props, ['id', 'type', 'disabled', 'onClick'])
  const quote = () => {
    const text = document.getSelection()?.toString().trim()
    if (text) composer.setText(`> ${text}\n\n`)
  }
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return machine.id
      },
      get ids() {
        return machine.id === undefined ? undefined : {root: machine.id}
      },
      get type() {
        return machine.type ?? 'button'
      },
      get disabled() {
        return machine.disabled
      },
      action: (event) => runClick({handler: machine.onClick, event, fallback: quote}),
    },
  })
  const api = createMemo(() => button.connect(service, normalizeProps))
  return (
    <button
      {...api().getRootProps()}
      aria-label="Quote selection"
      onMouseDown={(event) => event.preventDefault()}
      {...rest}
    />
  )
}

export const SelectionToolbar = Object.assign(Root, {Root, Quote})
