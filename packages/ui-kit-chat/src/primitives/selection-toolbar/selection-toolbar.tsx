import {createSignal, mergeProps, onMount, Show, splitProps, type Accessor, type JSX} from 'solid-js'
import {useButtonAgent} from '@conciv/ui-kit-system/agent'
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
  const buttonProps = mergeProps(
    {
      onClick: () => {
        const text = document.getSelection()?.toString().trim()
        if (text) composer.setText(`> ${text}\n\n`)
      },
    },
    machine,
  )
  const buttonMachine = useButtonAgent({props: buttonProps})
  return (
    <button
      {...buttonMachine.api().getRootProps()}
      aria-label="Quote selection"
      onMouseDown={(event) => event.preventDefault()}
      {...rest}
    />
  )
}

export const SelectionToolbar = Object.assign(Root, {Root, Quote})
