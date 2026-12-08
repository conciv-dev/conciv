import {createContext, createMemo, Show, splitProps, useContext, type Accessor, type JSX} from 'solid-js'
import ChevronDown from 'lucide-solid/icons/chevron-down'
import {Collapsible, TruncatedText} from '@conciv/ui-kit-system'
import type {ToolRowMark, ToolRowProjection} from '../../tools/primitives/tool-row.js'
import {FOCUS_INSET} from '../classes.js'
import {OUTCOME_TONE} from '../../tools/primitives/tool-presentation.js'
import {createSettleFold} from '../../primitives/util/create-settle-fold.js'
import {Chip} from '../../tools/styled/chip.js'
import {Icon, type IconProps} from '../../icons/icon.js'
import {RAIL_MARK, RAIL_RESET} from './rail.js'

export const TRACE_MICROLABEL =
  'text-cap-box uppercase text-chat-micro leading-none tracking-widest font-chat-mono flex-none'
export const TRACE_LINE = `relative flex items-center gap-2 min-w-0 py-1.5 ${RAIL_MARK}`
export const TRACE_INDENT = 'ps-chat-gutter'
const TRACE_END = 'pe-2'
export const TRACE_HOVER_INDENT = `ps-chat-gutter ${TRACE_END}`
export const TRACE_CONTENT_INDENT = `ps-chat-trace-content ${TRACE_END}`
export const TRACE_LABEL_COLUMN = 'min-w-trace-label'

const ROW = `${TRACE_LINE} ${TRACE_HOVER_INDENT}`
export const PLAIN_ROW = `${ROW} w-full`
export const FOLD_ROW = `group/row w-full text-start select-text cursor-pointer rounded-chat-sm trans-bg motion-reduce:transition-none hover:bg-chat-accent-08 disabled:cursor-default disabled:hover:bg-transparent ${FOCUS_INSET}`
const MARK = 'text-cap-box select-none flex-none w-chat-mark text-center text-chat-xs leading-none font-chat-mono'
const LABEL = `${TRACE_MICROLABEL} ${TRACE_LABEL_COLUMN} text-chat-microlabel`
const RUN_LABEL = `${TRACE_MICROLABEL} ${TRACE_LABEL_COLUMN} text-chat-accent`
const LEAD_ICON = 'flex-none text-chat-dim'
const TARGET = 'text-cap-box flex-1 min-w-0 truncate text-chat-sm leading-none font-chat-mono text-chat-target'
const RUN_TEXT = 'text-cap-box flex-1 min-w-0 truncate text-chat-md leading-none font-chat text-chat-text-2'
const TAIL = 'flex-none ms-auto flex items-center gap-2'
const META_SLOT = 'flex-none flex justify-end min-w-20 max-w-1/2 empty:hidden'
const META = 'text-cap-box min-w-0 truncate text-chat-xs leading-none font-chat-mono'
export const BLOCK = `flex flex-col gap-1 min-w-0 ${TRACE_CONTENT_INDENT} ${RAIL_RESET}`
export const ROW_ITEM = 'relative list-none min-w-0'
export const FOLD_STACK = 'trace-fold min-w-0 w-full'
const FOLD_SLOT = 'flex-none inline-flex w-3 justify-center'
const FOLD_TURN = `${FOLD_SLOT} text-chat-affordance data-closed:-rotate-90 trans-op-rotate motion-reduce:transition-none`
const FOLD = `${FOLD_TURN} opacity-0 group-hover/row:opacity-70 group-focus-visible/row:opacity-100 data-closed:opacity-70`
const FOLD_SHOWN = `${FOLD_TURN} opacity-70 group-focus-visible/row:opacity-100`

const RING =
  'relative flex-none inline-flex items-center justify-center size-chat-mark rounded-full border-1.5 border-chat-accent'
const RING_DOT = 'size-chat-mark-dot rounded-full bg-chat-accent shadow-chat-accent-glow anim-run-ring'
const NOTE_GLYPH = `${MARK} text-chat-dim`

type MarkFace = {glyph: string; label: string; tone: string}

const SETTLED_FACES: Record<Exclude<ToolRowMark, 'run'>, MarkFace> = {
  pass: {glyph: '✓', label: 'succeeded', tone: 'text-chat-success'},
  warn: {glyph: '✓', label: 'completed with warnings', tone: 'text-chat-warn'},
  fail: {glyph: '✕', label: 'failed', tone: OUTCOME_TONE.error.text},
  denied: {glyph: '⊘', label: 'denied', tone: OUTCOME_TONE.denied.text},
  cancelled: {glyph: '⊘', label: 'cancelled', tone: OUTCOME_TONE.cancelled.text},
}

const PENDING_FACE: MarkFace = {glyph: '·', label: 'pending', tone: 'text-chat-dim'}

function markFace(mark: ToolRowMark): MarkFace {
  if (mark === 'run') return PENDING_FACE
  return SETTLED_FACES[mark]
}

const ADDED_COUNT = /^\+(\d+)/

function metaTone(mark: ToolRowMark, meta: string): string {
  if (mark === 'fail') return OUTCOME_TONE.error.text
  if (mark === 'denied' || mark === 'cancelled') return OUTCOME_TONE[mark].text
  const added = ADDED_COUNT.exec(meta)
  if (added && Number(added[1]) > 0) return 'text-chat-success'
  return 'text-chat-dim'
}

export function TraceMark(props: {mark: ToolRowMark}): JSX.Element {
  const face = () => markFace(props.mark)
  return (
    <span role="img" aria-label={face().label} class={`${MARK}  ${face().tone}`}>
      {face().glyph}
    </span>
  )
}

export function TraceRing(): JSX.Element {
  return (
    <span role="img" aria-label="running" class={RING}>
      <span class={RING_DOT} aria-hidden="true" />
    </span>
  )
}

export function TraceLead(props: {running: boolean; mark: ToolRowMark; icon?: IconProps['name']}): JSX.Element {
  return (
    <>
      {props.running ? <TraceRing /> : <TraceMark mark={props.mark} />}
      <Show when={props.icon}>{(icon) => <Icon name={icon()} size="small" class={LEAD_ICON} />}</Show>
    </>
  )
}

export function TraceTail(props: {tag?: string; children?: JSX.Element}): JSX.Element {
  return (
    <span class={TAIL}>
      <Show when={props.tag}>{(tag) => <Chip kind="pill" compact value={tag()} />}</Show>
      <span class={META_SLOT}>{props.children}</span>
    </span>
  )
}

export function FoldSlot(): JSX.Element {
  return <span aria-hidden="true" class={FOLD_SLOT} />
}

export function FoldIndicator(props: {shown?: boolean}): JSX.Element {
  return (
    <Collapsible.Indicator class={props.shown ? FOLD_SHOWN : FOLD}>
      <ChevronDown class="size-3" aria-hidden="true" />
    </Collapsible.Indicator>
  )
}

const TraceBodyMountContext = createContext<Accessor<boolean>>()

export function useTraceBodyMounted(): Accessor<boolean> {
  return useContext(TraceBodyMountContext) ?? (() => true)
}

export function TraceFoldableRow(props: {
  line: () => JSX.Element
  ring?: boolean
  body?: () => JSX.Element
  foldable?: boolean
  defaultOpen?: boolean
  keepCardHeader?: boolean
}): JSX.Element {
  const [local] = splitProps(props, ['line', 'ring', 'body', 'foldable', 'defaultOpen', 'keepCardHeader'])
  const foldable = () => local.foldable ?? local.body !== undefined
  const body = createMemo(() => local.body)
  const fold = createSettleFold({revealed: () => local.defaultOpen ?? true})
  const open = () => !foldable() || fold.open()
  const bodyMounted = createMemo<boolean>((was) => was || open(), false)
  return (
    <li class={ROW_ITEM} data-trace-live={local.ring ? '' : undefined}>
      <Collapsible.Root
        open={open()}
        onOpenChange={(details) => fold.setOpen(details.open)}
        disabled={!foldable()}
        lazyMount={!local.keepCardHeader}
        class={foldable() ? FOLD_STACK : 'min-w-0 w-full'}
      >
        <Show
          when={foldable()}
          fallback={
            <div class={PLAIN_ROW} data-rail-line="">
              {local.line()}
              <FoldSlot />
            </div>
          }
        >
          <Collapsible.Trigger class={`${ROW}  ${FOLD_ROW}`} data-rail-line="">
            {local.line()}
            <FoldIndicator />
          </Collapsible.Trigger>
        </Show>
        <Collapsible.Content data-row-body="">
          <TraceBodyMountContext.Provider value={bodyMounted}>
            {body() ? <div class={BLOCK}>{body()?.()}</div> : undefined}
          </TraceBodyMountContext.Provider>
        </Collapsible.Content>
      </Collapsible.Root>
    </li>
  )
}

export function TraceRunRow(props: {
  label: string
  text: string
  meta?: string
  live?: boolean
  ring?: boolean
  body?: () => JSX.Element
  foldable?: boolean
}): JSX.Element {
  const [local] = splitProps(props, ['label', 'text', 'meta', 'live', 'ring', 'body', 'foldable'])
  const line = (): JSX.Element => (
    <>
      {(local.live ?? true) ? (
        <TraceRing />
      ) : (
        <span class={NOTE_GLYPH} aria-hidden="true">
          ·
        </span>
      )}
      <Icon name="sparkles" size="small" class={LEAD_ICON} />
      <span class={RUN_LABEL}>{local.label}</span>
      <TruncatedText class={RUN_TEXT} text={local.text} />
      <TraceTail>
        {local.meta ? <TruncatedText class={`${META} text-chat-dim`} text={local.meta ?? ''} /> : undefined}
      </TraceTail>
    </>
  )
  return <TraceFoldableRow line={line} ring={local.ring} body={local.body} foldable={local.foldable} />
}

export function TraceToolRow(props: {
  projection: ToolRowProjection
  ring?: boolean
  body?: () => JSX.Element
  foldable?: boolean
  defaultOpen?: boolean
  keepCardHeader?: boolean
  tag?: string
  icon?: IconProps['name']
}): JSX.Element {
  const [local] = splitProps(props, [
    'projection',
    'ring',
    'body',
    'foldable',
    'defaultOpen',
    'keepCardHeader',
    'tag',
    'icon',
  ])
  const running = () => local.projection.mark === 'run' && (local.ring ?? true)
  const body = () => local.projection.block ?? local.body
  const metaClass = () => `${META}  ${metaTone(local.projection.mark, local.projection.meta ?? '')}`
  const line = (): JSX.Element => (
    <>
      <TraceLead running={running()} mark={local.projection.mark} icon={local.icon} />
      <span class={running() ? RUN_LABEL : LABEL}>{local.projection.label}</span>
      <TruncatedText class={TARGET} text={local.projection.target} />
      <TraceTail tag={local.tag}>
        {local.projection.meta ? <TruncatedText class={metaClass()} text={local.projection.meta ?? ''} /> : undefined}
      </TraceTail>
    </>
  )
  return (
    <TraceFoldableRow
      line={line}
      ring={local.ring}
      body={body()}
      foldable={local.foldable}
      defaultOpen={local.defaultOpen}
      keepCardHeader={local.keepCardHeader}
    />
  )
}
