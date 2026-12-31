import {cn} from './utils/cn.js'
import {useEscapeOwner} from './layer-stack.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import * as floatingPanel from '@zag-js/floating-panel'
import {layeredPositioner} from './layered-positioner.js'
import {type ComponentProps, createMemo, type JSX, splitProps} from 'solid-js'
import {type ChangeDetails, type CommitDetails, connectLayer, useMachine} from './agent/use-machine.js'
import {
  FloatingPanel as Ark,
  type FloatingPanelOpenChangeDetails,
  type FloatingPanelResizeTriggerAxis,
  type FloatingPanelSizeChangeDetails,
  type UseFloatingPanelProps,
  type UseFloatingPanelReturn,
} from '@ark-ui/solid/floating-panel'

const floatingPanelMachine = {...floatingPanel, described: describeAnatomy(floatingPanel.anatomy.build())}

const TRIGGER =
  'inline-flex items-center justify-center px-4 py-2 text-sm font-medium color-base rounded-sm border border-base bg-transparent cursor-pointer hover:bg-hover'
const CONTENT =
  'flex [&[hidden]]:hidden flex-col w-full bg-base color-base rounded-xl border border-base shadow-lg outline-none data-[topmost]:z-floating data-[behind]:opacity-40 data-[dragging]:cursor-grabbing'
const HEADER =
  'flex items-center justify-between py-2 px-4 bg-hover border-b border-base rounded-t-xl cursor-grab active:cursor-grabbing'
const TITLE = 'flex items-center gap-2 text-sm font-medium color-base svg:color-faint'
const CONTROL = 'flex items-center gap-1'
const CONTROL_BUTTON =
  'inline-flex [&[hidden]]:hidden items-center justify-center size-6 p-0 color-base rounded-sm border border-base bg-base cursor-pointer hover:bg-hover'
const BODY = 'flex [&[hidden]]:hidden flex-col flex-auto gap-4 p-4 overflow-auto text-sm color-base'
const RESIZE_TRIGGER =
  'z-raised data-[axis=n]:h-2 data-[axis=s]:h-2 data-[axis=e]:w-2 data-[axis=w]:w-2 data-[axis=ne]:size-3.5 data-[axis=nw]:size-3.5 data-[axis=se]:size-3.5 data-[axis=sw]:size-3.5'

const AGENT = {actions: ['setOpen', 'setSize', 'setPosition', 'minimize', 'maximize', 'restore']} as const

type ChangeCallbacks = {
  onOpenChange?: (details: FloatingPanelOpenChangeDetails, change: ChangeDetails) => void
  onSizeChange?: (details: FloatingPanelSizeChangeDetails, change: ChangeDetails) => void
  onSizeChangeEnd?: (details: FloatingPanelSizeChangeDetails, change: CommitDetails) => void
}

type CallbackName = keyof ChangeCallbacks

export type FloatingPanelAxis = FloatingPanelResizeTriggerAxis

export type FloatingPanelProps = Omit<UseFloatingPanelProps, CallbackName> & ChangeCallbacks

type RootProps = Omit<ComponentProps<typeof Ark.Root>, CallbackName> & ChangeCallbacks

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}): JSX.Element {
  const [machine, rest] = splitProps(props, floatingPanel.props)
  const api = useFloatingPanel(machine)
  return <Ark.RootProvider value={api} {...rest} />
}

export function useFloatingPanel(props: FloatingPanelProps = {}): UseFloatingPanelReturn {
  const service = useMachine({machine: floatingPanelMachine, props, agent: AGENT})
  const api = createMemo(() => connectLayer(floatingPanelMachine, service))
  useEscapeOwner(
    () => api().resizing,
    (event) => service.send({type: 'ESCAPE', domEvent: event}),
  )
  return api
}

const FocusContent = nativeFocusPart(Ark.Content, 'div')

function Trigger(props: ComponentProps<typeof Ark.Trigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Trigger {...rest} class={cn(TRIGGER, local.class)} />
}

const Positioner = layeredPositioner(Ark)

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <FocusContent {...rest} class={cn(CONTENT, local.class)} />
}

function Header(props: ComponentProps<typeof Ark.Header>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Header {...rest} class={cn(HEADER, local.class)} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={cn(TITLE, local.class)} />
}

function Control(props: ComponentProps<typeof Ark.Control>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Control {...rest} class={cn(CONTROL, local.class)} />
}

function StageTrigger(props: ComponentProps<typeof Ark.StageTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.StageTrigger {...rest} class={cn(CONTROL_BUTTON, local.class)} />
}

function CloseTrigger(props: ComponentProps<typeof Ark.CloseTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.CloseTrigger {...rest} class={cn(CONTROL_BUTTON, local.class)} />
}

function Body(props: ComponentProps<typeof Ark.Body>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Body {...rest} class={cn(BODY, local.class)} />
}

function ResizeTrigger(props: ComponentProps<typeof Ark.ResizeTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ResizeTrigger {...rest} class={cn(RESIZE_TRIGGER, local.class)} />
}

export const FloatingPanel = {
  ...Ark,
  Root,
  Trigger,
  Positioner,
  Content,
  Header,
  Title,
  Control,
  StageTrigger,
  CloseTrigger,
  Body,
  ResizeTrigger,
}
