import {mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {Menu as Ark, type MenuOpenChangeDetails} from '@ark-ui/solid/menu'
import * as menu from '@zag-js/menu'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'
import {LIST_PANEL, LIST_PANEL_GROUP_LABEL, LIST_PANEL_ITEM} from './list-panel.js'

const POSITIONER = 'flex flex-col'
const CONTENT = `hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-combo ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} data-[highlighted]:bg-chat-fill-strong data-[highlighted]:text-chat-text data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed`
const ITEM_GROUP_LABEL = LIST_PANEL_GROUP_LABEL
const SEPARATOR = 'h-px my-1 border-0 bg-chat-line'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

const agent = defineAgent({
  name: 'menu',
  anatomy: menu.anatomy,
  machine: menu.machine,
  connect: menu.connect,
  actions: ['setOpen'],
  defaults: {open: false},
  props: menu.props,
})

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'onOpenChange'> & {
  onOpenChange?: (details: MenuOpenChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, menu.props)
  const machineProps = mergeProps(machine, {
    get positioning(): menu.PositioningOptions {
      return {strategy: 'fixed', placement: 'bottom-start', gutter: 4, fitViewport: true, ...machine.positioning}
    },
  })
  const menuAgent = useAgent({agent, props: machineProps})
  return <Ark.RootProvider value={{api: menuAgent.api, service: menuAgent.service}} {...rest} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Positioner {...rest} class={[POSITIONER, local.class].filter(Boolean).join(' ')} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={[CONTENT, local.class].filter(Boolean).join(' ')} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={[ITEM, local.class].filter(Boolean).join(' ')} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={[ITEM_GROUP_LABEL, local.class].filter(Boolean).join(' ')} />
}

function Separator(props: ComponentProps<typeof Ark.Separator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Separator {...rest} class={[SEPARATOR, local.class].filter(Boolean).join(' ')} />
}

export const Menu = {...Ark, Root, Trigger, Positioner, Content, Item, ItemGroupLabel, Separator}
