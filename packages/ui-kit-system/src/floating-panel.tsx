import {createMemo, splitProps, type ComponentProps, type JSX} from 'solid-js'
import {
  FloatingPanel as Ark,
  type FloatingPanelOpenChangeDetails,
  type FloatingPanelResizeTriggerAxis,
  type FloatingPanelSizeChangeDetails,
  type UseFloatingPanelProps,
  type UseFloatingPanelReturn,
} from '@ark-ui/solid/floating-panel'
import * as floatingPanel from '@zag-js/floating-panel'
import {useMachine, type ChangeDetails, type CommitDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const TRIGGER =
  'inline-flex items-center justify-center px-4 py-2 text-chat-sm font-medium text-chat-text rounded-chat-md border border-chat-line bg-transparent cursor-pointer hover:bg-chat-fill'
const CONTENT =
  'flex is-hidden:hidden flex-col w-full bg-chat-panel text-chat-text rounded-chat-lg border border-chat-line shadow-chat-lg outline-none data-topmost:z-999999 data-behind:opacity-40 data-dragging:cursor-grabbing'
const HEADER =
  'flex items-center justify-between py-2 px-4 bg-chat-fill border-b border-chat-line rounded-t-chat-lg cursor-grab active:cursor-grabbing'
const TITLE = 'flex items-center gap-2 text-chat-sm font-medium text-chat-text svg:size-4 svg:text-chat-text-3'
const CONTROL = 'flex items-center gap-1'
const CONTROL_BUTTON =
  'inline-flex is-hidden:hidden items-center justify-center size-6 p-0 text-chat-text rounded-chat-sm border border-chat-line bg-chat-panel cursor-pointer hover:bg-chat-fill svg:size-3.5'
const BODY = 'flex is-hidden:hidden flex-col flex-auto gap-4 p-4 overflow-auto text-chat-sm text-chat-text'
const RESIZE_TRIGGER =
  'z-1 data-axis-n:h-2 data-axis-s:h-2 data-axis-e:w-2 data-axis-w:w-2 data-axis-ne:size-3.5 data-axis-nw:size-3.5 data-axis-se:size-3.5 data-axis-sw:size-3.5'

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
  const service = useMachine({machine: floatingPanel, props: machine, agent: AGENT})
  const api = createMemo(() => floatingPanel.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

export function useFloatingPanel(props: FloatingPanelProps = {}): UseFloatingPanelReturn {
  const service = useMachine({machine: floatingPanel, props, agent: AGENT})
  return createMemo(() => floatingPanel.connect(service, service.normalize))
}

const FocusContent = nativeFocusPart(Ark.Content, 'div')

function Trigger(props: ComponentProps<typeof Ark.Trigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Trigger {...rest} class={`${TRIGGER}  ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <FocusContent {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Header(props: ComponentProps<typeof Ark.Header>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Header {...rest} class={`${HEADER}  ${local.class ?? ''}`} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={`${TITLE}  ${local.class ?? ''}`} />
}

function Control(props: ComponentProps<typeof Ark.Control>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Control {...rest} class={`${CONTROL}  ${local.class ?? ''}`} />
}

function StageTrigger(props: ComponentProps<typeof Ark.StageTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.StageTrigger {...rest} class={`${CONTROL_BUTTON}  ${local.class ?? ''}`} />
}

function CloseTrigger(props: ComponentProps<typeof Ark.CloseTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.CloseTrigger {...rest} class={`${CONTROL_BUTTON}  ${local.class ?? ''}`} />
}

function Body(props: ComponentProps<typeof Ark.Body>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Body {...rest} class={`${BODY}  ${local.class ?? ''}`} />
}

function ResizeTrigger(props: ComponentProps<typeof Ark.ResizeTrigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ResizeTrigger {...rest} class={`${RESIZE_TRIGGER}  ${local.class ?? ''}`} />
}

export const FloatingPanel = {
  ...Ark,
  Root,
  Trigger,
  Content,
  Header,
  Title,
  Control,
  StageTrigger,
  CloseTrigger,
  Body,
  ResizeTrigger,
}
