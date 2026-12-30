import {cn} from './utils/cn.js'
import {CapText} from './cap-text.js'
import * as radioGroup from '@zag-js/radio-group'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {type ComponentProps, createMemo, mergeProps, splitProps} from 'solid-js'
import {
  SegmentGroup as Ark,
  segmentGroupAnatomy,
  type SegmentGroupRootProps,
  type SegmentGroupValueChangeDetails,
} from '@ark-ui/solid/segment-group'

const ROOT =
  'relative inline-flex items-center gap-0.5 p-0.5 rounded-md bg-hover border border-control data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-disabled:opacity-50'
const INDICATOR =
  'rounded-md bg-active border border-strong shadow-sm w-$width h-$height left-$left top-$top [--transition-timing-function:var(--ease-expo)] [--transition-duration:200ms] motion-reduce:[--transition-duration:0.01ms]'
const ITEM =
  'relative inline-flex items-center justify-center pad-optical-2 rounded-md text-sm font-sans color-faint whitespace-nowrap cursor-pointer select-none trans-color-bg hover:color-muted data-checked:color-base data-focus-visible:outline-focus data-focus-visible:outline-offset-2 data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const ITEM_TEXT = 'inline-flex items-center gap-1.5'
const LABEL = 'text-sm font-sans color-muted'

const segmentGroup = {
  ...radioGroup,
  anatomy: segmentGroupAnatomy,
  described: describeAnatomy(segmentGroupAnatomy.build()),
}

type RootProps = Omit<SegmentGroupRootProps, 'onValueChange'> & {
  onValueChange?: (details: SegmentGroupValueChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [local, machine, rest] = splitProps(props, ['class'], radioGroup.props)
  const machineProps = mergeProps(machine, {
    get orientation(): NonNullable<radioGroup.Props['orientation']> {
      return machine.orientation ?? 'horizontal'
    },
  })
  const service = useMachine({machine: segmentGroup, props: machineProps, agent: {actions: ['setValue'], closed: true}})
  const api = createMemo(() => radioGroup.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} class={cn(ROOT, local.class)} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={cn(INDICATOR, local.class)} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={cn(ITEM, local.class)} />
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.ItemText {...rest} class={cn(ITEM_TEXT, local.class)}>
      <CapText>{local.children}</CapText>
    </Ark.ItemText>
  )
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={cn(LABEL, local.class)} />
}

export const SegmentGroup = {
  ...Ark,
  Root,
  Indicator,
  Item,
  ItemText,
  Label,
  ItemHiddenInput: nativeFocusPart(Ark.ItemHiddenInput, 'input'),
}
