import {createContext, onMount, Show, splitProps, useContext, type JSX} from 'solid-js'
import {chatKitErrors} from '@conciv/errors'
import {ClipboardCopyButton, cn, Collapsible, prefersReducedMotion} from '@conciv/ui-kit-system'
import {FOCUS_INSET} from '../../styled/classes.js'
import {FoldIndicator} from '../../styled/trace/trace-row.js'
import {followNewestLine} from '../../behaviors/follow-newest-line.js'
import {
  HEADER_ROW,
  HEADER_TEXT_BOX,
  SUNKEN_SURFACE,
  TITLE_ROW,
  TITLE_TRIGGER as BLOCK_TITLE_TRIGGER,
} from './code-block.js'

export type TranscriptTone = 'normal' | 'quiet' | 'warning' | 'error'

const TONE_TEXT: Record<TranscriptTone, string> = {
  normal: 'color-base',
  quiet: 'color-faint',
  warning: 'color-warning',
  error: 'color-error',
}

const ROOT = `${SUNKEN_SURFACE} flex flex-col min-w-0 w-full overflow-hidden`
const HEADER = `${HEADER_ROW} in-data-closed:border-transparent`
const TITLE_TRIGGER = `${BLOCK_TITLE_TRIGGER} trans-color-bg hover:color-base`
const LABEL = `${HEADER_TEXT_BOX} truncate font-medium color-muted`
const COUNT = 'shrink-0 font-mono tabular-nums'
const ACTIONS = 'flex flex-none items-center gap-0.5'
const VIEWPORT = `w-full max-h-17lh overflow-y-auto ${FOCUS_INSET}`
const LIST = 'flex flex-col list-none min-w-0 py-2'
const ROW = 'flex items-start gap-2 min-w-0 px-2 anim-combo'
const STAMP = 'shrink-0 font-mono text-xs leading-chat-gutter tabular-nums color-faint'
const MARK = 'inline-flex shrink-0 items-center icon-sm leading-chat-gutter'
const TEXT = 'flex-1 min-w-0 margin-reset font-mono text-xs leading-chat-gutter whitespace-pre-wrap wrap-anywhere'
const META = 'shrink-0 font-mono text-xs leading-chat-gutter tabular-nums color-faint'
const SPOKEN = 'sr-only margin-reset whitespace-pre-wrap'

type TranscriptContextValue = {
  label: () => string
  live: () => boolean
  foldable: () => boolean
  spoken: () => boolean
}

const TranscriptContext = createContext<TranscriptContextValue>()

function useTranscript(): TranscriptContextValue {
  const transcript = useContext(TranscriptContext)
  if (!transcript) throw chatKitErrors.OUTSIDE_PROVIDER({part: 'Transcript parts', provider: 'a Transcript'})
  return transcript
}

export type TranscriptProps = {
  label: string
  live?: boolean
  foldable?: boolean
  defaultOpen?: boolean
  class?: string
  children: JSX.Element
}

export function Transcript(props: TranscriptProps): JSX.Element {
  const [local] = splitProps(props, ['label', 'live', 'foldable', 'defaultOpen', 'class', 'children'])
  const transcript: TranscriptContextValue = {
    label: () => local.label,
    live: () => local.live === true,
    foldable: () => local.foldable !== false,
    spoken: () => !prefersReducedMotion(),
  }
  return (
    <TranscriptContext.Provider value={transcript}>
      <Show
        when={transcript.foldable()}
        fallback={
          <div class={cn(ROOT, local.class)} data-transcript="">
            {local.children}
          </div>
        }
      >
        <Collapsible.Root class={cn(ROOT, local.class)} defaultOpen={local.defaultOpen} data-transcript="">
          {local.children}
        </Collapsible.Root>
      </Show>
    </TranscriptContext.Provider>
  )
}

export function TranscriptHeader(props: {children: JSX.Element}): JSX.Element {
  return (
    <div class={HEADER} data-transcript-header="">
      {props.children}
    </div>
  )
}

export function TranscriptTitle(props: {children: JSX.Element}): JSX.Element {
  const transcript = useTranscript()
  return (
    <Show
      when={transcript.foldable()}
      fallback={
        <span class={TITLE_ROW}>
          <span class={LABEL}>{transcript.label()}</span>
          {props.children}
        </span>
      }
    >
      <Collapsible.Trigger class={TITLE_TRIGGER}>
        <span class={LABEL}>{transcript.label()}</span>
        {props.children}
        <FoldIndicator shown />
      </Collapsible.Trigger>
    </Show>
  )
}

export function TranscriptActions(props: {children: JSX.Element}): JSX.Element {
  return <div class={ACTIONS}>{props.children}</div>
}

export function TranscriptCopyButton(props: {text: string}): JSX.Element {
  return <ClipboardCopyButton text={props.text} size="icon-xs" class="shrink-0" />
}

export function TranscriptCount(props: {tone?: TranscriptTone; children: JSX.Element}): JSX.Element {
  return <span class={`${COUNT}  ${TONE_TEXT[props.tone ?? 'quiet']}`}>{props.children}</span>
}

export function TranscriptViewport(props: {children: JSX.Element}): JSX.Element {
  const transcript = useTranscript()
  let scroller: HTMLDivElement | undefined
  let content: HTMLDivElement | undefined
  onMount(() => {
    if (scroller === undefined || content === undefined) return
    followNewestLine({scroller, content, live: transcript.live})
  })
  const viewport = (): JSX.Element => (
    <div
      ref={(element) => (scroller = element)}
      class={VIEWPORT}
      role="group"
      tabIndex={0}
      aria-label={transcript.label()}
      data-transcript-viewport=""
    >
      <div ref={(element) => (content = element)}>{props.children}</div>
    </div>
  )
  return (
    <Show when={transcript.foldable()} fallback={viewport()}>
      <Collapsible.Content>{viewport()}</Collapsible.Content>
    </Show>
  )
}

export function TranscriptList(props: {children: JSX.Element}): JSX.Element {
  const transcript = useTranscript()
  return (
    <ol class={LIST} role="list" aria-hidden={transcript.spoken() ? 'true' : undefined}>
      {props.children}
    </ol>
  )
}

export function TranscriptRow(props: {children: JSX.Element}): JSX.Element {
  return <li class={ROW}>{props.children}</li>
}

export function TranscriptStamp(props: {children: JSX.Element}): JSX.Element {
  return <span class={STAMP}>{props.children}</span>
}

export function TranscriptMark(props: {children: JSX.Element}): JSX.Element {
  return (
    <span class={MARK} aria-hidden="true">
      {props.children}
    </span>
  )
}

export function TranscriptText(props: {tone?: TranscriptTone; children: JSX.Element}): JSX.Element {
  return <pre class={`${TEXT}  ${TONE_TEXT[props.tone ?? 'normal']}`}>{props.children}</pre>
}

export function TranscriptMeta(props: {children: JSX.Element}): JSX.Element {
  return <span class={META}>{props.children}</span>
}

export function TranscriptSpoken(props: {children: string}): JSX.Element {
  const transcript = useTranscript()
  return (
    <Show when={transcript.spoken()}>
      <pre class={SPOKEN} aria-live="off">
        {props.children}
      </pre>
    </Show>
  )
}
