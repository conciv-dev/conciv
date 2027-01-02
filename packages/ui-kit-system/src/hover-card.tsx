import {cn} from './utils/cn.js'
import {resolveView} from './realm.js'
import {createStore} from 'solid-js/store'
import type {EventObject} from '@zag-js/core'
import * as hoverCard from '@zag-js/hover-card'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {mergeProps as chainProps} from '@zag-js/solid'
import {prefersReducedMotion} from './reduced-motion.js'
import {layeredPositioner} from './layered-positioner.js'
import {popIn, popOut, sideFromPlacement} from './motion.js'
import {connectLayer, useMachine} from './agent/use-machine.js'
import {HoverCard as Ark, useHoverCardContext, type UseHoverCardProps} from '@ark-ui/solid/hover-card'
import {
  createContext,
  createMemo,
  type JSX,
  mergeProps,
  onCleanup,
  onMount,
  Show,
  splitProps,
  useContext,
} from 'solid-js'

const CONTENT =
  'not-data-open:hidden data-open:block relative box-content z-dropdown rounded-lg overflow-hidden bg-base color-base border border-base shadow-lg text-sm font-sans focus-visible:outline-none'
const BODY = 'w-max'

const GLIDE_ID = 'hover-card-glide'
const GLIDE_MS = 300
const GLIDE_EASING = 'cubic-bezier(0.165, 0.84, 0.44, 1)'
const FADE_MS = 180
const FADE_EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
const FADE_FROM = 0.2

const Trigger = nativeFocusPart(Ark.Trigger, 'button')
const Positioner = layeredPositioner(Ark)

const {closed, open} = hoverCard.machine.states

type HoverCardParams = Parameters<NonNullable<hoverCard.Machine['watch']>>[0]

const agentHoverCard = {
  ...hoverCard,
  described: describeAnatomy(hoverCard.anatomy.build()),
  machine: {
    ...hoverCard.machine,
    watch: (params: HoverCardParams) => {
      hoverCard.machine.watch?.(params)
      params.track([() => params.prop('triggerValue')], () => params.send({type: 'CONTROLLED.TRIGGER_VALUE'}))
    },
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
      open: {
        ...open,
        on: {
          ...open.on,
          'TRIGGER_VALUE.SET': {target: 'open' as const, reenter: true, actions: ['setTriggerValue', 'reposition']},
          'CONTROLLED.TRIGGER_VALUE': {target: 'open' as const, reenter: true, actions: ['reposition']},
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

type CardMotion = {gliding: boolean; glideTo: string | null; body: HTMLElement | undefined}

type CardMotionContextValue = {
  motion: CardMotion
  bind: (body: HTMLElement) => void
  settle: () => void
  glided: () => void
}

const CardMotionContext = createContext<CardMotionContextValue>()

function useCardMotion(): CardMotionContextValue {
  const card = useContext(CardMotionContext)
  if (!card) throw new Error('HoverCard.Content must be inside HoverCard.Root')
  return card
}

function fadeIn(body: HTMLElement): void {
  body.animate([{opacity: FADE_FROM}, {opacity: 1}], {duration: FADE_MS, easing: FADE_EASING})
}

function glideTransition(properties: readonly string[]): string {
  return properties.map((property) => `${property} ${GLIDE_MS}ms ${GLIDE_EASING}`).join(', ')
}

type RootProps = UseHoverCardProps & {readonly dir?: never; readonly getRootNode?: never; children: JSX.Element}

function Root(props: RootProps): JSX.Element {
  const [machine] = splitProps(props, hoverCard.props)
  const [motion, setMotion] = createStore<CardMotion>({gliding: false, glideTo: null, body: undefined})
  const service = useMachine({
    machine: agentHoverCard,
    props: withDefaults(
      chainProps(machine, {
        onTriggerValueChange: (details: hoverCard.TriggerValueChangeDetails) => {
          const gliding = details.value !== null && service.state.hasTag('open') && !prefersReducedMotion()
          setMotion({gliding, glideTo: gliding ? details.value : null})
          if (gliding && motion.body) fadeIn(motion.body)
        },
      }),
    ),
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => connectLayer(agentHoverCard, service))
  return (
    <CardMotionContext.Provider
      value={{
        motion,
        bind: (body) => setMotion('body', body),
        settle: () => setMotion('gliding', false),
        glided: () => setMotion('glideTo', null),
      }}
    >
      <Ark.RootProvider value={api}>{props.children}</Ark.RootProvider>
    </CardMotionContext.Provider>
  )
}

type CardSize = {width: number; height: number}

type SizeBeforeSwap = {value: string | null; size: CardSize | undefined}

function Opened(props: {onOpen: () => void; onClose: () => void}): JSX.Element {
  onMount(() => props.onOpen())
  onCleanup(() => props.onClose())
  return undefined
}

function Swapped(props: {onSwap: () => void}): JSX.Element {
  onMount(() => props.onSwap())
  return undefined
}

function readCardSize(element: HTMLElement | undefined): CardSize | undefined {
  if (!element?.isConnected) return undefined
  const style = resolveView(element).getComputedStyle(element)
  const width = Number.parseFloat(style.width)
  const height = Number.parseFloat(style.height)
  return Number.isFinite(width) && Number.isFinite(height) ? {width, height} : undefined
}

function glideSize(element: HTMLElement, from: CardSize): void {
  element
    .getAnimations()
    .filter((animation) => animation.id === GLIDE_ID)
    .forEach((animation) => animation.cancel())
  const to = readCardSize(element)
  if (!to) return
  element.animate(
    [
      {width: `${from.width}px`, height: `${from.height}px`},
      {width: `${to.width}px`, height: `${to.height}px`},
    ],
    {id: GLIDE_ID, duration: GLIDE_MS, easing: GLIDE_EASING},
  )
}

function placedSide(element: HTMLElement) {
  return sideFromPlacement(element.dataset.placement)
}

function Content(props: JSX.HTMLAttributes<HTMLDivElement> & {children: JSX.Element}): JSX.Element {
  const card = useCardMotion()
  const api = useHoverCardContext()
  const [local, rest] = splitProps(props, ['class', 'children', 'ref'])
  const [exit, setExit] = createStore({closing: false})
  let content: HTMLDivElement | undefined
  let leaving: Animation | undefined
  const bindContent = (element: HTMLDivElement) => {
    content = element
    if (typeof local.ref === 'function') local.ref(element)
  }
  const enter = () => {
    leaving?.cancel()
    leaving = undefined
    setExit('closing', false)
    card.settle()
    if (content && !prefersReducedMotion()) popIn({element: content, side: placedSide(content)})
  }
  const leave = () => {
    if (!content?.isConnected || prefersReducedMotion()) return
    const animation = popOut({element: content, side: placedSide(content)})
    leaving = animation
    setExit('closing', true)
    animation.onfinish = () => {
      if (leaving !== animation) return
      leaving = undefined
      setExit('closing', false)
    }
  }
  const triggerValue = createMemo(() => api().triggerValue)
  const sizeBeforeSwap = createMemo<SizeBeforeSwap>(() => ({value: triggerValue(), size: readCardSize(content)}))
  const glideFrom = createMemo(() => {
    const before = sizeBeforeSwap()
    return card.motion.glideTo !== null && card.motion.glideTo === before.value ? before.size : undefined
  })
  const glide = (from: CardSize) => {
    if (content) glideSize(content, from)
    card.glided()
  }
  const box = (): JSX.CSSProperties => ({
    display: exit.closing ? 'block' : undefined,
    'pointer-events': exit.closing ? 'none' : undefined,
  })
  return (
    <Positioner
      style={{transition: card.motion.gliding ? glideTransition(['transform']) : undefined}}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'transform') card.settle()
      }}
    >
      <Ark.Content {...rest} ref={bindContent} class={cn(CONTENT, local.class)} style={box()}>
        <div ref={card.bind} class={BODY}>
          {local.children}
        </div>
      </Ark.Content>
      <Show when={api().open}>
        <Opened onOpen={enter} onClose={leave} />
      </Show>
      <Show when={glideFrom()} keyed>
        {(from) => <Swapped onSwap={() => glide(from)} />}
      </Show>
    </Positioner>
  )
}

export const HoverCard = {Root, Trigger, Content, Context: Ark.Context}
