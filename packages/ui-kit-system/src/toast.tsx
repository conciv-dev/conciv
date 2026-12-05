import {Show, type JSX} from 'solid-js'
import {Toast as Ark, Toaster as ArkToaster, createToaster, type CreateToasterReturn} from '@ark-ui/solid/toast'
import XIcon from 'lucide-solid/icons/x'
import {nativeFocusPart} from './native-focus.js'

const ROOT =
  'relative w-80 max-w-viewport flex flex-col gap-1 items-start py-3 pl-3.5 pr-9 rounded-chat-surface-md bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg translate-x-$x translate-y-$y scale-$scale z-$z-index h-$height opacity-$opacity trans-toast data-type-error:border-chat-danger data-type-success:border-chat-success'
const TITLE = 'text-chat-md font-chat text-chat-text-hi'
const DESCRIPTION = 'text-chat-sm text-chat-text-2'
const CLOSE =
  'absolute top-1.5 right-1.5 inline-flex items-center justify-center text-chat-sm leading-5 pad-optical-1 svg:icon-line border border-transparent rounded-chat-surface-sm text-chat-text-3 cursor-pointer hover:text-chat-text hover:bg-chat-fill-strong focus-ring'

type ToasterInstance = CreateToasterReturn

const ToastGroup = nativeFocusPart(ArkToaster, 'div')

function Toaster(props: {toaster: ToasterInstance}): JSX.Element {
  return (
    <ToastGroup toaster={props.toaster}>
      {(toast) => (
        <Ark.Root class={ROOT}>
          <Ark.Title class={TITLE}>{toast().title}</Ark.Title>
          <Show when={toast().description}>
            <Ark.Description class={DESCRIPTION}>{toast().description}</Ark.Description>
          </Show>
          <Ark.CloseTrigger class={CLOSE} aria-label="Dismiss notification">
            <XIcon />
          </Ark.CloseTrigger>
        </Ark.Root>
      )}
    </ToastGroup>
  )
}

export const Toast = Object.assign({}, Ark, {Toaster, createToaster})
export {ToastGroup, createToaster}
export type {ToasterInstance}
