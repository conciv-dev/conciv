import {cn} from './utils/cn.js'
import * as tabs from '@zag-js/tabs'
import {CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ComponentProps, createMemo, splitProps} from 'solid-js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {Tabs as Ark, type TabsRootProps, type TabsValueChangeDetails} from '@ark-ui/solid/tabs'

const tabsMachine = {...tabs, described: describeAnatomy(tabs.anatomy.build())}

const LIST = 'relative flex items-center gap-1 border-b border-base'
const TRIGGER =
  'relative inline-flex items-center pad-optical-1.75 text-sm leading-5 font-sans color-faint cursor-pointer select-none trans-press press-scale hover:color-muted data-selected:color-base focus-ring disabled:opacity-50 disabled:cursor-not-allowed'
const ROOT = 'flex flex-col gap-3 data-[orientation=vertical]:flex-row'
const CONTENT = 'focus-visible:outline-none'
const INDICATOR =
  'absolute bottom-0 h-0.5 bg-primary-edge w-$width left-$left [--transition-timing-function:var(--ease-expo)] [--transition-duration:240ms] motion-reduce:[--transition-duration:0ms]'

type RootProps = Omit<TabsRootProps, 'onValueChange'> & {
  onValueChange?: (details: TabsValueChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [machine, local, rest] = splitProps(props, tabs.props, ['class'])
  const service = useMachine({
    machine: tabsMachine,
    props: machine,
    agent: {actions: ['setValue'], closed: true, reveals: true},
  })
  const api = createMemo(() => tabs.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} class={cn(ROOT, local.class)} />
}

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function List(props: ComponentProps<typeof Ark.List>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.List {...rest} class={cn(LIST, local.class)} />
}

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <NativeTrigger {...rest} class={cn(TRIGGER, local.class)}>
      <CapText>{local.children}</CapText>
    </NativeTrigger>
  )
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={cn(CONTENT, local.class)} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={cn(INDICATOR, local.class)} />
}

export const Tabs = {...Ark, Root, List, Trigger, Content, Indicator}

export const TabsPrimitive = {...Ark, Root, Trigger: NativeTrigger}
