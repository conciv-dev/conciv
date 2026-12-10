import {Show, type JSX} from 'solid-js'
import {Toast as Ark, Toaster as ArkToaster, createToaster, type CreateToasterReturn} from '@ark-ui/solid/toast'
import XIcon from 'lucide-solid/icons/x'
import {nativeFocusPart} from './native-focus.js'

const ROOT =
  'relative w-80 max-w-viewport flex flex-col gap-1 items-start py-3 pl-3.5 pr-9 rounded-chat-surface-md bg-base color-base border border-base shadow-lg translate-x-$x translate-y-$y scale-$scale z-$z-index h-$height opacity-$opacity trans-toast data-type-error:border-error data-type-success:border-success'
const TITLE = 'text-chat-md font-chat color-base'
const DESCRIPTION = 'text-chat-sm color-muted'
const CLOSE =
  'absolute top-1.5 right-1.5 inline-flex items-center justify-center text-chat-sm leading-5 pad-optical-1 svg:icon-line border border-transparent rounded-chat-surface-sm color-faint cursor-pointer hover:color-base hover:bg-active focus-ring'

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
