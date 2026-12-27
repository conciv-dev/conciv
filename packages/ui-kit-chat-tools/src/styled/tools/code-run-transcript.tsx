import {createMemo, Match, Show, splitProps, Switch, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {Key} from '@solid-primitives/keyed'
import {compact, sortBy} from 'es-toolkit'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import CircleAlert from 'lucide-solid/icons/circle-alert'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import type {LucideIcon} from 'lucide-solid'
import type {CodeModeCall} from '@conciv/types/chat-event-types'
import type {RunTranscript} from '@conciv/types/code-mode-rows'
import {
  countLabel,
  formatDuration,
  StatusVisual,
  Transcript,
  TranscriptActions,
  TranscriptCopyButton,
  TranscriptCount,
  TranscriptHeader,
  TranscriptList,
  TranscriptMark,
  TranscriptMeta,
  TranscriptRow,
  TranscriptSpoken,
  TranscriptStamp,
  TranscriptText,
  TranscriptTitle,
  TranscriptViewport,
  type ToolStatus,
  type TranscriptTone,
} from '@conciv/ui-kit-chat/tools'

const STAMP_FORMAT = /* @__PURE__ */ new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const LINE_TONE: Record<string, TranscriptTone> = {
  error: 'error',
  warn: 'warning',
  warning: 'warning',
  info: 'normal',
}

const LINE_ICON: Record<TranscriptTone, LucideIcon> = {
  normal: ChevronRight,
  quiet: ChevronRight,
  warning: TriangleAlert,
  error: CircleAlert,
}

const CALL_WORD: Record<ToolStatus, string> = {
  running: 'running',
  complete: 'succeeded',
  error: 'failed',
  approval: 'waiting for approval',
  denied: 'denied',
  cancelled: 'cancelled',
}

const MARK_TEXT: Record<TranscriptTone, string> = {
  normal: 'color-faint',
  quiet: 'color-faint',
  warning: 'color-warning',
  error: 'color-error',
}

type LineRow = {key: string; at: number; kind: 'line'; tone: TranscriptTone; message: string}

type CallRow = {key: string; at: number; kind: 'call'; name: string; status: ToolStatus; meta: string}

type TranscriptRowModel = LineRow | CallRow

function readLineTone(level: string): TranscriptTone {
  return LINE_TONE[level] ?? 'normal'
}

function readCallStatus(call: CodeModeCall, live: boolean): ToolStatus {
  if (call.status === 'running') return live ? 'running' : 'cancelled'
  if (call.status === 'succeeded') return 'complete'
  return call.outcome ?? 'error'
}

function readCallMeta(call: CodeModeCall, status: ToolStatus): string {
  const duration = call.time.end === undefined ? undefined : formatDuration(call.time.end - call.time.start)
  return compact([CALL_WORD[status], duration]).join(' · ')
}

function readRows(transcript: RunTranscript, live: boolean): TranscriptRowModel[] {
  const calls = transcript.calls.map<TranscriptRowModel>((call) => {
    const status = readCallStatus(call, live)
    return {
      key: `call:${call.id}`,
      at: call.time.start,
      kind: 'call',
      name: call.name,
      status,
      meta: readCallMeta(call, status),
    }
  })
  const lines = transcript.console.map<TranscriptRowModel>((line, index) => ({
    key: `line:${index}`,
    at: line.at,
    kind: 'line',
    tone: readLineTone(line.level),
    message: line.message,
  }))
  return sortBy([...calls, ...lines], ['at'])
}

function readStamp(at: number): string {
  return STAMP_FORMAT.format(at)
}

const STAMP_WIDTH_SAMPLE = /* @__PURE__ */ readStamp(0)

function WaitingRow(): JSX.Element {
  return (
    <TranscriptRow>
      <TranscriptStamp>
        <span class="invisible" aria-hidden="true">
          {STAMP_WIDTH_SAMPLE}
        </span>
      </TranscriptStamp>
      <TranscriptMark>
        <ChevronRight class="invisible" aria-hidden="true" />
      </TranscriptMark>
      <TranscriptText tone="quiet">Waiting for output…</TranscriptText>
    </TranscriptRow>
  )
}

function readSpokenLine(row: TranscriptRowModel): string {
  if (row.kind === 'line') return `${readStamp(row.at)} ${row.message}`
  return `${readStamp(row.at)} ${row.name} ${row.meta}`
}

export function failedCallCount(transcript: RunTranscript): number {
  return transcript.calls.filter((call) => call.status === 'failed').length
}

export function readShownTranscript(transcript: RunTranscript | null): RunTranscript | null {
  if (transcript === null) return null
  const shown = transcript.status === 'running' || transcript.console.length > 0 || transcript.calls.length > 0
  return shown ? transcript : null
}

function LineBody(props: {row: LineRow}): JSX.Element {
  return (
    <>
      <TranscriptMark>
        <Dynamic component={LINE_ICON[props.row.tone]} aria-hidden="true" class={MARK_TEXT[props.row.tone]} />
      </TranscriptMark>
      <TranscriptText tone={props.row.tone}>{props.row.message}</TranscriptText>
    </>
  )
}

function CallBody(props: {row: CallRow}): JSX.Element {
  return (
    <>
      <TranscriptMark>
        <StatusVisual status={props.row.status} form="icon" />
      </TranscriptMark>
      <TranscriptText>{props.row.name}</TranscriptText>
      <TranscriptMeta>{props.row.meta}</TranscriptMeta>
    </>
  )
}

function RowBody(props: {row: TranscriptRowModel}): JSX.Element {
  return (
    <Switch>
      <Match when={props.row.kind === 'line' && props.row}>{(line) => <LineBody row={line()} />}</Match>
      <Match when={props.row.kind === 'call' && props.row}>{(call) => <CallBody row={call()} />}</Match>
    </Switch>
  )
}

export function CodeRunTranscript(props: {
  transcript: RunTranscript
  defaultOpen?: boolean
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['transcript', 'defaultOpen', 'class'])
  const live = () => local.transcript.status === 'running'
  const rows = createMemo(() => readRows(local.transcript, live()))
  const failed = () => failedCallCount(local.transcript)
  const counts = () =>
    `${countLabel(local.transcript.console.length, 'line', 'lines')} · ${countLabel(local.transcript.calls.length, 'call', 'calls')}`
  const spoken = () => rows().map(readSpokenLine).join('\n')
  return (
    <Transcript label="Transcript" live={live()} defaultOpen={local.defaultOpen ?? live()} class={local.class}>
      <TranscriptHeader>
        <TranscriptTitle>
          <TranscriptCount>{counts()}</TranscriptCount>
          <Show when={failed() > 0}>
            <TranscriptCount tone="error">{`${failed()} failed`}</TranscriptCount>
          </Show>
        </TranscriptTitle>
        <TranscriptActions>
          <TranscriptCopyButton text={spoken()} />
        </TranscriptActions>
      </TranscriptHeader>
      <TranscriptViewport>
        <TranscriptList>
          <Show when={rows().length > 0} fallback={<WaitingRow />}>
            <Key each={rows()} by="key">
              {(row) => (
                <TranscriptRow>
                  <TranscriptStamp>{readStamp(row().at)}</TranscriptStamp>
                  <RowBody row={row()} />
                </TranscriptRow>
              )}
            </Key>
          </Show>
        </TranscriptList>
        <TranscriptSpoken>{spoken()}</TranscriptSpoken>
      </TranscriptViewport>
    </Transcript>
  )
}
