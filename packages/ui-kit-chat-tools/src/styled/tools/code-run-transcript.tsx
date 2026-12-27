import {createMemo, Match, Show, splitProps, Switch, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {Key} from '@solid-primitives/keyed'
import {sortBy} from 'es-toolkit'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import CircleAlert from 'lucide-solid/icons/circle-alert'
import Info from 'lucide-solid/icons/info'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import type {LucideIcon} from 'lucide-solid'
import type {CodeModeCall} from '@conciv/types/chat-event-types'
import type {RunTranscript} from '@conciv/types/code-mode-rows'
import {
  countLabel,
  formatDuration,
  StatusVisual,
  Transcript,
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
  normal: Info,
  quiet: ChevronRight,
  warning: TriangleAlert,
  error: CircleAlert,
}

const MARK_TEXT: Record<TranscriptTone, string> = {
  normal: 'color-faint',
  quiet: 'color-faint',
  warning: 'color-warning',
  error: 'color-error',
}

type LineRow = {key: string; at: number; kind: 'line'; tone: TranscriptTone; message: string}

type CallRow = {key: string; at: number; kind: 'call'; name: string; status: ToolStatus; duration: string | undefined}

type TranscriptRowModel = LineRow | CallRow

function readLineTone(level: string): TranscriptTone {
  return LINE_TONE[level] ?? 'quiet'
}

function readCallStatus(call: CodeModeCall, live: boolean): ToolStatus {
  if (call.status === 'running') return live ? 'running' : 'cancelled'
  if (call.status === 'succeeded') return 'complete'
  return call.outcome ?? 'error'
}

function readCallDuration(call: CodeModeCall): string | undefined {
  return call.time.end === undefined ? undefined : formatDuration(call.time.end - call.time.start)
}

function readRows(transcript: RunTranscript, live: boolean): TranscriptRowModel[] {
  const calls = transcript.calls.map<TranscriptRowModel>((call) => ({
    key: `call:${call.id}`,
    at: call.time.start,
    kind: 'call',
    name: call.name,
    status: readCallStatus(call, live),
    duration: readCallDuration(call),
  }))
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
  const duration = row.duration === undefined ? '' : ` ${row.duration}`
  return `${readStamp(row.at)} ${row.name} ${row.status}${duration}`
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
      <Show when={props.row.duration}>{(duration) => <TranscriptMeta>{duration()}</TranscriptMeta>}</Show>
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

export function CodeRunTranscript(props: {transcript: RunTranscript; defaultOpen?: boolean}): JSX.Element {
  const [local] = splitProps(props, ['transcript', 'defaultOpen'])
  const live = () => local.transcript.status === 'running'
  const rows = createMemo(() => readRows(local.transcript, live()))
  const failed = () => failedCallCount(local.transcript)
  const counts = () =>
    `${countLabel(local.transcript.console.length, 'line', 'lines')} · ${countLabel(local.transcript.calls.length, 'call', 'calls')}`
  const spoken = () => rows().map(readSpokenLine).join('\n')
  return (
    <Transcript label="transcript" live={live()} defaultOpen={local.defaultOpen ?? live()}>
      <TranscriptHeader>
        <TranscriptTitle>
          <TranscriptCount>{counts()}</TranscriptCount>
          <Show when={failed() > 0}>
            <TranscriptCount tone="error">{`${failed()} failed`}</TranscriptCount>
          </Show>
        </TranscriptTitle>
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
