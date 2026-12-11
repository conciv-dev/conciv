import {
  createContext,
  createMemo,
  createRenderEffect,
  createUniqueId,
  mergeProps,
  on,
  onMount,
  Show,
  useContext,
  type Accessor,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Tooltip as Ark, type UseTooltipProps, type UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {makeEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {createTimer} from '@solid-primitives/timer'
import * as tooltip from '@zag-js/tooltip'
import {useMachine} from './agent/use-machine.js'
import {CapText} from './cap-text.js'
import {LayerPortal} from './layer-portal.js'
import {prefersReducedMotion} from './motion.js'
import {activeElementIn, isDocument, isShadowRoot} from './realm.js'
import {popIn, sideFromPlacement} from './tooltip-motion.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipContentProps = ComponentProps<typeof Ark.Content>
export type TooltipApi = ReturnType<UseTooltipReturn>

export type TooltipMember = {key: string; props: TooltipRootProps}

export type TooltipProviderProps = {
  openDelay?: number
  warmWindow?: number
  travel?: number
  lean?: number
  fuse?: boolean
  children: JSX.Element
}

export type TooltipProviderApi = {
  api: Accessor<TooltipApi>
  join: (member: TooltipMember) => void
  leave: (key: string) => void
  present: (options: {key: string; content: TooltipContentProps | undefined}) => void
  show: (value: string) => void
}

type Entrance = 'cold' | 'warm' | 'instant'

type Hold = {phase: 'idle' | 'holding' | 'held'; id: string; value: string; x: number; y: number; pointerId: number}

type ProviderState = {
  value: string | null
  open: boolean
  warm: boolean
  shown: string | null
  entrance: Entrance
  hold: Hold
}

type RootEvents = {
  pointerdown: PointerEvent
  pointermove: PointerEvent
  pointerover: PointerEvent
  pointerup: PointerEvent
  pointercancel: PointerEvent
  contextmenu: MouseEvent
  touchend: TouchEvent
}

type FoundTrigger = {value: string; member: TooltipMember}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const LONG_PRESS = 500
const HOLD_SLOP = 10
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const DEFAULTS = {openDelay: 400, warmWindow: 300, travel: 320, lean: 0, fuse: false}

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-tooltip text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip focus-visible:outline-none'
const TEXT = 'flex shrink-0 items-center justify-center w-max max-w-56 text-center'
const ARROW = 'tooltip-arrow'
const ARROW_TIP = 'block size-full rotate-45 rounded-xs bg-base'

const ProviderContext = createContext<TooltipProviderApi>()

export function useTooltipProvider(): TooltipProviderApi | undefined {
  return useContext(ProviderContext)
}

export function memberValue(options: {key: string; value: string | undefined}): string {
  return options.value === undefined ? options.key : `${options.key}${SEPARATOR}${options.value}`
}

export function ownsValue(options: {key: string; value: string | null}): boolean {
  const {key, value} = options
  return value !== null && (value === key || value.startsWith(`${key}${SEPARATOR}`))
}

export function readSubValue(options: {key: string; value: string | null}): string | null {
  const {key, value} = options
  if (value === null || !value.startsWith(`${key}${SEPARATOR}`)) return null
  return value.slice(key.length + SEPARATOR.length)
}

function readKey(value: string): string {
  const at = value.indexOf(SEPARATOR)
  return at === -1 ? value : value.slice(0, at)
}

function closesOnPress(member: TooltipMember): boolean {
  return member.props.closeOnPointerDown ?? member.props.closeOnClick ?? true
}

function isControlled(member: TooltipMember | undefined): boolean {
  return member?.props.open !== undefined
}

function Timer(props: {delay: number; onDone: () => void}): JSX.Element {
  createTimer(
    () => props.onDone(),
    () => props.delay,
    setTimeout,
  )
  return undefined
}

function Label(props: {content: TooltipContentProps; onMount: (element: HTMLDivElement) => void}): JSX.Element {
  return (
    <Ark.Positioner class={POSITIONER}>
      <Ark.Content class={BOX} ref={(element) => props.onMount(element)}>
        <span class={`${TEXT}  ${props.content.class ?? ''}`}>
          <CapText>{props.content.children}</CapText>
        </span>
        <Ark.Arrow class={ARROW}>
          <span class={ARROW_TIP} />
        </Ark.Arrow>
      </Ark.Content>
    </Ark.Positioner>
  )
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const config = mergeProps(DEFAULTS, props)
  const id = `tooltip-${createUniqueId()}`
  const environment = useEnvironmentContext()
  const members = new ReactiveMap<string, TooltipMember>()
  const contents = new ReactiveMap<string, TooltipContentProps>()
  const [state, setState] = createStore<ProviderState>({
    value: null,
    open: false,
    warm: false,
    shown: null,
    entrance: 'cold',
    hold: {phase: 'idle', id: '', value: '', x: 0, y: 0, pointerId: -1},
  })

  const memberFor = (value: string | null): TooltipMember | undefined =>
    value === null ? undefined : members.get(readKey(value))
  const pinned = createMemo(() => [...members.values()].find((member) => member.props.open === true))
  const current = createMemo(() => {
    const pin = pinned()
    if (pin === undefined || ownsValue({key: pin.key, value: state.value})) return state.value
    return pin.key
  })
  const active = createMemo(() => memberFor(current()))
  const activeContent = createMemo(() => {
    const member = active()
    return member === undefined ? undefined : contents.get(member.key)
  })
  const machineOpen = (): boolean => {
    if (pinned() !== undefined) return true
    return isControlled(active()) ? false : state.open
  }

  const triggerId = (value: string | undefined): string => {
    if (value === undefined) return `${id}-trigger`
    const member = memberFor(value)
    const given = member?.props.ids?.trigger
    const sub = member ? readSubValue({key: member.key, value}) : null
    if (typeof given === 'function') return given(sub ?? undefined)
    if (typeof given === 'string' && sub === null) return given
    return `${id}-trigger-${value}`
  }

  const triggerElement = (value: string | null): HTMLElement | null => {
    const root = environment().getRootNode()
    if (value === null || (!isDocument(root) && !isShadowRoot(root))) return null
    return root.getElementById(triggerId(value))
  }

  const focusedTrigger = (value: string | null): boolean => {
    const element = triggerElement(value)
    const focused = activeElementIn(environment().getRootNode())
    return element !== null && focused !== null && element.contains(focused) && focused.matches(':focus-visible')
  }

  const announce = (options: {key: string | null; open: boolean}): void => {
    if (options.key !== null) members.get(options.key)?.props.onOpenChange?.({open: options.open})
  }

  const switchShown = (key: string | null): void => {
    const shown = state.shown
    if (shown === key) return
    setState('shown', key)
    announce({key: shown, open: false})
    announce({key, open: true})
  }

  const entranceFor = (value: string | null): Entrance => {
    if (state.warm) return 'warm'
    return focusedTrigger(value) ? 'instant' : 'cold'
  }

  const onOpenChange = (details: {open: boolean}): void => {
    const {open} = details
    const member = active()
    if (open && member?.props.disabled) return
    if (open) setState({entrance: entranceFor(current()), warm: false})
    if (!open && api().open && config.warmWindow > 0) setState('warm', true)
    if (!isControlled(member)) setState('open', open)
    const key = member?.key ?? null
    const shown = state.shown
    setState('shown', open ? key : null)
    if (shown !== key) announce({key: shown, open: false})
    announce({key, open})
  }

  const onTriggerValueChange = (details: {value: string | null; triggerElement: HTMLElement | null}): void => {
    setState('value', details.value)
    const owner = memberFor(details.value)
    owner?.props.onTriggerValueChange?.({
      value: owner ? readSubValue({key: owner.key, value: details.value}) : null,
      triggerElement: details.triggerElement,
    })
    if (state.shown === null) return
    setState('open', owner !== undefined && !isControlled(owner))
    switchShown(owner?.key ?? null)
  }

  const machineProps = (): UseTooltipProps => {
    const member = active()?.props
    return {
      id,
      ids: {trigger: triggerId},
      open: machineOpen(),
      triggerValue: current(),
      onOpenChange,
      onTriggerValueChange,
      openDelay: state.warm || prefersReducedMotion() ? 0 : (member?.openDelay ?? config.openDelay),
      closeDelay: member?.closeDelay ?? CLOSE_DELAY,
      disabled: member?.disabled,
      interactive: member?.interactive,
      closeOnClick: member?.closeOnClick,
      closeOnPointerDown: member?.closeOnPointerDown,
      closeOnEscape: member?.closeOnEscape,
      closeOnScroll: member?.closeOnScroll ?? false,
      'aria-label': member?.['aria-label'],
      positioning: {...POSITIONING, ...member?.positioning},
    }
  }

  const machine = mergeProps(machineProps)
  const service = useMachine({machine: tooltip, props: machine, agent: {shown: () => false}})
  const api = createMemo(() => tooltip.connect(service, service.normalize))

  const orphan = createMemo(() => {
    const value = current()
    return value !== null && active() === undefined ? value : null
  })

  createRenderEffect(
    on(
      orphan,
      (value) => {
        if (value === null) return
        service.send({type: 'pointer.leave'})
        api().setOpen(false)
      },
      {defer: true},
    ),
  )

  const show = (value: string): void => {
    api().setTriggerValue(value)
    api().setOpen(true)
  }

  const triggerElementAt = (event: Event): Element | null => {
    const target = event.target
    if (!(target instanceof environment().getWindow().Element)) return null
    return target.closest(`[data-ownedby~="${CSS.escape(id)}"]`)
  }

  const triggerAt = (event: Event): FoundTrigger | undefined => {
    const element = triggerElementAt(event)
    if (element === null) return undefined
    const sub = element.getAttribute('data-value') ?? undefined
    return [...members.values()]
      .map((member) => ({value: memberValue({key: member.key, value: sub}), member}))
      .find((found) => triggerId(found.value) === element.id)
  }

  const releaseHold = (): void => {
    if (state.hold.phase === 'holding') setState('hold', 'phase', 'idle')
  }

  const fireHold = (): void => {
    const value = state.hold.value
    setState('hold', 'phase', 'held')
    show(value)
  }

  const blockHover = (event: PointerEvent): void => {
    const found = triggerAt(event)
    if (found === undefined) return
    if (found.member.props.disabled || (event.buttons !== 0 && closesOnPress(found.member))) event.preventDefault()
  }

  const onPointerOver = (event: PointerEvent): void => {
    const opener = service.context.get('hasPointerMoveOpened')
    if (opener !== null && triggerElementAt(event)?.id !== opener) service.send({type: 'pointer.leave'})
    blockHover(event)
  }

  const onPointerDown = (event: PointerEvent): void => {
    const found = triggerAt(event)
    if (api().open && found?.value !== current()) api().setOpen(false)
    setState('hold', 'phase', 'idle')
    if (found === undefined || found.member.props.disabled) return
    if (!api().open && closesOnPress(found.member)) api().setOpen(false)
    if (event.pointerType === 'mouse') return
    setState('hold', {
      phase: 'holding',
      id: createUniqueId(),
      value: found.value,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    })
  }

  const onPointerMove = (event: PointerEvent): void => {
    const hold = state.hold
    const moved = Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP
    if (hold.phase === 'holding' && hold.pointerId === event.pointerId && moved) releaseHold()
    blockHover(event)
  }

  onMount(() => {
    const root = environment().getRootNode()
    if (!isDocument(root) && !isShadowRoot(root)) return
    makeEventListener<RootEvents, 'pointerdown'>(root, 'pointerdown', onPointerDown, {capture: true})
    makeEventListener<RootEvents, 'pointermove'>(root, 'pointermove', onPointerMove, {capture: true})
    makeEventListener<RootEvents, 'pointerover'>(root, 'pointerover', onPointerOver, {capture: true})
    makeEventListener<RootEvents, 'pointerup'>(root, 'pointerup', releaseHold, {capture: true})
    makeEventListener<RootEvents, 'pointercancel'>(root, 'pointercancel', releaseHold, {capture: true})
    makeEventListener<RootEvents, 'contextmenu'>(
      root,
      'contextmenu',
      (event) => {
        if (state.hold.phase === 'holding') event.preventDefault()
      },
      {capture: true},
    )
    makeEventListener<RootEvents, 'touchend'>(
      root,
      'touchend',
      (event) => {
        if (state.hold.phase !== 'held') return
        event.preventDefault()
        setState('hold', 'phase', 'idle')
      },
      {capture: true},
    )
    const page = environment().getDocument()
    makeEventListener(page, 'visibilitychange', () => {
      if (page.visibilityState === 'hidden') api().setOpen(false)
    })
  })

  const mountLabel = (element: HTMLDivElement): void => {
    const content = activeContent()
    const placement = element.dataset.placement ?? active()?.props.positioning?.placement
    if (state.entrance === 'cold') popIn({element, side: sideFromPlacement(placement)})
    if (typeof content?.ref === 'function') content.ref(element)
  }

  const provider: TooltipProviderApi = {
    api,
    show,
    join: (member) => members.set(member.key, member),
    leave: (key) => members.delete(key),
    present: ({key, content}) => {
      if (content === undefined) contents.delete(key)
      else contents.set(key, content)
    },
  }

  return (
    <ProviderContext.Provider value={provider}>
      {props.children}
      <LayerPortal>
        <Ark.RootProvider value={api} lazyMount unmountOnExit>
          <Show when={activeContent()}>{(content) => <Label content={content()} onMount={mountLabel} />}</Show>
        </Ark.RootProvider>
      </LayerPortal>
      <Show when={state.warm}>
        <Timer delay={config.warmWindow} onDone={() => setState('warm', false)} />
      </Show>
      <Show when={state.hold.phase === 'holding' && state.hold.id} keyed>
        <Timer delay={LONG_PRESS} onDone={fireHold} />
      </Show>
    </ProviderContext.Provider>
  )
}
