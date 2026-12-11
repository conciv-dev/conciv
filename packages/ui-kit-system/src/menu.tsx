import {createMemo, mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {Menu as Ark, type MenuOpenChangeDetails} from '@ark-ui/solid/menu'
import * as menu from '@zag-js/menu'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {CAP_TEXT, CapText} from './cap-text.js'
import {OPEN_POPUP_ANIMATION} from './control-classes.js'
import {LIST_PANEL, LIST_PANEL_GROUP_LABEL, LIST_PANEL_ITEM} from './list-panel.js'

const POSITIONER = 'flex flex-col'
const CONTENT = `hidden data-open:flex flex-col min-h-0 ${OPEN_POPUP_ANIMATION} ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed`
const ITEM_INDICATOR = 'ms-auto hidden data-checked:inline-flex color-primary'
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
      return {strategy: 'fixed', placement: 'bottom-start', gutter: 4, fitViewport: true, ...machine.positioning}
    },
  })
  const service = useMachine({machine: menu, props: machineProps, agent: {actions: ['setOpen']}})
  const api = createMemo(() => menu.connect(service, service.normalize))
  return <Ark.RootProvider value={{api: api, service: service}} {...rest} />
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
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={[ITEM, local.class].filter(Boolean).join(' ')}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={[CAP_TEXT, local.class].filter(Boolean).join(' ')} />
}

function RadioItem(props: ComponentProps<typeof Ark.RadioItem>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.RadioItem {...rest} class={[ITEM, local.class].filter(Boolean).join(' ')} />
}

function CheckboxItem(props: ComponentProps<typeof Ark.CheckboxItem>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.CheckboxItem {...rest} class={[ITEM, local.class].filter(Boolean).join(' ')} />
}

function ItemIndicator(props: ComponentProps<typeof Ark.ItemIndicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemIndicator {...rest} class={[ITEM_INDICATOR, local.class].filter(Boolean).join(' ')} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={[ITEM_GROUP_LABEL, local.class].filter(Boolean).join(' ')} />
}

function Separator(props: ComponentProps<typeof Ark.Separator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Separator {...rest} class={[SEPARATOR, local.class].filter(Boolean).join(' ')} />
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
