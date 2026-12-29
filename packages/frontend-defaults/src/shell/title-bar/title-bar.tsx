import {
  createContext,
  createMemo,
  splitProps,
  untrack,
  useContext,
  type Accessor,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {mergeProps} from '@zag-js/solid'
import {useMachine} from '@conciv/ui-kit-system/agent'
import * as fold from './fold.js'
import {parts} from './fold.anatomy.js'
import type {FoldApi, TitleBarScroll} from './fold.types.js'
import {TITLEBAR_FADE} from './title-bar-classes.js'

const SCOPE = 'title-bar'
const FRAME =
  '@container grid [--titlebar-height:clamp(44px,calc(10.57px_+_9.29cqi),57px)] [--titlebar-folded:30px] [--titlebar-reach:calc(var(--titlebar-height)_-_var(--titlebar-folded))] [--titlebar-edge:calc(var(--titlebar-height)_-_var(--fold,0)_*_var(--titlebar-reach))]'
const ROOT = `${FRAME} flex-1 min-h-0`
const ROW =
  'col-start-1 row-start-1 z-nav self-start h-[var(--titlebar-height)] grid [--titlebar-side:calc(14px_+_8px_+_14px_+_clamp(4px,1.6cqi,8px)_+_clamp(24px,6.5cqi,32px))] grid-cols-[var(--titlebar-side)_minmax(0,1fr)_var(--titlebar-side)] items-center px-[clamp(8px,2.6cqi,14px)] gap-x-[clamp(4px,1.6cqi,8px)] bg-base data-[folded]:cursor-pointer'
const FOLD =
  '[clip-path:inset(-100vh_-100vw_calc(var(--fold,0)_*_var(--titlebar-reach)_-_(1_-_min(1,var(--fold,0)_*_100000))_*_100vh)_-100vw)] [background-image:linear-gradient(to_bottom,transparent_calc(var(--titlebar-edge)_-_clamp(0px,var(--fold,0)*100000px,1px)),var(--chat-border)_calc(var(--titlebar-edge)_-_clamp(0px,var(--fold,0)*100000px,1px)),var(--chat-border)_var(--titlebar-edge),transparent_var(--titlebar-edge))]'
const BAR = `${ROW} ${FOLD}`
const START = 'flex items-center justify-end gap-x-inherit min-w-0'
const CENTER =
  'relative justify-self-center w-full max-w-[680px] h-[clamp(30px,9cqi,40px)] text-[length:clamp(12px,3.6cqi,14px)] [translate:0_calc(var(--fold,0)_*_-1_*_var(--titlebar-reach)_/_2)] bg-[color-mix(in_srgb,var(--chat-fill)_calc((1_-_var(--fold,0))_*_100%),transparent)] flex items-center min-w-0 rounded-xl'
const END = 'flex items-center justify-start gap-x-inherit min-w-0'
const CONTENT =
  'col-start-1 row-start-1 min-h-0 pt-[var(--titlebar-height)] data-[overlay]:pt-0 data-[overlay]:[--thread-scrollbar-inset:var(--titlebar-height)] [&[data-overlay]_[data-thread-viewport]]:pbs-[var(--titlebar-height)] [&[data-overlay]_[data-thread-viewport]]:[mask-image:linear-gradient(to_bottom,transparent_var(--titlebar-folded),#000_var(--titlebar-height))] flex flex-col min-w-0'
const FOLD_PROPS = ['scroll'] as const

const TitleBarContext = createContext<Accessor<FoldApi>>()

export function useTitleBar(): Accessor<FoldApi> | undefined {
  return useContext(TitleBarContext)
}

type RootProps = ComponentProps<'div'> & {scroll?: TitleBarScroll | undefined}
type ScrollGeneration = {scroll: TitleBarScroll | undefined; generation: number}

type Marked = {class?: string}
type MarkerProps = {asChild: (markedProps: <Own extends object>(own: Own) => Marked & Own) => JSX.Element}

function Root(props: RootProps): JSX.Element {
  const [machineProps, local, rest] = splitProps(props, FOLD_PROPS, ['class', 'children'])
  const adapter = createMemo<ScrollGeneration>(
    (last) =>
      machineProps.scroll === last.scroll ? last : {scroll: machineProps.scroll, generation: last.generation + 1},
    {scroll: undefined, generation: 0},
  )
  const service = useMachine({
    machine: fold,
    props: {
      get scroll() {
        return adapter().scroll
      },
      get generation() {
        return adapter().generation
      },
    },
  })
  const api = createMemo(() => fold.connect(service, service.normalize))
  return (
    <TitleBarContext.Provider value={api}>
      <div {...mergeProps(() => api().getRootProps(), rest, {class: `${ROOT} ${local.class ?? ''}`}, parts.root.attrs)}>
        {local.children}
      </div>
    </TitleBarContext.Provider>
  )
}

function Bar(props: ComponentProps<'header'>): JSX.Element {
  const titleBar = useTitleBar()
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <header
      {...mergeProps(
        () => titleBar?.().getBarProps() ?? parts.bar.attrs,
        rest,
        {class: `${BAR} ${local.class ?? ''}`},
        parts.bar.attrs,
      )}
    >
      {local.children}
    </header>
  )
}

function Start(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div data-scope={SCOPE} data-part="start" {...rest} class={`${START} ${local.class ?? ''}`} />
}

function Center(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div data-scope={SCOPE} data-part="center" {...rest} class={`${CENTER} ${local.class ?? ''}`} />
}

function End(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div data-scope={SCOPE} data-part="end" {...rest} class={`${END} ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<'div'>): JSX.Element {
  const titleBar = useTitleBar()
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <div
      {...mergeProps(
        () => titleBar?.().getContentProps() ?? parts.content.attrs,
        rest,
        {class: `${CONTENT} ${local.class ?? ''}`},
        parts.content.attrs,
      )}
    >
      {local.children}
    </div>
  )
}

function Keep(props: MarkerProps): JSX.Element {
  const titleBar = useTitleBar()
  return untrack(() =>
    props.asChild((own) => mergeProps(() => titleBar?.().getKeepProps() ?? parts.keep.attrs, own, parts.keep.attrs)),
  )
}

function Fade(props: MarkerProps): JSX.Element {
  const titleBar = useTitleBar()
  return untrack(() =>
    props.asChild((own) =>
      mergeProps(
        () => titleBar?.().getFadeProps() ?? {...parts.fade.attrs, class: TITLEBAR_FADE},
        own,
        parts.fade.attrs,
      ),
    ),
  )
}

export const TitleBar = {Root, Bar, Start, Center, End, Content, Keep, Fade}
