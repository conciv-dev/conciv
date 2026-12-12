import {createMemo, mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {
  Select as Ark,
  type CollectionItem,
  type SelectOpenChangeDetails,
  type SelectRootComponentProps,
  type SelectValueChangeDetails,
} from '@ark-ui/solid/select'
import * as select from '@zag-js/select'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {CapText} from './cap-text.js'
import {FIELD_LABEL, FIELD_SURFACE} from './input-classes.js'
import {nativeFocusPart} from './native-focus.js'
import {LIST_GROUP_LABEL, LIST_OPTION, LIST_OPTIONS} from './popup-classes.js'

const TRIGGER = `flex items-center justify-between pad-optical-1.5 svg:icon-line ${FIELD_SURFACE} leading-5 border-solid cursor-pointer trans-colors focus-ring data-open:border-primary-edge data-[invalid]:border-error data-[invalid]:ring-3 data-[invalid]:ring-error-soft data-readonly:bg-hover data-readonly:color-muted data-readonly:cursor-default data-disabled:opacity-50 data-disabled:cursor-not-allowed`
const ITEM = `${LIST_OPTION} color-muted data-checked:color-primary`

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
    machine: select,
    props: machineProps,
    agent: {actions: ['setOpen', 'setValue', 'clearValue'], closed: true},
  })
  const api = createMemo(() => select.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeTrigger {...rest} class={`${TRIGGER}  ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${LIST_OPTIONS}  ${local.class ?? ''}`} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={`cap-text ${local.class ?? ''}`} />
}

function ValueText(props: ComponentProps<typeof Ark.ValueText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ValueText {...rest} class={`cap-text ${local.class ?? ''}`} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={`${LIST_GROUP_LABEL}  ${local.class ?? ''}`} />
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={`${FIELD_LABEL}  ${local.class ?? ''}`} />
}

export const Select = {...Ark, Root, Trigger, ValueText, Content, Item, ItemText, ItemGroupLabel, Label}
export {createListCollection} from '@ark-ui/solid/select'
