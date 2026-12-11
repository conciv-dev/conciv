import {
  createContext,
  createMemo,
  createSignal,
  from,
  mergeProps,
  on,
  Show,
  splitProps,
  useContext,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {
  Drawer as Ark,
  type DrawerOpenChangeDetails,
  type DrawerSnapPointChangeDetails,
  type DrawerTriggerValueChangeDetails,
  type UseDrawerProps,
  type UseDrawerReturn,
} from '@ark-ui/solid/drawer'
import * as zagDrawer from '@zag-js/drawer'
import {getActiveElement, whenNode} from '@zag-js/dom-query'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {mergeProps as mergePartProps, normalizeProps} from '@zag-js/solid'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import X from 'lucide-solid/icons/x'
import {Button} from './button.js'
import {HIDDEN_ATTRIBUTE_HIDES} from './control-classes.js'
import {LayerPortal} from './layer-portal.js'

const TOP_LAYER = 'z-drawer-content'
const DRAWER_CURVE = '[--drawer-curve:cubic-bezier(0.32,0.72,0,1)]'
const PLACE = {page: 'fixed', contained: 'absolute'}
const BACKDROP = `inset-0 z-drawer-backdrop ${HIDDEN_ATTRIBUTE_HIDES} bg-backdrop ${DRAWER_CURVE} data-open:animate-fade-in data-open:animate-duration-500 data-open:animate-ease-[var(--drawer-curve)] data-open:motion-reduce:animate-none data-closed:animate-fade-out data-closed:animate-duration-300 data-closed:animate-ease-in-out data-closed:animate-fill-mode-forwards data-closed:motion-reduce:animate-none`
const POSITIONER = `inset-0 ${TOP_LAYER} flex ${HIDDEN_ATTRIBUTE_HIDES} pointer-events-none items-end justify-center data-[swipe-direction=up]:items-start data-[swipe-direction=left]:items-stretch data-[swipe-direction=left]:justify-start data-[swipe-direction=right]:items-stretch data-[swipe-direction=right]:justify-end`
const CONTENT = `relative flex ${HIDDEN_ATTRIBUTE_HIDES} pointer-events-auto flex-col min-h-0 min-w-0 bg-base color-base font-sans font-normal text-sm leading-normal border-base data-[pass-through]:border-strong data-[pass-through]:isolate data-[pass-through]:before:content-empty data-[pass-through]:before:absolute data-[pass-through]:before:inset-0 data-[pass-through]:before:z-drawer-pass-through-fill data-[pass-through]:before:rounded-inherit data-[pass-through]:before:bg-hover data-[pass-through]:before:pointer-events-none shadow-lg focus-visible:outline-none ${DRAWER_CURVE} transition-transform duration-500 ease-[var(--drawer-curve)] motion-reduce:transition-none after:content-empty after:absolute after:bg-inherit after:pointer-events-none`
const BOTTOM =
  'data-[swipe-direction=down]:w-full data-[swipe-direction=down]:h-full data-[swipe-direction=down]:max-h-96% data-[swipe-direction=down]:border-t data-[swipe-direction=down]:[padding-block-end:max(0px,var(--drawer-translate-y))] data-[swipe-direction=down]:rounded-t-xl data-[swipe-direction=down]:after:inset-x-0 data-[swipe-direction=down]:after:top-full data-[swipe-direction=down]:after:h-12 data-[swipe-direction=down]:data-open:animate-chat-drawer-in-bottom data-[swipe-direction=down]:data-open:animate-duration-500 data-[swipe-direction=down]:data-open:animate-ease-[var(--drawer-curve)] data-[swipe-direction=down]:data-open:motion-reduce:animate-none data-[swipe-direction=down]:data-closed:animate-chat-drawer-out-bottom data-[swipe-direction=down]:data-closed:animate-duration-300 data-[swipe-direction=down]:data-closed:animate-ease-in-out data-[swipe-direction=down]:data-closed:animate-fill-mode-forwards data-[swipe-direction=down]:data-closed:motion-reduce:animate-none'
const TOP =
  'data-[swipe-direction=up]:w-full data-[swipe-direction=up]:h-full data-[swipe-direction=up]:max-h-96% data-[swipe-direction=up]:border-b data-[swipe-direction=up]:rounded-b-xl data-[swipe-direction=up]:after:inset-x-0 data-[swipe-direction=up]:after:bottom-full data-[swipe-direction=up]:after:h-12 data-[swipe-direction=up]:data-open:animate-chat-drawer-in-top data-[swipe-direction=up]:data-open:animate-duration-500 data-[swipe-direction=up]:data-open:animate-ease-[var(--drawer-curve)] data-[swipe-direction=up]:data-open:motion-reduce:animate-none data-[swipe-direction=up]:data-closed:animate-chat-drawer-out-top data-[swipe-direction=up]:data-closed:animate-duration-300 data-[swipe-direction=up]:data-closed:animate-ease-in-out data-[swipe-direction=up]:data-closed:animate-fill-mode-forwards data-[swipe-direction=up]:data-closed:motion-reduce:animate-none [&>[data-part=grabber]]:data-[swipe-direction=up]:items-start'
const LEFT =
  'data-[swipe-direction=left]:w-full data-[swipe-direction=left]:max-w-100 data-[swipe-direction=left]:border-r data-[swipe-direction=left]:rounded-r-xl data-[swipe-direction=left]:after:inset-y-0 data-[swipe-direction=left]:after:right-full data-[swipe-direction=left]:after:w-12 data-[swipe-direction=left]:data-open:animate-chat-drawer-in-left data-[swipe-direction=left]:data-open:animate-duration-500 data-[swipe-direction=left]:data-open:animate-ease-[var(--drawer-curve)] data-[swipe-direction=left]:data-open:motion-reduce:animate-none data-[swipe-direction=left]:data-closed:animate-chat-drawer-out-left data-[swipe-direction=left]:data-closed:animate-duration-300 data-[swipe-direction=left]:data-closed:animate-ease-in-out data-[swipe-direction=left]:data-closed:animate-fill-mode-forwards data-[swipe-direction=left]:data-closed:motion-reduce:animate-none'
const RIGHT =
  'data-[swipe-direction=right]:w-full data-[swipe-direction=right]:max-w-100 data-[swipe-direction=right]:border-l data-[swipe-direction=right]:rounded-l-xl data-[swipe-direction=right]:after:inset-y-0 data-[swipe-direction=right]:after:left-full data-[swipe-direction=right]:after:w-12 data-[swipe-direction=right]:data-open:animate-chat-drawer-in-right data-[swipe-direction=right]:data-open:animate-duration-500 data-[swipe-direction=right]:data-open:animate-ease-[var(--drawer-curve)] data-[swipe-direction=right]:data-open:motion-reduce:animate-none data-[swipe-direction=right]:data-closed:animate-chat-drawer-out-right data-[swipe-direction=right]:data-closed:animate-duration-300 data-[swipe-direction=right]:data-closed:animate-ease-in-out data-[swipe-direction=right]:data-closed:animate-fill-mode-forwards data-[swipe-direction=right]:data-closed:motion-reduce:animate-none'
const GRABBER =
  'group shrink-0 flex justify-center items-end h-3 cursor-grab active:cursor-grabbing touch-none select-none'
const GRABBER_INDICATOR = 'w-10 h-1 rounded-pill bg-active color-faint trans-bg group-hover:bg-current'
const SWIPE_AREA =
  'z-drawer-backdrop data-[swipe-direction=up]:inset-x-0 data-[swipe-direction=up]:bottom-0 data-[swipe-direction=up]:h-6 data-[swipe-direction=down]:inset-x-0 data-[swipe-direction=down]:top-0 data-[swipe-direction=down]:h-6 data-[swipe-direction=left]:inset-y-0 data-[swipe-direction=left]:right-0 data-[swipe-direction=left]:w-6 data-[swipe-direction=right]:inset-y-0 data-[swipe-direction=right]:left-0 data-[swipe-direction=right]:w-6'
const INDENT_BACKGROUND = 'absolute inset-0 bg-backdrop'
const INDENT = `relative bg-base origin-top will-change-transform transition-[transform,border-radius] [transition-duration:calc(400ms*(1-clamp(0,calc(var(--drawer-swipe-progress,0)*100000),1))),calc(250ms*(1-clamp(0,calc(var(--drawer-swipe-progress,0)*100000),1)))] data-[active]:[transform:scale(calc(0.97+(0.03*var(--drawer-swipe-progress,0))))_translateY(calc(0.5rem*(1-var(--drawer-swipe-progress,0))))] data-[active]:[border-start-start-radius:calc(var(--chat-radius-xl)*(1-var(--drawer-swipe-progress,0)))] data-[active]:[border-start-end-radius:calc(var(--chat-radius-xl)*(1-var(--drawer-swipe-progress,0)))] ${DRAWER_CURVE} ease-[var(--drawer-curve)] motion-reduce:transition-none`
const HEADER = 'shrink-0 px-4 pt-4 [[data-part=grabber]+&]:pt-2 flex items-center gap-2'
const TITLE = 'color-base text-xs font-semibold margin-reset flex-1 min-w-0'
const DESCRIPTION = 'color-muted text-xs margin-reset'
const BODY =
  'flex-1 min-h-0 min-w-0 p-4 [[data-part=grabber]+&]:pt-2 [[data-part=header]+&]:pt-2 overflow-x-auto overflow-y-auto overscroll-contain'
const SWIPE_DIRECTION = {bottom: 'down', top: 'up', start: 'start', end: 'end'} as const

type Placement = keyof typeof SWIPE_DIRECTION

type RootProps = Omit<
  ComponentProps<typeof Ark.Root>,
  'onOpenChange' | 'onSnapPointChange' | 'onTriggerValueChange'
> & {
  onOpenChange?: (details: DrawerOpenChangeDetails, change: ChangeDetails) => void
  onSnapPointChange?: (details: DrawerSnapPointChangeDetails, change: ChangeDetails) => void
  onTriggerValueChange?: (details: DrawerTriggerValueChangeDetails) => void
}

type StackContextValue = {
  readonly store: zagDrawer.DrawerStack
  readonly api: () => zagDrawer.DrawerStackApi
}

const StackContext = createContext<StackContextValue>()

const AGENT = {actions: ['setOpen', 'setSnapPoint', 'setTriggerValue']} as const

type DrawerMachine = typeof zagDrawer.machine

type DrawerEffect = NonNullable<NonNullable<DrawerMachine['implementations']>['effects']>[string]

function afterContentMounts(effect: DrawerEffect | undefined): DrawerEffect {
  return (params) =>
    whenNode(
      () => params.scope.getById(params.prop('ids')?.content ?? `drawer:${params.scope.id}:content`),
      () => effect?.(params),
      {defer: true, getRootNode: params.scope.getRootNode},
    )
}

function measuredInOwnRootNode(machine: DrawerMachine): DrawerMachine {
  const effects = machine.implementations?.effects
  return {
    ...machine,
    implementations: {
      ...machine.implementations,
      effects: {
        ...effects,
        trackSizeMeasurements: afterContentMounts(effects?.trackSizeMeasurements),
        trackNestedDrawerMetrics: afterContentMounts(effects?.trackNestedDrawerMetrics),
      },
    },
  }
}

const drawer = {...zagDrawer, machine: measuredInOwnRootNode(zagDrawer.machine)}

function useStacked<Props extends object>(props: Props) {
  const stack = useContext(StackContext)
  return mergeProps({stack: stack?.store}, props)
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}): JSX.Element {
  const [machine, rest] = splitProps(props, drawer.props)
  const service = useMachine({machine: drawer, props: useStacked(machine), agent: AGENT})
  const api = createMemo(() => drawer.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

export function useDrawer(props: UseDrawerProps = {}): UseDrawerReturn {
  const service = useMachine({machine: drawer, props: useStacked(props), agent: AGENT})
  return createMemo(() => drawer.connect(service, service.normalize))
}

function Stack(props: {children?: JSX.Element}): JSX.Element {
  const store = drawer.createStack()
  const snapshot = from((set) => store.subscribe(() => set(store.getSnapshot())), store.getSnapshot())
  const api = createMemo(() => drawer.connectStack(snapshot(), normalizeProps))
  return <StackContext.Provider value={{store, api}}>{props.children}</StackContext.Provider>
}

function Indent(props: ComponentProps<'div'>): JSX.Element {
  const stack = useContext(StackContext)
  const [local, rest] = splitProps(props, ['class'])
  const merged = mergePartProps(() => stack?.api().getIndentProps() ?? {}, rest)
  return <div {...merged} class={`${INDENT}  ${local.class ?? ''}`} />
}

function IndentBackground(props: ComponentProps<'div'>): JSX.Element {
  const stack = useContext(StackContext)
  const [local, rest] = splitProps(props, ['class'])
  const merged = mergePartProps(() => stack?.api().getIndentBackgroundProps() ?? {}, rest)
  return <div {...merged} class={`${INDENT_BACKGROUND}  ${local.class ?? ''}`} />
}

function SwipeArea(props: ComponentProps<typeof Ark.SwipeArea> & {contained?: boolean}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'contained'])
  return (
    <Ark.SwipeArea
      {...rest}
      class={`${local.contained ? PLACE.contained : PLACE.page}  ${SWIPE_AREA}  ${local.class ?? ''}`}
    />
  )
}

function Backdrop(props: ComponentProps<typeof Ark.Backdrop> & {contained?: boolean}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'contained'])
  return (
    <Ark.Backdrop
      {...rest}
      class={`${local.contained ? PLACE.contained : PLACE.page}  ${BACKDROP}  ${local.class ?? ''}`}
    />
  )
}

function Positioner(props: ComponentProps<typeof Ark.Positioner> & {contained?: boolean}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'contained'])
  return (
    <Ark.Positioner
      {...rest}
      class={`${local.contained ? PLACE.contained : PLACE.page}  ${POSITIONER}  ${local.class ?? ''}`}
    />
  )
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${BOTTOM}  ${TOP}  ${LEFT}  ${RIGHT}  ${local.class ?? ''}`} />
}

function Grabber(props: ComponentProps<typeof Ark.Grabber>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Grabber {...rest} class={`${GRABBER}  ${local.class ?? ''}`} />
}

function GrabberIndicator(props: ComponentProps<typeof Ark.GrabberIndicator>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.GrabberIndicator {...rest} class={`${GRABBER_INDICATOR}  ${local.class ?? ''}`} />
}

function Header(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div data-part="header" {...rest} class={`${HEADER}  ${local.class ?? ''}`} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={`${TITLE}  ${local.class ?? ''}`} />
}

function Description(props: ComponentProps<typeof Ark.Description>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Description {...rest} class={`${DESCRIPTION}  ${local.class ?? ''}`} />
}

function Body(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={`${BODY}  ${local.class ?? ''}`} />
}

function CloseTrigger(props: Omit<ComponentProps<typeof Ark.CloseTrigger>, 'asChild' | 'children'>): JSX.Element {
  const [local, rest] = splitProps(props, ['aria-label', 'class'])
  return (
    <Ark.CloseTrigger
      {...rest}
      aria-label={local['aria-label'] ?? 'Close'}
      asChild={(triggerProps) => (
        <Button {...triggerProps()} variant="ghost" size="md" class={`shrink-0 ${local.class ?? ''}`}>
          <X size={16} aria-hidden="true" />
        </Button>
      )}
    />
  )
}

function Place(props: {contained: boolean; children: JSX.Element}): JSX.Element {
  return (
    <Show when={props.contained} fallback={<LayerPortal>{props.children}</LayerPortal>}>
      {props.children}
    </Show>
  )
}

type DrawerName = {title: string; label?: never} | {label: string; title?: never}

function fractionsOfContent(snapPoints: zagDrawer.SnapPoint[], contentSize: number): zagDrawer.SnapPoint[] {
  return snapPoints.map((point) => (typeof point === 'number' && point <= 1 ? `${point * contentSize}px` : point))
}

function ReadyMadeDrawer(
  props: DrawerName & {
    open: boolean
    onOpenChange?: (open: boolean) => void
    placement?: Placement
    snapPoints?: zagDrawer.SnapPoint[]
    modal?: boolean
    trapFocus?: boolean
    contained?: boolean
    actions?: JSX.Element
    onInteractOutside?: (event: zagDrawer.InteractOutsideEvent) => void
    children: JSX.Element
  },
): JSX.Element {
  const placement = () => props.placement ?? 'bottom'
  const passThrough = () => props.contained === true && props.modal === false
  const [machine, setMachine] = createSignal<UseDrawerReturn>()
  const contentSize = createMemo(() => machine()?.().getContentSize() ?? null)
  const snapPoints = createMemo(() => {
    const size = contentSize()
    if (props.contained !== true || props.snapPoints === undefined || size === null) return props.snapPoints
    return fractionsOfContent(props.snapPoints, size)
  })
  const isOpen = createMemo(() => props.open)
  const active = createMemo(on(isOpen, () => createSignal(0)))
  const environment = useEnvironmentContext()
  const opener = createMemo(
    on(isOpen, (open, _wasOpen, opened: HTMLElement | null = null) =>
      open ? getActiveElement(environment().getDocument()) : opened,
    ),
  )
  const api = useDrawer({
    get open() {
      return isOpen()
    },
    onOpenChange: (details) => props.onOpenChange?.(details.open),
    finalFocusEl: opener,
    onInteractOutside: (event) => props.onInteractOutside?.(event),
    get swipeDirection() {
      return SWIPE_DIRECTION[placement()]
    },
    get snapPoints() {
      return snapPoints()
    },
    get snapPoint() {
      return props.contained === true ? snapPoints()?.[active()[0]()] : undefined
    },
    onSnapPointChange: (details) => {
      const index = (snapPoints() ?? []).findIndex(
        (point, at) => point === details.snapPoint || props.snapPoints?.[at] === details.snapPoint,
      )
      if (index >= 0) active()[1](index)
    },
    get modal() {
      return props.modal ?? true
    },
    get trapFocus() {
      return props.trapFocus ?? props.modal ?? true
    },
  })
  setMachine(() => api)
  return (
    <Ark.RootProvider value={api} lazyMount unmountOnExit>
      <Place contained={props.contained ?? false}>
        <Show when={!passThrough()}>
          <Backdrop contained={props.contained} />
        </Show>
        <Positioner contained={props.contained}>
          <Content
            aria-label={props.title === undefined ? props.label : undefined}
            data-pass-through={passThrough() ? '' : undefined}
          >
            <Show when={placement() === 'bottom'}>
              <Grabber>
                <GrabberIndicator />
              </Grabber>
            </Show>
            <Header>
              <Show when={props.title}>{(title) => <Title>{title()}</Title>}</Show>
              <Show
                when={props.actions}
                fallback={
                  <Show when={props.title === undefined}>
                    <span class="flex-1" />
                  </Show>
                }
              >
                {(actions) => (
                  <div class={`flex gap-1 min-w-0 items-center ${props.title === undefined ? 'flex-1' : 'shrink-0'}`}>
                    {actions()}
                  </div>
                )}
              </Show>
              <CloseTrigger />
            </Header>
            <Body>{props.children}</Body>
            <Show when={placement() === 'top'}>
              <Grabber>
                <GrabberIndicator />
              </Grabber>
            </Show>
          </Content>
        </Positioner>
      </Place>
    </Ark.RootProvider>
  )
}

export const Drawer = Object.assign(ReadyMadeDrawer, {
  ...Ark,
  Root,
  Portal: LayerPortal,
  Backdrop,
  Positioner,
  Content,
  Grabber,
  GrabberIndicator,
  SwipeArea,
  Stack,
  Indent,
  IndentBackground,
  Header,
  Title,
  Description,
  Body,
  CloseTrigger,
})
