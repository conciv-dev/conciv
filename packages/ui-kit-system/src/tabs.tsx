import {createMemo, splitProps, type Accessor, type ComponentProps} from 'solid-js'
import {Tabs as Ark} from '@ark-ui/solid/tabs'
import * as tabs from '@zag-js/tabs'
import {normalizeProps, type PropTypes} from '@zag-js/solid'
import {computeAccessibleName} from 'dom-accessibility-api'
import {z} from 'zod'
import {nativeFocusPart} from './native-focus.js'
import {agentAction, agentService, rootMachineKeys, machineElement, useKitService, useMachineAgent} from './agent.js'

const LIST = 'relative flex items-center gap-1 border-b border-chat-line'
const TRIGGER =
  'relative inline-flex items-center gap-1.5 py-1.5 px-3 text-[0.8125rem] leading-5 font-chat text-chat-text-3 cursor-pointer select-none trans-btn hover:text-chat-text-2 data-[selected]:text-chat-text focus-ring disabled:opacity-50 disabled:cursor-not-allowed'
const CONTENT = 'pt-3 focus-visible:outline-none'
const INDICATOR =
  'absolute bottom-0 h-0.5 bg-chat-accent [width:var(--width)] [left:var(--left)] [--transition-duration:240ms] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0ms]'

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function useTabs(props: Partial<tabs.Props>): Accessor<tabs.Api<PropTypes>> {
  const service = useKitService(tabs.machine, () => ({
    ...props,
    onValueChange: (details: tabs.ValueChangeDetails) => {
      changed('value', details.value)
      props.onValueChange?.(details)
    },
  }))
  const api = createMemo(() => tabs.connect(service, normalizeProps))
  const agent = createMemo(() => tabs.connect(agentService(service), normalizeProps))
  const list = () => machineElement(service, api().getListProps().id)
  const changed = useMachineAgent(() => service, {
    kind: 'tabs',
    element: list,
    state: () => ({value: api().value}),
    items: () =>
      [...(list()?.querySelectorAll('[role=tab]') ?? [])]
        .filter((tab) => tab.closest('[role=tablist]') === list())
        .map((tab) => ({value: tab.getAttribute('data-value') ?? '', label: computeAccessibleName(tab)})),
    closed: true,
    actions: {
      setValue: agentAction(z.tuple([z.string()]), (value) => agent().setValue(value)),
      selectNext: agentAction(z.tuple([]), () => agent().selectNext()),
      selectPrev: agentAction(z.tuple([]), () => agent().selectPrev()),
    },
  })
  return api
}

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [machine, rest] = splitProps(props, rootMachineKeys(tabs.props))
  const api = useTabs(machine)
  return <Ark.RootProvider value={api} {...rest} />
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
