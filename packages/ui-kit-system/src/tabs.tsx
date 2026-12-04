import {createMemo, splitProps, type ComponentProps} from 'solid-js'
import {Tabs as Ark, type TabsRootProps, type TabsValueChangeDetails} from '@ark-ui/solid/tabs'
import * as tabs from '@zag-js/tabs'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {CapText} from './cap-text.js'

const LIST = 'relative flex items-center gap-1 border-b border-chat-line'
const TRIGGER =
  'relative inline-flex items-center pad-optical-1.75 [&_svg]:icon-line text-[0.8125rem] leading-5 font-chat text-chat-text-3 cursor-pointer select-none trans-btn hover:text-chat-text-2 data-[selected]:text-chat-text focus-ring disabled:opacity-50 disabled:cursor-not-allowed'
const ROOT = 'flex flex-col gap-3 data-[orientation=vertical]:flex-row'
const CONTENT = 'focus-visible:outline-none'
const INDICATOR =
  'absolute bottom-0 h-0.5 bg-chat-accent [width:var(--width)] [left:var(--left)] [--transition-duration:240ms] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]'

type RootProps = Omit<TabsRootProps, 'onValueChange'> & {
  onValueChange?: (details: TabsValueChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [machine, local, rest] = splitProps(props, tabs.props, ['class'])
  const service = useMachine({
    machine: tabs,
    props: machine,
    agent: {actions: ['setValue'], closed: true, reveals: true},
  })
  const api = createMemo(() => tabs.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} class={`${ROOT}  ${local.class ?? ''}`} />
}

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function List(props: ComponentProps<typeof Ark.List>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.List {...rest} class={`${LIST}  ${local.class ?? ''}`} />
}

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <NativeTrigger {...rest} class={`${TRIGGER}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </NativeTrigger>
  )
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={`${INDICATOR}  ${local.class ?? ''}`} />
}

export const Tabs = {...Ark, Root, List, Trigger, Content, Indicator}

export const TabsPrimitive = {...Ark, Root, Trigger: NativeTrigger}
