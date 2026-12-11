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

const SCOPE = 'title-bar'
const ROOT = 'titlebar-frame flex-1 min-h-0'
const BAR = 'titlebar-row titlebar-fold'
const START = 'flex items-center justify-end gap-x-inherit min-w-0'
const CENTER = 'titlebar-bar flex items-center min-w-0 rounded-chat-lg'
const END = 'flex items-center justify-start gap-x-inherit min-w-0'
const CONTENT = 'titlebar-content flex flex-col min-w-0'
const FADE = 'titlebar-fade'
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
      <div {...mergeProps(() => api().getRootProps(), rest, {class: `${ROOT} ${local.class ?? ''}`})}>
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
      {...mergeProps(() => titleBar?.().getBarProps() ?? parts.bar.attrs, rest, {class: `${BAR} ${local.class ?? ''}`})}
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
      {...mergeProps(() => titleBar?.().getContentProps() ?? parts.content.attrs, rest, {
        class: `${CONTENT} ${local.class ?? ''}`,
      })}
    >
      {local.children}
    </div>
  )
}

function Keep(props: MarkerProps): JSX.Element {
  const titleBar = useTitleBar()
  return untrack(() => props.asChild((own) => mergeProps(() => titleBar?.().getKeepProps() ?? parts.keep.attrs, own)))
}

function Fade(props: MarkerProps): JSX.Element {
  const titleBar = useTitleBar()
  return untrack(() =>
    props.asChild((own) => mergeProps(() => titleBar?.().getFadeProps() ?? {...parts.fade.attrs, class: FADE}, own)),
  )
}

export const TitleBar = {Root, Bar, Start, Center, End, Content, Keep, Fade}
