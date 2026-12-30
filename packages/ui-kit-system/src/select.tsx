import {cn} from './utils/cn.js'
import * as select from '@zag-js/select'
import {POPUP_IN} from './popup-classes.js'
import {LayerPortal} from './layer-portal.js'
import {CAP_TEXT, CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {type ComponentProps, createMemo, mergeProps, splitProps} from 'solid-js'
import {
  Select as Ark,
  type CollectionItem,
  type SelectOpenChangeDetails,
  type SelectRootComponentProps,
  type SelectValueChangeDetails,
} from '@ark-ui/solid/select'

const selectMachine = {...select, described: describeAnatomy(select.anatomy.build())}

const TRIGGER =
  'flex items-center justify-between w-full pad-optical-1.5 rounded-lg bg-sunken color-base text-sm leading-5 font-sans border border-solid border-control cursor-pointer trans-border focus-ring data-open:border-primary-edge data-invalid:border-error data-invalid:ring-3 data-invalid:ring-error-soft data-readonly:bg-hover data-readonly:color-muted data-readonly:cursor-default data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const CONTENT = `not-data-open:hidden data-open:flex ${POPUP_IN} flex-col gap-0.5 z-dropdown min-w-$reference-width max-h-[min(var(--available-height,100vh),calc(var(--spacing)*56))] overflow-y-auto rounded-lg bg-base color-base border border-base shadow-lg p-1 text-sm optical-inset-2 font-sans focus-visible:outline-none`
const ITEM =
  'flex items-center justify-between pad-optical-2 rounded-md text-sm color-muted cursor-pointer select-none outline-none data-highlighted:bg-active data-highlighted:color-base data-checked:color-primary data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const ITEM_GROUP_LABEL = 'py-1.5 px-optical-inset text-xs font-sans color-faint uppercase tracking-wide'
const LABEL = 'text-sm color-muted font-sans'

type RootProps<Item extends CollectionItem> = SelectRootComponentProps<
  Item,
  {
    onValueChange?: (details: SelectValueChangeDetails<Item>, change: ChangeDetails) => void
    onOpenChange?: (details: SelectOpenChangeDetails, change: ChangeDetails) => void
  }
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, select.props)
  const machineProps = mergeProps(machine, {
    get positioning(): select.PositioningOptions {
      return {strategy: 'fixed', placement: 'bottom-start', gutter: 4, ...machine.positioning}
    },
  })
  const service = useMachine({
    machine: selectMachine,
    props: machineProps,
    agent: {actions: ['setOpen', 'setValue', 'clearValue'], closed: true},
  })
  const api = createMemo(() => select.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeTrigger {...rest} class={cn(TRIGGER, local.class)} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  return (
    <LayerPortal>
      <Ark.Positioner {...props} />
    </LayerPortal>
  )
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content data-layer="dropdown" {...rest} class={cn(CONTENT, local.class)} />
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

function ValueText(props: ComponentProps<typeof Ark.ValueText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ValueText {...rest} class={cn(CAP_TEXT, local.class)} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={cn(ITEM_GROUP_LABEL, local.class)} />
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={cn(LABEL, local.class)} />
}

export const Select = {...Ark, Root, Trigger, Positioner, ValueText, Content, Item, ItemText, ItemGroupLabel, Label}
export {createListCollection} from '@ark-ui/solid/select'
