import {Show, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {Toast as Ark, Toaster as ArkToaster, createToaster, type CreateToasterReturn} from '@ark-ui/solid/toast'
import XIcon from 'lucide-solid/icons/x'
import {nativeFocusPart} from './native-focus.js'
import {calloutIcon, type CalloutTone} from './callout.js'
import {VIEWPORT_MAX_WIDTH} from './control-classes.js'

const ROOT = `relative w-80 ${VIEWPORT_MAX_WIDTH} grid-icon-body gap-y-1 items-start py-3 pl-3.5 pr-9 rounded-lg bg-base color-base border border-base shadow-lg translate-x-$x translate-y-$y scale-$scale z-toast-stack h-$height opacity-$opacity [transition:translate_400ms_var(--chat-ease),scale_400ms_var(--chat-ease),opacity_240ms_var(--chat-ease),height_400ms_var(--chat-ease)]`
const ICON = 'col-start-1 row-start-1 flex pe-2 text-sm svg:icon-line svg:block'
const TITLE = 'text-sm font-sans color-base'
const DESCRIPTION = 'text-xs color-muted'
const CLOSE =
  'absolute top-1.5 right-1.5 inline-flex items-center justify-center text-xs leading-5 pad-optical-1 svg:icon-line border border-transparent rounded-sm color-faint cursor-pointer hover:color-base hover:bg-active focus-ring'

type ToasterInstance = CreateToasterReturn

function statusTone(type: string | undefined): CalloutTone | undefined {
  if (type === 'error') return 'danger'
  if (type === 'success') return 'success'
  return undefined
}

function StatusIcon(props: {type: string | undefined}): JSX.Element {
  return (
    <Show when={statusTone(props.type)}>
      {(tone) => (
        <span aria-hidden="true" data-part="icon" class={`${ICON}  ${calloutIcon(tone()).icon}`}>
          <Dynamic component={calloutIcon(tone()).glyph} />
        </span>
      )}
    </Show>
  )
}

const ToastGroup = nativeFocusPart(ArkToaster, 'div')

function Toaster(props: {toaster: ToasterInstance}): JSX.Element {
  return (
    <ToastGroup toaster={props.toaster}>
      {(toast) => (
        <Ark.Root class={ROOT}>
          <StatusIcon type={toast().type} />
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
