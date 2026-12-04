import {createMemo, mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {
  SegmentGroup as Ark,
  segmentGroupAnatomy,
  type SegmentGroupRootProps,
  type SegmentGroupValueChangeDetails,
} from '@ark-ui/solid/segment-group'
import * as radioGroup from '@zag-js/radio-group'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {CapText} from './cap-text.js'

const ROOT =
  'relative inline-flex items-center gap-0.5 p-0.5 rounded-chat-surface-sm bg-chat-fill-soft [border:1px_solid_var(--chat-line)] data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-[disabled]:opacity-50'
const INDICATOR =
  'rounded-chat-surface-sm bg-chat-fill-strong [border:1px_solid_var(--chat-line-2)] shadow-chat-sm [width:var(--width)] [height:var(--height)] [left:var(--left)] [top:var(--top)] [--transition-duration:200ms] [--transition-timing-function:var(--chat-ease-expo)] motion-reduce:[--transition-duration:0.01ms]'
const ITEM =
  'relative inline-flex items-center justify-center pad-optical-2 [&_svg]:icon-line rounded-chat-surface-sm text-[0.8125rem] font-chat text-chat-text-3 whitespace-nowrap cursor-pointer select-none trans-color-bg hover:text-chat-text-2 data-[state=checked]:text-chat-text-hi data-[focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] data-[focus-visible]:[outline-offset:0.125rem] data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'
const ITEM_TEXT = 'inline-flex items-center gap-1.5'
const LABEL = 'text-[0.8125rem] font-chat text-chat-text-2'

const segmentGroup = {...radioGroup, anatomy: segmentGroupAnatomy}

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
  return <Ark.RootProvider value={api} {...rest} class={`${ROOT}  ${local.class ?? ''}`} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={`${INDICATOR}  ${local.class ?? ''}`} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`} />
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.ItemText {...rest} class={`${ITEM_TEXT}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </Ark.ItemText>
  )
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={`${LABEL}  ${local.class ?? ''}`} />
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
