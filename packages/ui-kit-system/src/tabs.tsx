import {splitProps, type ComponentProps} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createElementSize} from '@solid-primitives/resize-observer'
import {Tabs as Ark} from '@ark-ui/solid/tabs'
import {nativeFocusPart} from './native-focus.js'

const LIST =
  'relative flex data-[orientation=horizontal]:items-center data-[orientation=horizontal]:gap-1 data-[orientation=horizontal]:border-b data-[orientation=horizontal]:border-chat-line data-[orientation=vertical]:flex-col data-[orientation=vertical]:shrink-0 data-[orientation=vertical]:gap-0.5 data-[orientation=vertical]:w-37.5 data-[orientation=vertical]:py-2.5 data-[orientation=vertical]:px-2 data-[orientation=vertical]:overflow-x-hidden data-[orientation=vertical]:overflow-y-auto data-[orientation=vertical]:[scrollbar-width:none] data-[orientation=vertical]:[border-inline-end:1px_solid_var(--chat-line-soft)]'
const TRIGGER =
  'relative items-center font-chat cursor-pointer data-[orientation=horizontal]:inline-flex data-[orientation=horizontal]:gap-1.5 data-[orientation=horizontal]:py-1.5 data-[orientation=horizontal]:px-3 data-[orientation=horizontal]:text-[0.8125rem] data-[orientation=horizontal]:leading-5 data-[orientation=horizontal]:text-chat-text-3 data-[orientation=horizontal]:select-none data-[orientation=horizontal]:trans-btn data-[orientation=horizontal]:hover:text-chat-text-2 data-[orientation=horizontal]:data-[selected]:text-chat-text data-[orientation=horizontal]:focus-ring data-[orientation=horizontal]:disabled:opacity-50 data-[orientation=horizontal]:disabled:cursor-not-allowed data-[orientation=vertical]:z-1 data-[orientation=vertical]:flex data-[orientation=vertical]:shrink-0 data-[orientation=vertical]:gap-2.25 data-[orientation=vertical]:py-2 data-[orientation=vertical]:px-2.5 data-[orientation=vertical]:rounded-chat-sm data-[orientation=vertical]:bg-transparent data-[orientation=vertical]:[border:none] data-[orientation=vertical]:text-[0.78125rem] data-[orientation=vertical]:font-medium data-[orientation=vertical]:whitespace-nowrap data-[orientation=vertical]:text-start data-[orientation=vertical]:text-chat-text-2 data-[orientation=vertical]:hover:text-chat-text-hi data-[orientation=vertical]:data-[selected]:text-chat-text-hi data-[orientation=vertical]:data-[focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] data-[orientation=vertical]:data-[focus-visible]:[outline-offset:-0.125rem] [&[data-orientation=vertical]>svg]:size-3.75 [&[data-orientation=vertical]>svg]:shrink-0 [&[data-orientation=vertical][data-selected]>svg]:text-chat-accent'
const CONTENT = 'data-[orientation=horizontal]:pt-3 focus-visible:outline-none'
const INDICATOR =
  'data-[orientation=horizontal]:absolute data-[orientation=horizontal]:bottom-0 data-[orientation=horizontal]:h-0.5 data-[orientation=horizontal]:bg-chat-accent data-[orientation=horizontal]:[width:var(--width)] data-[orientation=horizontal]:[left:var(--left)] data-[orientation=horizontal]:[--transition-duration:240ms] data-[orientation=horizontal]:[--transition-timing-function:var(--chat-ease-expo)] data-[orientation=horizontal]:motion-reduce:[--transition-duration:0ms] data-[orientation=vertical]:rounded-chat-sm data-[orientation=vertical]:bg-chat-fill-strong data-[orientation=vertical]:[left:var(--left)] data-[orientation=vertical]:[top:var(--top)] data-[orientation=vertical]:[width:var(--width)] data-[orientation=vertical]:[height:var(--height)] data-[orientation=vertical]:[--transition-duration:var(--chat-duration-slow)] data-[orientation=vertical]:[--transition-timing-function:var(--chat-ease-expo)] data-[orientation=vertical]:before:content-[""] data-[orientation=vertical]:before:absolute data-[orientation=vertical]:before:start-0 data-[orientation=vertical]:before:top-1.25 data-[orientation=vertical]:before:bottom-1.25 data-[orientation=vertical]:before:w-0.5 data-[orientation=vertical]:before:rounded-chat-pill data-[orientation=vertical]:before:bg-chat-accent'

const RAIL_MIN_WIDTH = 448

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'orientation' | 'ref'> & {
  orientation?: 'horizontal' | 'vertical' | 'responsive'
}

function Root(props: RootProps) {
  const [local, rest] = splitProps(props, ['orientation'])
  const [root, setRoot] = createStore<{element?: HTMLDivElement}>({})
  const size = createElementSize(() => root.element)
  const orientation = () => {
    if (local.orientation !== 'responsive') return local.orientation
    return (size.width ?? 0) >= RAIL_MIN_WIDTH ? 'vertical' : 'horizontal'
  }
  return <Ark.Root {...rest} ref={(element) => setRoot('element', element)} orientation={orientation()} />
}

function List(props: ComponentProps<typeof Ark.List>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.List {...rest} class={`${LIST}  ${local.class ?? ''}`} />
}

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeTrigger {...rest} class={`${TRIGGER}  ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={`${INDICATOR}  ${local.class ?? ''}`} />
}

export const Tabs = Object.assign({}, Ark, {Root, List, Trigger, Content, Indicator})

export const TabsPrimitive = Object.assign({}, Ark, {Trigger: NativeTrigger})
