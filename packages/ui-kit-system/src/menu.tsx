import {cn} from './utils/cn.js'
import * as menu from '@zag-js/menu'
import {POPUP_IN} from './popup-classes.js'
import {CAP_TEXT, CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {layeredPositioner} from './layered-positioner.js'
import {Menu as Ark, type MenuOpenChangeDetails} from '@ark-ui/solid/menu'
import {type ComponentProps, createMemo, mergeProps, splitProps} from 'solid-js'
import {type ChangeDetails, connectLayer, useMachine} from './agent/use-machine.js'
import {LIST_PANEL, LIST_PANEL_GROUP_LABEL, LIST_PANEL_ITEM} from './list-panel.js'

function withParentFocus(machine: menu.Machine): menu.Machine {
  const actions = machine.implementations?.actions
  return {
    ...machine,
    implementations: {
      ...machine.implementations,
      actions: {
        ...actions,
        focusTrigger(params) {
          const {context, event} = params
          const close = event.type === 'CONTROLLED.CLOSE' ? event.previousEvent : event
          if (context.get('isSubmenu') && close?.type === 'CLOSE' && close.focusVisible === true)
            return actions?.focusParentMenu?.(params)
          actions?.focusTrigger?.(params)
        },
      },
    },
  }
}

const menuMachine = {...menu, machine: withParentFocus(menu.machine), described: describeAnatomy(menu.anatomy.build())}

const POSITIONER = 'flex flex-col'
const CONTENT = `not-data-open:hidden data-open:flex flex-col min-h-0 max-h-[min(var(--available-height,100vh),calc(50dvh-2rem))] overflow-y-auto ${POPUP_IN} ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} row-optical-2 data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed`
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
  const api = createMemo(() => connectLayer(menuMachine, service))
  return <Ark.RootProvider value={{api: api, service: service}} {...rest} />
}

const Positioner = layeredPositioner(Ark, POSITIONER)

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
