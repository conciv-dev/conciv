import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {getPlacement} from '@zag-js/popper'
import {cx} from 'class-variance-authority'
import {
  createContext,
  createMemo,
  For,
  mergeProps,
  onCleanup,
  onMount,
  Show,
  splitProps,
  untrack,
  useContext,
  type JSX,
} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {LayerPortal} from './layer-portal.js'
import {createFrameLoop, type FrameLoop, type Spring} from './motion.js'
import {createTriggerGestures, type TriggerGestures} from './tooltip-gestures.js'
import {createTooltipMachine, type TooltipArming, type TooltipMachine, type TooltipTimings} from './tooltip-machine.js'
import {
  burnFuse,
  glideEasing,
  leanRotation,
  leanSettled,
  leanStep,
  popIn,
  readGlideOffset,
  sideFromPlacement,
  swapIn,
  swapOut,
} from './tooltip-motion.js'

export type TooltipProviderProps = Partial<TooltipTimings & TooltipMotion> & {children: JSX.Element}

export type TooltipProviderValue = {
  machine: TooltipMachine
  gestures: TriggerGestures
  layer: (key: string) => HTMLElement | undefined
}

type TooltipMotion = {lean: number; fuse: boolean}

type Parts = {
  box: HTMLDivElement | null
  positioner: HTMLDivElement | null
  layers: Partial<Record<string, HTMLElement>>
}

type Stage = {
  machine: TooltipMachine
  motion: TooltipMotion
  parts: Parts
  setParts: SetStoreFunction<Parts>
  lean: Lean
}

type Lean = {loop: FrameLoop; spring: Spring; position: number | undefined}

const DEFAULT_TIMINGS: TooltipTimings = {openDelay: 400, warmWindow: 300}
const DEFAULT_MOTION: TooltipMotion = {lean: 0, fuse: false}
const RESTING: Spring = {value: 0, velocity: 0}
const FUSE_GAP = 2

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-optical-2 text-chat-base font-chat font-medium leading-tight tracking-chat-tight shadow-tooltip origin-trigger tooltip-size tooltip-lean focus-visible:outline-none'
const LAYER = 'flex shrink-0 items-center justify-center'
const LEAVING = 'absolute inset-0'

const ProviderContext = createContext<TooltipProviderValue>()

export function useTooltipProvider(): TooltipProviderValue | undefined {
  return useContext(ProviderContext)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const [local, options] = splitProps(props, ['children'])
  const timings = mergeProps(DEFAULT_TIMINGS, options)
  const motion = mergeProps(DEFAULT_MOTION, options)
  const machine = createTooltipMachine({timings, environment: useEnvironmentContext()})
  const [parts, setParts] = createStore<Parts>({box: null, positioner: null, layers: {}})
  const lean: Lean = {loop: createFrameLoop((seconds) => tiltBox(stage, seconds)), spring: RESTING, position: undefined}
  const stage: Stage = {machine, motion, parts, setParts, lean}
  createResizeObserver(
    () => activeLayer(stage),
    (size) => sizeBox(stage, size),
  )
  const value: TooltipProviderValue = {
    machine,
    gestures: createTriggerGestures(machine),
    layer: (key) => parts.layers[key],
  }
  return (
    <ProviderContext.Provider value={value}>
      {local.children}
      <LayerPortal>
        <OneTooltip stage={stage} />
      </LayerPortal>
    </ProviderContext.Provider>
  )
}

function OneTooltip(props: {stage: Stage}): JSX.Element {
  const stage = untrack(() => props.stage)
  const {machine, motion} = stage
  const layerKeys = createMemo(() => readLayerKeys(machine))
  const arming = createMemo(() => (motion.fuse ? machine.arming() : undefined), undefined, {equals: isSameArming})
  return (
    <>
      <Ark.RootProvider value={machine.api} lazyMount unmountOnExit>
        <Ark.Positioner
          class={cx(POSITIONER, machine.glide() && 'tooltip-glide')}
          ref={(element) => mountPositioner(stage, element)}
          onTransitionRun={(event) => startLean(stage, event)}
          onTransitionEnd={(event) => settleGlide(stage, event)}
        >
          <Ark.Content class={BOX} ref={(element) => mountBox(stage, element)}>
            <Ark.Arrow class="tooltip-arrow">
              <Ark.ArrowTip />
            </Ark.Arrow>
            <For each={layerKeys()}>{(key) => <Layer stage={stage} memberKey={key} />}</For>
          </Ark.Content>
        </Ark.Positioner>
      </Ark.RootProvider>
      <Show when={arming()} keyed>
        {(armed) => <Fuse arming={armed} />}
      </Show>
    </>
  )
}

function isSameArming(previous: TooltipArming | undefined, next: TooltipArming | undefined): boolean {
  return previous?.element === next?.element
}

function readLayerKeys(machine: TooltipMachine): string[] {
  const leaving = machine.glide()?.leavingKey
  const active = machine.active.trigger()?.key
  return [leaving, active].filter((key) => key !== undefined && key !== null)
}

function activeLayer(stage: Stage): HTMLElement | undefined {
  const key = stage.machine.active.trigger()?.key
  return key === undefined ? undefined : stage.parts.layers[key]
}

function Layer(props: {stage: Stage; memberKey: string}): JSX.Element {
  const isLeaving = () => props.stage.machine.glide()?.leavingKey === props.memberKey
  return (
    <span
      class={cx(LAYER, isLeaving() && LEAVING)}
      aria-hidden={isLeaving() ? 'true' : undefined}
      ref={(element) => enterLayer(props.stage, {key: props.memberKey, element})}
    />
  )
}

function enterLayer(stage: Stage, layer: {key: string; element: HTMLElement}): void {
  stage.setParts('layers', layer.key, layer.element)
  onCleanup(() => stage.setParts('layers', layer.key, undefined))
  onMount(() => swapLayers(stage, layer.element))
}

function swapLayers(stage: Stage, entering: HTMLElement): void {
  const glide = stage.machine.glide()
  if (glide === undefined || glide.leavingKey === null) return
  const {leavingKey, travel} = glide
  const leaving = stage.parts.layers[leavingKey]
  if (leaving === undefined) stage.machine.endSwap(leavingKey)
  else swapOut({element: leaving, travel}).onfinish = () => stage.machine.endSwap(leavingKey)
  swapIn({element: entering, travel})
}

function sizeBox(stage: Stage, size: {width: number; height: number}): void {
  stage.parts.box?.style.setProperty('--tooltip-width', `${size.width}px`)
  stage.parts.box?.style.setProperty('--tooltip-height', `${size.height}px`)
}

function mountPositioner(stage: Stage, element: HTMLDivElement): void {
  element.style.setProperty('--tooltip-glide-ease', glideEasing())
  stage.setParts('positioner', element)
  onCleanup(() => stage.setParts('positioner', null))
}

function mountBox(stage: Stage, element: HTMLDivElement): void {
  if (stage.parts.box === element) return
  stage.setParts('box', element)
  onCleanup(() => stage.setParts('box', null))
  if (stage.machine.entrance() === 'cold') popIn({element, side: sideFromPlacement(element.dataset.side)})
}

function settleGlide(stage: Stage, event: TransitionEvent & {currentTarget: HTMLDivElement}): void {
  if (event.target === event.currentTarget && event.propertyName === 'transform') stage.machine.settle()
}

function startLean(stage: Stage, event: TransitionEvent & {currentTarget: HTMLDivElement}): void {
  if (stage.motion.lean === 0 || event.target !== event.currentTarget || event.propertyName !== 'transform') return
  stage.lean.position = undefined
  stage.lean.loop.start()
}

function tiltBox(stage: Stage, seconds: number): boolean {
  const {positioner, box: element} = stage.parts
  if (positioner === null || element === null) return restBox(stage)
  const side = sideFromPlacement(element.dataset.side)
  const position = readGlideOffset({positioner, side})
  const isGliding = positioner.getAnimations().length > 0
  const speed = isGliding && stage.lean.position !== undefined ? (position - stage.lean.position) / seconds : 0
  stage.lean.spring = leanStep({spring: stage.lean.spring, speed, seconds})
  stage.lean.position = position
  if (!isGliding && leanSettled(stage.lean.spring)) return restBox(stage)
  element.style.setProperty('--tooltip-lean', leanRotation({spring: stage.lean.spring, lean: stage.motion.lean, side}))
  return true
}

function restBox(stage: Stage): boolean {
  stage.lean.spring = RESTING
  stage.lean.position = undefined
  stage.parts.box?.style.removeProperty('--tooltip-lean')
  return false
}

function Fuse(props: {arming: TooltipArming}): JSX.Element {
  return (
    <span
      data-part="fuse"
      data-side={props.arming.side}
      aria-hidden="true"
      class={cx(POSITIONER, 'tooltip-fuse')}
      ref={(fuse) => placeFuse({fuse, arming: props.arming})}
    >
      <span
        ref={(bar) => onMount(() => burnFuse({element: bar, side: props.arming.side, duration: props.arming.delay}))}
      />
    </span>
  )
}

function placeFuse(options: {fuse: HTMLElement; arming: TooltipArming}): void {
  const {fuse, arming} = options
  const placement = {placement: arming.side, strategy: 'fixed', gutter: FUSE_GAP, defer: true} as const
  onCleanup(getPlacement(arming.element, fuse, placement))
}
