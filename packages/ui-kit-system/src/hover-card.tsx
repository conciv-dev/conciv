import {
  createContext,
  createMemo,
  mergeProps,
  onCleanup,
  onMount,
  Show,
  splitProps,
  useContext,
  type JSX,
} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {HoverCard as Ark, useHoverCardContext, type UseHoverCardProps} from '@ark-ui/solid/hover-card'
import {mergeProps as chainProps} from '@zag-js/solid'
import * as hoverCard from '@zag-js/hover-card'
import type {EventObject} from '@zag-js/core'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {prefersReducedMotion} from './motion.js'
import {popIn, popOut, sideFromPlacement} from './tooltip-motion.js'

const CONTENT =
  'hidden data-open:block relative box-content z-2147483647 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-chat-sm font-chat focus-visible:outline-none'
const BODY = 'absolute w-max'

const GLIDE_MS = 300
const GLIDE_EASING = 'cubic-bezier(0.165, 0.84, 0.44, 1)'
const FADE_MS = 180
const FADE_EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
const FADE_FROM = 0.2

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

type CardMotion = {gliding: boolean; body: HTMLElement | undefined}

type CardMotionContextValue = {motion: CardMotion; bind: (body: HTMLElement) => void; settle: () => void}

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
  const [motion, setMotion] = createStore<CardMotion>({gliding: false, body: undefined})
  const service = useMachine({
    machine: agentHoverCard,
    props: withDefaults(
      chainProps(machine, {
        onTriggerValueChange: (details: hoverCard.TriggerValueChangeDetails) => {
          const gliding = details.value !== null && service.state.hasTag('open') && !prefersReducedMotion()
          setMotion('gliding', gliding)
          if (gliding && motion.body) fadeIn(motion.body)
        },
      }),
    ),
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => hoverCard.connect(service, service.normalize))
  return (
    <CardMotionContext.Provider
      value={{motion, bind: (body) => setMotion('body', body), settle: () => setMotion('gliding', false)}}
    >
      <Ark.RootProvider value={api}>{props.children}</Ark.RootProvider>
    </CardMotionContext.Provider>
  )
}

type CardSize = {width: number; height: number}

function Opened(props: {onOpen: () => void; onClose: () => void}): JSX.Element {
  onMount(() => props.onOpen())
  onCleanup(() => props.onClose())
  return undefined
}

function placedSide(element: HTMLElement) {
  return sideFromPlacement(element.dataset.placement)
}

function Content(props: JSX.HTMLAttributes<HTMLDivElement> & {children: JSX.Element}): JSX.Element {
  const card = useCardMotion()
  const api = useHoverCardContext()
  const [local, rest] = splitProps(props, ['class', 'children', 'ref'])
  const [size, setSize] = createStore<Partial<CardSize>>({})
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
    if (content) popIn({element: content, side: placedSide(content)})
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
  createResizeObserver(
    () => card.motion.body,
    (_, body, entry) => {
      const [border] = entry.borderBoxSize
      setSize({width: border?.inlineSize ?? body.offsetWidth, height: border?.blockSize ?? body.offsetHeight})
    },
  )
  const box = (): JSX.CSSProperties => ({
    '--card-width': size.width === undefined ? undefined : `${size.width}px`,
    '--card-height': size.height === undefined ? undefined : `${size.height}px`,
    width: size.width === undefined ? undefined : 'var(--card-width)',
    height: size.height === undefined ? undefined : 'var(--card-height)',
    transition: card.motion.gliding ? glideTransition(['width', 'height']) : undefined,
    display: exit.closing ? 'block' : undefined,
    'pointer-events': exit.closing ? 'none' : undefined,
  })
  return (
    <Ark.Positioner
      style={{transition: card.motion.gliding ? glideTransition(['transform']) : undefined}}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'transform') card.settle()
      }}
    >
      <Ark.Content {...rest} ref={bindContent} class={`${CONTENT}  ${local.class ?? ''}`} style={box()}>
        <div ref={card.bind} class={BODY}>
          {local.children}
        </div>
      </Ark.Content>
      <Show when={api().open}>
        <Opened onOpen={enter} onClose={leave} />
      </Show>
    </Ark.Positioner>
  )
}

export const HoverCard = {Root, Trigger, Content, Context: Ark.Context}
