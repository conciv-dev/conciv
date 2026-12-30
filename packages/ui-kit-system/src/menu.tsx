import {cn} from './utils/cn.js'
import * as menu from '@zag-js/menu'
import {POPUP_IN} from './popup-classes.js'
import {LayerPortal} from './layer-portal.js'
import {CAP_TEXT, CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {Menu as Ark, type MenuOpenChangeDetails} from '@ark-ui/solid/menu'
import {type ComponentProps, createMemo, mergeProps, splitProps} from 'solid-js'
import {LIST_PANEL, LIST_PANEL_GROUP_LABEL, LIST_PANEL_ITEM} from './list-panel.js'

const menuMachine = {...menu, described: describeAnatomy(menu.anatomy.build())}

const POSITIONER = 'flex flex-col'
const CONTENT = `not-data-open:hidden data-open:flex flex-col min-h-0 max-h-[min(var(--available-height,100vh),calc(50dvh-2rem))] overflow-y-auto ${POPUP_IN} ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed`
const ITEM_INDICATOR = 'ms-auto not-data-checked:hidden data-checked:inline-flex color-primary'
const ITEM_GROUP_LABEL = LIST_PANEL_GROUP_LABEL
const SEPARATOR = 'box-content h-px py-1 margin-reset border-0 bg-clip-content bg-active'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'onOpenChange'> & {
  onOpenChange?: (details: MenuOpenChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, menu.props)
  const machineProps = mergeProps(machine, {
    get positioning(): menu.PositioningOptions {
      return {strategy: 'fixed', placement: 'bottom-start', gutter: 4, ...machine.positioning}
    },
  })
  const service = useMachine({machine: menuMachine, props: machineProps, agent: {actions: ['setOpen']}})
  const api = createMemo(() => menu.connect(service, service.normalize))
  return <Ark.RootProvider value={{api: api, service: service}} {...rest} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <LayerPortal>
      <Ark.Positioner {...rest} class={cn(POSITIONER, local.class)} />
    </LayerPortal>
  )
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={cn(CONTENT, local.class)} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={cn(ITEM, local.class)}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={cn(CAP_TEXT, local.class)} />
}

function RadioItem(props: ComponentProps<typeof Ark.RadioItem>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.RadioItem {...rest} class={cn(ITEM, local.class)} />
}

function CheckboxItem(props: ComponentProps<typeof Ark.CheckboxItem>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.CheckboxItem {...rest} class={cn(ITEM, local.class)} />
}

function ItemIndicator(props: ComponentProps<typeof Ark.ItemIndicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemIndicator {...rest} class={cn(ITEM_INDICATOR, local.class)} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={cn(ITEM_GROUP_LABEL, local.class)} />
}

function Separator(props: ComponentProps<typeof Ark.Separator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Separator {...rest} class={cn(SEPARATOR, local.class)} />
}

export const Menu = {
  ...Ark,
  Root,
  Trigger,
  Positioner,
  Content,
  Item,
  ItemText,
  RadioItem,
  CheckboxItem,
  ItemIndicator,
  ItemGroupLabel,
  Separator,
}
