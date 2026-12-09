import {
  createContext,
  createMemo,
  createUniqueId,
  For,
  mergeProps,
  onMount,
  splitProps,
  useContext,
  type Accessor,
  type JSX,
} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {HoverCard as Ark, type UseHoverCardProps} from '@ark-ui/solid/hover-card'
import * as hoverCard from '@zag-js/hover-card'
import type {EventObject} from '@zag-js/core'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {prefersReducedMotion} from './motion.js'
import {springEasing, swapIn, swapOut} from './tooltip-motion.js'

const CONTENT =
  'hidden data-open:block data-open:anim-popup-in z-2147483647 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-chat-sm font-chat focus-visible:outline-none'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

const {closed} = hoverCard.machine.states

const agentHoverCard = {
  ...hoverCard,
  machine: {
    ...hoverCard.machine,
    states: {
      ...hoverCard.machine.states,
      closed: {
        ...closed,
        on: {
          ...closed.on,
          OPEN: [
            {guard: 'openedByAgent', actions: ['setTriggerValue', 'invokeOnOpen']},
            ...[closed.on?.OPEN ?? []].flat(),
          ],
        },
      },
    },
    implementations: {
      ...hoverCard.machine.implementations,
      guards: {
        ...hoverCard.machine.implementations?.guards,
        openedByAgent: ({event}: {event: EventObject}) => event.agentCall?.reason === 'imperative',
      },
    },
  },
}

const DEFAULTS = {openDelay: 0, closeDelay: 120}
const POSITIONING = {strategy: 'fixed', placement: 'bottom-start', gutter: 6} as const

function withDefaults<Props extends {positioning?: hoverCard.PositioningOptions | undefined}>(props: Props) {
  return mergeProps(DEFAULTS, props, {
    get positioning(): hoverCard.PositioningOptions {
      return {...POSITIONING, ...props.positioning}
    },
  })
}

type HoverCardProps = UseHoverCardProps & {
  readonly dir?: never
  readonly getRootNode?: never
  trigger: JSX.Element
  triggerClass?: string
  children: JSX.Element
  class?: string
  label?: string
}

export function HoverCard(props: HoverCardProps): JSX.Element {
  const [machine] = splitProps(props, hoverCard.props)
  const service = useMachine({
    machine: agentHoverCard,
    props: withDefaults(machine),
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => hoverCard.connect(service, service.normalize))
  return (
    <Ark.RootProvider value={api}>
      <Trigger class={props.triggerClass} aria-label={props.label}>
        {props.trigger}
      </Trigger>
      <Ark.Positioner>
        <Ark.Content
          role={props.label === undefined ? undefined : 'group'}
          aria-label={props.label}
          class={`${CONTENT}  ${props.class ?? ''}`}
        >
          {props.children}
        </Ark.Content>
      </Ark.Positioner>
    </Ark.RootProvider>
  )
}

const GLIDE_MS = 260
const GLIDE_BOUNCE = 0.15
const CARD_BOX = `${CONTENT} relative box-content`
const CARD_LAYER = 'absolute top-0 left-0 w-max'

type CardLayer = {id: string; value: string; direction: number; leaving: boolean; element?: HTMLElement}
type CardSize = {width: number; height: number}
type CardState = {layers: CardLayer[]; glide: boolean; trigger: HTMLElement | null; size: CardSize | null}

type HoverCardGroupControl = {
  value: Accessor<string | null>
  open(value: string): void
  close(): void
}

type HoverCardGroupContextValue = {
  label: Accessor<string>
  state: CardState
  track(options: {id: string; element: HTMLElement}): void
  measure(size: CardSize): void
  control: HoverCardGroupControl
}

const HoverCardGroupContext = createContext<HoverCardGroupContextValue>()

function useGroupContext(): HoverCardGroupContextValue {
  const group = useContext(HoverCardGroupContext)
  if (!group) throw new Error('HoverCardGroup parts must be inside HoverCardGroup.Root')
  return group
}

export function useHoverCardGroup(): HoverCardGroupControl {
  return useGroupContext().control
}

function travel(options: {from: HTMLElement | null; to: HTMLElement | null}): number {
  if (!options.from || !options.to || options.from === options.to) return 0
  const forward = options.from.compareDocumentPosition(options.to) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1
  return options.to.dir === 'rtl' ? -forward : forward
}

function glideTransition(properties: readonly string[]): string {
  const easing = springEasing({duration: GLIDE_MS, bounce: GLIDE_BOUNCE})
  return properties.map((property) => `${property} ${GLIDE_MS}ms ${easing}`).join(', ')
}

type HoverCardGroupRootProps = {
  label: string
  openDelay?: number
  closeDelay?: number
  positioning?: hoverCard.PositioningOptions
  onValueChange?: (value: string | null) => void
  children: JSX.Element
}

function GroupRoot(props: HoverCardGroupRootProps): JSX.Element {
  const [machine] = splitProps(props, ['openDelay', 'closeDelay', 'positioning'])
  const [state, setState] = createStore<CardState>({layers: [], glide: false, trigger: null, size: null})

  const showOnly = (value: string | null): void => {
    setState({
      glide: false,
      layers: value === null ? [] : [{id: createUniqueId(), value, direction: 0, leaving: false}],
    })
  }

  const dropLayer = (id: string): void => {
    setState('layers', (layers) => layers.filter((layer) => layer.id !== id))
  }

  const swapTo = (options: {value: string; direction: number}): void => {
    if (prefersReducedMotion()) {
      showOnly(options.value)
      return
    }
    const {value, direction} = options
    const leaving = state.layers.filter((layer) => !layer.leaving)
    setState('glide', true)
    setState('layers', (layer) => !layer.leaving, 'leaving', true)
    setState('layers', (layers) => [...layers, {id: createUniqueId(), value, direction, leaving: false}])
    leaving.forEach((layer) => {
      const element = layer.element
      if (!element) {
        dropLayer(layer.id)
        return
      }
      element.getAnimations().forEach((animation) => animation.cancel())
      swapOut({element, direction, across: false}).finished.then(
        () => dropLayer(layer.id),
        () => dropLayer(layer.id),
      )
    })
  }

  const service = useMachine({
    machine: agentHoverCard,
    props: withDefaults(
      mergeProps(machine, {
        onOpenChange: (details: hoverCard.OpenChangeDetails) => {
          const value = details.open ? service.context.get('triggerValue') : null
          showOnly(value)
          props.onValueChange?.(value)
        },
        onTriggerValueChange: (details: hoverCard.TriggerValueChangeDetails) => {
          const from = state.trigger
          setState('trigger', details.triggerElement)
          if (!service.state.hasTag('open') || details.value === null) return
          swapTo({value: details.value, direction: travel({from, to: details.triggerElement})})
          props.onValueChange?.(details.value)
        },
      }),
    ),
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => hoverCard.connect(service, service.normalize))

  const control: HoverCardGroupControl = {
    value: () => (api().open ? api().triggerValue : null),
    open: (value) => {
      api().setTriggerValue(value)
      api().setOpen(true)
    },
    close: () => api().setOpen(false),
  }

  return (
    <HoverCardGroupContext.Provider
      value={{
        label: () => props.label,
        state,
        track: (options) => setState('layers', (layer) => layer.id === options.id, 'element', options.element),
        measure: (size) => setState('size', size),
        control,
      }}
    >
      <Ark.RootProvider value={api}>{props.children}</Ark.RootProvider>
    </HoverCardGroupContext.Provider>
  )
}

function GroupTrigger(props: {value: string} & JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  return <Trigger {...props} />
}

function CardLayerView(props: {layer: CardLayer; class?: string; children: (value: string) => JSX.Element}) {
  const group = useGroupContext()
  onMount(() => {
    const element = props.layer.element
    if (element && props.layer.direction !== 0) swapIn({element, direction: props.layer.direction, across: false})
  })
  return (
    <div
      ref={(element) => group.track({id: props.layer.id, element})}
      class={`${CARD_LAYER}  ${props.class ?? ''}`}
      aria-hidden={props.layer.leaving ? 'true' : undefined}
    >
      {props.children(props.layer.value)}
    </div>
  )
}

function GroupContent(props: {class?: string; children: (value: string) => JSX.Element}): JSX.Element {
  const group = useGroupContext()
  const active = () => group.state.layers.findLast((layer) => !layer.leaving)?.element
  createResizeObserver(active, (_, element, entry) => {
    if (element !== active()) return
    const [border] = entry.borderBoxSize
    group.measure({width: border?.inlineSize ?? element.offsetWidth, height: border?.blockSize ?? element.offsetHeight})
  })
  const size = (): JSX.CSSProperties => {
    const measured = group.state.size
    if (!measured) return {}
    return {
      '--card-width': `${measured.width}px`,
      '--card-height': `${measured.height}px`,
      width: 'var(--card-width)',
      height: 'var(--card-height)',
    }
  }
  const glides = () => group.state.glide && !prefersReducedMotion()
  return (
    <Ark.Positioner style={{transition: glides() ? glideTransition(['transform']) : 'none'}}>
      <Ark.Content
        role="group"
        aria-label={group.label()}
        class={CARD_BOX}
        style={{...size(), transition: glides() ? glideTransition(['width', 'height']) : 'none'}}
      >
        <For each={group.state.layers}>
          {(layer) => (
            <CardLayerView layer={layer} class={props.class}>
              {props.children}
            </CardLayerView>
          )}
        </For>
      </Ark.Content>
    </Ark.Positioner>
  )
}

export const HoverCardGroup = {Root: GroupRoot, Trigger: GroupTrigger, Content: GroupContent}
