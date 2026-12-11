import {Show, splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Progress as Ark} from '@ark-ui/solid/progress'

export type LoaderSize = 'sm' | 'md' | 'lg'

const ROOT =
  'flex flex-col items-center justify-center gap-8 [--loader-size:8rem] [--loader-label-size:1rem] [--loader-label-weight:500] [--loader-description-size:0.875rem] data-[size=sm]:[--loader-size:5rem] data-[size=sm]:[--loader-label-size:0.875rem] data-[size=sm]:[--loader-description-size:0.75rem] data-[size=lg]:[--loader-size:10rem] data-[size=lg]:[--loader-label-size:1.125rem] data-[size=lg]:[--loader-label-weight:600] data-[size=lg]:[--loader-description-size:1rem]'
const ROOT_PADDING = 'p-8'
const ORB =
  'relative size-$loader-size animate-loader-breathe animate-duration-[4s] animate-ease-[cubic-bezier(0.4,0,0.6,1)] animate-iteration-count-infinite motion-reduce:animate-none'
const ARC = 'absolute inset-0 rounded-pill'
const ARC_A = `${ARC} [opacity:0.8] [background:conic-gradient(from_var(--loader-angle-a),transparent_0deg,currentColor_90deg,transparent_180deg)] [mask:radial-gradient(circle_at_50%_50%,transparent_calc(36.5%_-_2px),black_36.5%,black_38.5%,transparent_calc(38.5%_+_2px))] animate-loader-sweep-a animate-duration-[3s] animate-ease-linear animate-iteration-count-infinite motion-reduce:hidden`
const ARC_B = `${ARC} [opacity:0.9] [background:conic-gradient(from_var(--loader-angle-b),transparent_0deg,currentColor_120deg,color-mix(in_srgb,currentColor_50%,transparent)_240deg,transparent_360deg)] [mask:radial-gradient(circle_at_50%_50%,transparent_calc(44%_-_2px),black_44%,black_48%,transparent_calc(48%_+_2px))] animate-loader-sweep-b animate-duration-[2.5s] animate-ease-[cubic-bezier(0.4,0,0.6,1)] animate-iteration-count-infinite motion-reduce:[background:color-mix(in_srgb,currentColor_50%,transparent)] motion-reduce:animate-none`
const ARC_C = `${ARC} [opacity:0.35] [background:conic-gradient(from_var(--loader-angle-c),transparent_0deg,color-mix(in_srgb,currentColor_60%,transparent)_45deg,transparent_90deg)] [mask:radial-gradient(circle_at_50%_50%,transparent_calc(54%_-_2px),black_54%,black_56%,transparent_calc(56%_+_2px))] animate-loader-sweep-c animate-duration-[4s] animate-ease-[cubic-bezier(0.4,0,0.6,1)] animate-iteration-count-infinite motion-reduce:hidden`
const ARC_D = `${ARC} [opacity:0.5] [background:conic-gradient(from_var(--loader-angle-d),transparent_0deg,color-mix(in_srgb,currentColor_40%,transparent)_20deg,transparent_40deg)] [mask:radial-gradient(circle_at_50%_50%,transparent_calc(62%_-_1.5px),black_62%,black_63%,transparent_calc(63%_+_1.5px))] animate-loader-sweep-d animate-duration-[3.5s] animate-ease-linear animate-iteration-count-infinite motion-reduce:hidden`
const FADE_IN_UP = 'animate-chat-fade-in-up animate-ease-out animate-fill-mode-backwards motion-reduce:animate-none'
const TEXT = `flex flex-col items-center gap-[0.75rem] text-center [max-inline-size:22ch] ${FADE_IN_UP} animate-duration-[1s] animate-delay-[0.4s]`
const LABEL = `[font-weight:var(--loader-label-weight)] [font-size:var(--loader-label-size)] leading-[1.15] tracking-[-0.02em] [text-wrap:balance] [overflow-wrap:anywhere] ${FADE_IN_UP} animate-duration-[0.8s] animate-delay-[0.6s]`
const DESCRIPTION = `[font-size:var(--loader-description-size)] leading-[1.45] tracking-[-0.01em] [text-wrap:pretty] [overflow-wrap:anywhere] ${FADE_IN_UP} animate-duration-[0.8s] animate-delay-[0.8s]`

const DEFAULT_TRANSLATIONS = {value: () => 'Loading'}

function LoaderArcs(): JSX.Element {
  return (
    <>
      <span class={ARC_A} />
      <span class={ARC_B} />
      <span class={ARC_C} />
      <span class={ARC_D} />
    </>
  )
}

function Root(
  props: Omit<ComponentProps<typeof Ark.Root>, 'value' | 'defaultValue'> & {
    size?: LoaderSize
    bare?: boolean
    immediate?: boolean
  },
): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'size', 'bare', 'immediate'])
  return (
    <Ark.Root
      translations={DEFAULT_TRANSLATIONS}
      {...rest}
      value={null}
      class={`${ROOT}  ${local.immediate ? '' : 'anim-show-delayed'}  ${local.bare ? '' : ROOT_PADDING}  ${local.class ?? ''}`}
      data-size={local.size ?? 'md'}
    />
  )
}

function Indicator(props: ComponentProps<typeof Ark.Track>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Track {...rest} class={`${ORB}  ${local.class ?? ''}`}>
      <Show when={local.children !== undefined} fallback={<LoaderArcs />}>
        {local.children}
      </Show>
    </Ark.Track>
  )
}

function Text(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={`${TEXT}  ${local.class ?? ''}`} />
}

function Label(props: ComponentProps<typeof Ark.Label>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={`${LABEL}  ${local.class ?? ''}`} />
}

function Description(props: ComponentProps<'p'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <p {...rest} class={`${DESCRIPTION}  ${local.class ?? ''}`} />
}

export const Loader = Object.assign({}, Ark, {Root, Indicator, Text, Label, Description})
