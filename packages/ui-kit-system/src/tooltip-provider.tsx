import {cn} from './utils/cn.js'
import {resolveView} from './realm.js'
import {getPlacement} from '@zag-js/popper'
import {LayerPortal} from './layer-portal.js'
import {ReactiveMap} from '@solid-primitives/map'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {createTriggerGestures, type TriggerGestures} from './tooltip-gestures.js'
import {
  createFrameLoop,
  type FrameLoop,
  type FrameTick,
  popIn,
  popOut,
  sideFromPlacement,
  type Spring,
} from './motion.js'
import {
  burnFuse,
  fuseOrientation,
  glideEasing,
  isLeanSettled,
  leanRotation,
  leanStep,
  readGlideOffset,
  swapIn,
  swapOut,
} from './tooltip-motion.js'
import {
  createTooltipMachine,
  type TooltipApi,
  type TooltipArming,
  type TooltipGlide,
  type TooltipMachine,
  type TooltipTimings,
} from './tooltip-machine.js'
import {
  type Accessor,
  createContext,
  createMemo,
  createRenderEffect,
  For,
  type JSX,
  mergeProps,
  on,
  onCleanup,
  onMount,
  Show,
  splitProps,
  untrack,
  useContext,
} from 'solid-js'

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
}
type BoxSize = {width: number; height: number}
type SizeBeforeSwap = {key: string | null; size: BoxSize | undefined}
type Stage = {
  machine: TooltipMachine
  motion: TooltipMotion
  parts: Parts
  setParts: SetStoreFunction<Parts>
  layers: ReactiveMap<string, HTMLElement>
  lean: {spring: Spring; position: number | undefined}
  sizeBeforeSwap: Accessor<SizeBeforeSwap>
}
type PositionerTransition = TransitionEvent & {currentTarget: HTMLDivElement}
type LeanStart = {stage: Stage; loop: FrameLoop; event: PositionerTransition}

const DEFAULT_TIMINGS: TooltipTimings = {openDelay: 400, warmWindow: 300}
const DEFAULT_MOTION: TooltipMotion = {lean: 0, fuse: false}
const RESTING: Spring = {value: 0, velocity: 0}
const FUSE_GAP = 2
const GLIDE_MS = 320
const TOOLTIP_SIZE_GLIDE = 'tooltip-size-glide'

const POSITIONER = 'z-tooltip pointer-events-none'

const GLIDE =
  '[transition:transform_320ms_var(--tooltip-glide-ease)] [&_[data-part=arrow]]:[transition:left_320ms_var(--tooltip-glide-ease),top_320ms_var(--tooltip-glide-ease)]'

const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-optical-2 shadow-tooltip origin-[var(--transform-origin)] text-sm font-sans font-medium leading-tight tracking-chat-tight [rotate:var(--tooltip-lean)] focus-visible:outline-none'

const SIZE = 'box-content'

const ARROW = '[--arrow-size:8px] [--arrow-background:var(--chat-surface)] *:rounded-xs'

const LAYER = 'flex shrink-0 items-center justify-center data-[leaving]:absolute data-[leaving]:inset-0'

const FUSE =
  'fixed top-0 left-0 invisible data-[placed]:visible [transform:translate3d(var(--x),var(--y),0)] w-[var(--reference-width)] h-0.5 px-1 data-[orientation=vertical]:w-0.5 data-[orientation=vertical]:h-[var(--reference-height)] data-[orientation=vertical]:px-0 data-[orientation=vertical]:py-1 *:block *:size-full *:rounded-full *:bg-primary *:origin-top-left'

const ProviderContext = createContext<TooltipProviderValue>()

export function useTooltipProvider(): TooltipProviderValue | undefined {
  return useContext(ProviderContext)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const [local, timingOptions, motionOptions] = splitProps(props, ['children'], ['openDelay', 'warmWindow'])
  const timings = mergeProps(DEFAULT_TIMINGS, timingOptions)
  const motion = mergeProps(DEFAULT_MOTION, motionOptions)
  const environment = useEnvironmentContext()
  const machine = createTooltipMachine({timings, environment})
  const [parts, setParts] = createStore<Parts>({box: null, positioner: null})
  const layers = new ReactiveMap<string, HTMLElement>()
  const sizeBeforeSwap = createMemo(() => ({key: machine.active.key(), size: readBoxSize(parts.box)}))
  const stage: Stage = {
    machine,
    motion,
    parts,
    setParts,
    layers,
    lean: {spring: RESTING, position: undefined},
    sizeBeforeSwap,
  }
  const value: TooltipProviderValue = {
    machine,
    gestures: createTriggerGestures(machine, environment),
    layer: (key) => layers.get(key),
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

function readBoxSize(element: HTMLElement | null): BoxSize | undefined {
  if (!element?.isConnected) return undefined
  const style = resolveView(element).getComputedStyle(element)
  const width = Number.parseFloat(style.width)
  const height = Number.parseFloat(style.height)
  return Number.isFinite(width) && Number.isFinite(height) ? {width, height} : undefined
}

function stopSizeGlide(box: HTMLElement | null): void {
  box
    ?.getAnimations()
    .filter((animation) => animation.id === TOOLTIP_SIZE_GLIDE)
    .forEach((animation) => animation.cancel())
}

function glideBoxSize(box: HTMLElement, {from, entering}: {from: BoxSize; entering: HTMLElement}): void {
  stopSizeGlide(box)
  const to = readBoxSize(entering)
  if (!to) return
  box.animate(
    [
      {width: `${from.width}px`, height: `${from.height}px`},
      {width: `${to.width}px`, height: `${to.height}px`},
    ],
    {id: TOOLTIP_SIZE_GLIDE, duration: GLIDE_MS, easing: glideEasing()},
  )
}

function OneTooltip(props: {stage: Stage}): JSX.Element {
  const stage = untrack(() => props.stage)
  const {machine, motion} = stage
  const leanLoop = createFrameLoop((seconds) => tiltBox(stage, seconds))
  const layerKeys = createMemo(() => readLayerKeys(machine))
  const arming = createMemo(() => (motion.fuse ? machine.arming() : null), null, {equals: isSameArmedTrigger})
  const boxApi = createMemo(() => keepShownWhileExiting(machine))
  return (
    <>
      <Ark.RootProvider value={boxApi} lazyMount unmountOnExit>
        {/* oxlint-disable-next-line conciv/no-raw-positioner -- the provider portals one OneTooltip root for every tooltip on the page, so this positioner is already in the layer and a second portal per tooltip would re-enter it */}
        <Ark.Positioner
          data-layer="tooltip"
          class={cn(POSITIONER, machine.glide.current() && GLIDE)}
          ref={(element) => mountPositioner(stage, element)}
          onTransitionRun={(event) => startLean({stage, loop: leanLoop, event})}
          onTransitionEnd={(event) => settleGlide(stage, event)}
        >
          <Ark.Content class={cn(BOX, SIZE)} ref={(element) => mountBox(stage, element)}>
            <Ark.Arrow class={ARROW}>
              <Ark.ArrowTip />
            </Ark.Arrow>
            <For each={layerKeys()}>{(key) => <Layer stage={stage} memberKey={key} />}</For>
          </Ark.Content>
        </Ark.Positioner>
      </Ark.RootProvider>
      <Show when={arming()} keyed>
        {(armed) => <Fuse arming={armed} />}
      </Show>
      <Show when={machine.exit.playing()}>
        <BoxExit stage={stage} />
      </Show>
    </>
  )
}

function keepShownWhileExiting(machine: TooltipMachine): TooltipApi {
  const api = machine.api()
  return machine.exit.playing() ? {...api, open: true} : api
}

function readLayerKeys(machine: TooltipMachine): string[] {
  const leaving = machine.glide.current()?.leavingKey
  const active = machine.active.key()
  return [leaving, active].filter((key) => key !== undefined && key !== null)
}

function isSameArmedTrigger(previous: TooltipArming | null, next: TooltipArming | null): boolean {
  return previous?.element === next?.element
}

function mountPositioner(stage: Stage, element: HTMLDivElement): void {
  element.style.setProperty('--tooltip-glide-ease', glideEasing())
  stage.setParts('positioner', element)
  onCleanup(() => stage.setParts('positioner', null))
}

function startLean({stage, loop, event}: LeanStart): void {
  if (stage.motion.lean === 0 || !isOwnTransform(event)) return
  stage.lean.position = undefined
  loop.start()
}

function tiltBox(stage: Stage, seconds: number): FrameTick {
  const {positioner, box} = stage.parts
  if (positioner === null || box === null) return restBox(stage)
  const side = sideFromPlacement(box.dataset.side)
  const position = readGlideOffset({positioner, side})
  const isGliding = positioner.getAnimations().length > 0
  const speed = isGliding && stage.lean.position !== undefined ? (position - stage.lean.position) / seconds : 0
  stage.lean.spring = leanStep({spring: stage.lean.spring, speed, seconds})
  stage.lean.position = position
  if (!isGliding && isLeanSettled(stage.lean.spring)) return restBox(stage)
  box.style.setProperty('--tooltip-lean', leanRotation({spring: stage.lean.spring, lean: stage.motion.lean, side}))
  return 'next-frame'
}

function restBox(stage: Stage): FrameTick {
  stage.lean = {spring: RESTING, position: undefined}
  stage.parts.box?.style.removeProperty('--tooltip-lean')
  return 'done'
}

function settleGlide(stage: Stage, event: PositionerTransition): void {
  if (isOwnTransform(event)) stage.machine.glide.settle()
}

function isOwnTransform(event: PositionerTransition): boolean {
  return event.target === event.currentTarget && event.propertyName === 'transform'
}

function mountBox(stage: Stage, box: HTMLDivElement): void {
  const isArkPresenceRecall = stage.parts.box === box
  if (isArkPresenceRecall) return
  stage.setParts('box', box)
  onCleanup(() => stage.setParts('box', null))
  if (stage.machine.entrance() === 'cold') popIn({element: box, side: sideFromPlacement(box.dataset.side)})
}

function BoxExit(props: {stage: Stage}): JSX.Element {
  const {machine, parts} = untrack(() => props.stage)
  if (parts.box === null) {
    machine.exit.end()
    return undefined
  }
  const exit = popOut({element: parts.box, side: sideFromPlacement(parts.box.dataset.side)})
  exit.effect?.updateTiming({fill: 'forwards'})
  exit.finished.then(() => endExit(machine, exit), dropUnstartedExit)
  onCleanup(() => reviveBox(exit))
  return undefined
}

function endExit(machine: TooltipMachine, exit: Animation): void {
  if (exit.playbackRate > 0) machine.exit.end()
}

function reviveBox(exit: Animation): void {
  if (exit.pending) exit.cancel()
  else exit.reverse()
}

function dropUnstartedExit(): void {}

function Layer(props: {stage: Stage; memberKey: string}): JSX.Element {
  const isLeaving = () => props.stage.machine.glide.current()?.leavingKey === props.memberKey
  return (
    <span
      class={LAYER}
      aria-hidden={isLeaving() ? 'true' : undefined}
      ref={(element) => enterLayer(props.stage, {key: props.memberKey, element})}
    />
  )
}

function enterLayer(stage: Stage, layer: {key: string; element: HTMLElement}): void {
  stage.layers.set(layer.key, layer.element)
  onCleanup(() => stage.layers.delete(layer.key))
  onMount(() => swapLayers(stage, layer.element))
  createRenderEffect(on(stage.machine.glide.current, (glide, previous) => placeLayer(stage, {layer, glide, previous})))
}

function placeLayer(
  stage: Stage,
  change: {
    layer: {key: string; element: HTMLElement}
    glide: TooltipGlide | null
    previous: TooltipGlide | null | undefined
  },
): void {
  const {layer, glide, previous} = change
  layer.element.toggleAttribute('data-leaving', glide?.leavingKey === layer.key)
  if (glide === null) stopSizeGlide(stage.parts.box)
  if (previous !== undefined) swapWhenReentered(stage, layer)
}

function swapWhenReentered(stage: Stage, layer: {key: string; element: HTMLElement}): void {
  const leavingKey = stage.machine.glide.current()?.leavingKey
  const isEntering = stage.machine.active.key() === layer.key
  if (isEntering && leavingKey !== undefined && leavingKey !== null) swapLayers(stage, layer.element)
}

function swapLayers(stage: Stage, entering: HTMLElement): void {
  const glide = stage.machine.glide.current()
  if (glide === null || glide.leavingKey === null) return
  const {leavingKey, travel} = glide
  const from = stage.sizeBeforeSwap().size
  if (from !== undefined && stage.parts.box !== null) glideBoxSize(stage.parts.box, {from, entering})
  const endSwap = () => stage.machine.glide.endSwap(leavingKey)
  const leaving = stage.layers.get(leavingKey)
  if (leaving === undefined) endSwap()
  else swapOut({element: leaving, travel}).finished.then(endSwap, yieldToNewerSwap)
  swapIn({element: entering, travel}).finished.then(() => settleStillGlide(stage), yieldToNewerSwap)
}

function settleStillGlide(stage: Stage): void {
  const {positioner} = stage.parts
  if (positioner !== null && positioner.getAnimations().length === 0) stage.machine.glide.settle()
}

function yieldToNewerSwap(): void {}

function Fuse(props: {arming: TooltipArming}): JSX.Element {
  const orientation = () => fuseOrientation(props.arming.side)
  return (
    <span
      data-part="fuse"
      data-orientation={orientation()}
      aria-hidden="true"
      class={cn(POSITIONER, FUSE)}
      ref={(fuse) => placeFuse({fuse, arming: props.arming})}
    >
      <span
        ref={(bar) => onMount(() => burnFuse({element: bar, orientation: orientation(), duration: props.arming.delay}))}
      />
    </span>
  )
}

function placeFuse(options: {fuse: HTMLElement; arming: TooltipArming}): void {
  const {fuse, arming} = options
  const placement = {placement: arming.side, strategy: 'fixed', gutter: FUSE_GAP, defer: true} as const
  onCleanup(getPlacement(arming.element, fuse, {...placement, onComplete: () => markPlaced(fuse)}))
}

function markPlaced(fuse: HTMLElement): void {
  fuse.dataset.placed = ''
}
