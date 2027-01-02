import {z} from 'zod'
import {ShapedText} from './shaped-content.js'
import {SHIMMER} from '../../styled/shimmer.js'
import type {IconProps} from '../../icons/icon.js'
import {formatDuration} from '../primitives/tool-util.js'
import {stoppedMessage} from '../primitives/tool-util.js'
import type {ToolRowMark} from '../primitives/tool-row.js'
import {Collapsible, TruncatedText} from '@conciv/ui-kit-system'
import {TraceBodyFrame} from '../../styled/trace/output-block.js'
import {QUIET_TEXT_CLASS} from '../primitives/tool-presentation.js'
import {type Accessor, createMemo, type JSX, Match, Show, Switch} from 'solid-js'
import {useToolCallAnswer, useToolCallDuration, useToolCallTag} from './card-chrome.js'
import {
  BLOCK,
  FOLD_ROW,
  FOLD_STACK,
  FoldIndicator,
  FoldSlot,
  PLAIN_ROW,
  TRACE_HOVER_INDENT,
  TRACE_LINE,
  TraceLead,
  TraceTail,
} from '../../styled/trace/trace-row.js'

export type TriggerTitle = {
  title: string
  titleClass?: string
  subtitle?: string
  subtitleClass?: string
  args?: string[]
  argsClass?: string
  action?: JSX.Element
}

export interface BasicToolProps {
  icon?: IconProps['name']
  trigger: TriggerTitle | JSX.Element | ((open: Accessor<boolean>) => JSX.Element)
  children?: JSX.Element
  hasContent?: boolean
  status?: string
  tool?: string
  hideDetails?: boolean
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  forceOpen?: boolean
  allowOpenWhilePending?: boolean
  defer?: boolean
  locked?: boolean
  rail?: boolean
  onTriggerClick?: JSX.EventHandlerUnion<HTMLElement, MouseEvent>
  onTriggerKeyDown?: JSX.EventHandlerUnion<HTMLElement, KeyboardEvent>
  compact?: boolean
  action?: JSX.Element
}

const ROW = `${TRACE_LINE} ${TRACE_HOVER_INDENT} ${FOLD_ROW}`
const TITLE = 'text-cap-box flex-initial min-w-0 max-w-full truncate text-sm leading-none font-mono'
const TITLE_TONE = 'color-base'
const SUBTITLE = 'text-cap-box flex-initial min-w-0 truncate text-sm leading-none font-mono color-muted'
const ARG = 'text-cap-box flex-initial min-w-0 truncate text-sm leading-none font-mono color-faint'
const ARG_TEXT = 'text-xs'
const ROOM_LEFT = 'flex items-center gap-2 min-w-0 basis-0 grow'
const ARG_TRAIN = 'flex items-center gap-2 min-w-0 ms-auto'
const DURATION = 'text-cap-box min-w-0 truncate text-xs leading-none font-mono color-faint'
const TAIL_TEXT = 'flex items-center gap-2 min-w-0'
const ACTION = 'flex-none inline-flex items-center'

function isTriggerTitle(value: TriggerTitle | JSX.Element): value is TriggerTitle {
  return typeof value === 'object' && value !== null && !(value instanceof Node) && 'title' in value
}

function ArgumentBoxes(props: {args: string[]; class: string}): JSX.Element {
  return (
    <Show when={props.args.length > 0}>
      <span class={ROOM_LEFT}>
        <span class={ARG_TRAIN}>
          <span class={`${ARG}  ${props.class}`} data-agent-hidden="">
            <span class={ARG_TEXT}>{props.args[0]}</span>
          </span>
          <ArgumentBoxes args={props.args.slice(1)} class={props.class} />
        </span>
      </span>
    </Show>
  )
}

function statusMark(status: string | undefined): ToolRowMark {
  if (status === 'error') return 'fail'
  if (status === 'pending') return 'run'
  if (status === 'denied' || status === 'cancelled') return status
  return 'pass'
}

export function BasicTool(props: BasicToolProps): JSX.Element {
  const pending = () => props.status === 'streaming' || props.status === 'running'
  const hasChildren = () => props.hasContent ?? props.children !== undefined
  const canToggle = () => !props.locked && (!pending() || (props.allowOpenWhilePending ?? false))
  const open = (): boolean => {
    if (props.forceOpen) return true
    if (!canToggle() && !props.locked) return false
    return props.open ?? props.defaultOpen ?? false
  }
  const controlled = () => props.forceOpen === true || props.open !== undefined || !canToggle()
  const duration = useToolCallDuration()
  const tag = useToolCallTag()
  const answer = useToolCallAnswer()
  const durationText = () => (pending() ? undefined : formatDuration(duration()))
  const triggerContent = createMemo(() => {
    const value = props.trigger
    return typeof value === 'function' ? value(open) : value
  })
  const triggerTitle = createMemo(() => {
    const value = triggerContent()
    return isTriggerTitle(value) ? value : undefined
  })
  const triggerElement = (): JSX.Element => {
    const value = triggerContent()
    return isTriggerTitle(value) ? undefined : value
  }
  const stopText = () => (props.status === 'cancelled' && props.tool ? stoppedMessage(props.tool) : undefined)
  const hasBody = () => hasChildren() || stopText() !== undefined
  const showToggle = () => hasBody() && !props.hideDetails && canToggle()
  const line = (): JSX.Element => (
    <>
      <TraceLead running={pending()} mark={statusMark(props.status)} icon={props.icon ?? 'plug'} />
      <Switch>
        <Match when={triggerTitle()}>
          {(title) => (
            <>
              <span class={`${TITLE}  ${title().titleClass ?? TITLE_TONE}  ${pending() ? SHIMMER : ''}`}>
                {title().title}
              </span>
              <Show when={!pending() || title().subtitle || title().args?.length}>
                <span class={ROOM_LEFT}>
                  <Show when={title().subtitle}>
                    {(subtitle) => (
                      <TruncatedText class={`${SUBTITLE}  ${title().subtitleClass ?? ''}`} text={subtitle()} />
                    )}
                  </Show>
                  <ArgumentBoxes args={title().args ?? []} class={title().argsClass ?? ''} />
                </span>
              </Show>
              <Show when={!pending() && title().action}>
                <span class={ACTION}>{title().action}</span>
              </Show>
            </>
          )}
        </Match>
        <Match when={true}>{triggerElement()}</Match>
      </Switch>
      <TraceTail tag={tag()}>
        <Show when={answer() || durationText()}>
          <span class={TAIL_TEXT}>
            <Show when={answer()}>{(text) => <span class={DURATION}>{text()}</span>}</Show>
            <Show when={durationText()}>{(text) => <span class={DURATION}>{text()}</span>}</Show>
          </span>
        </Show>
      </TraceTail>
    </>
  )
  return (
    <Collapsible.Root
      open={controlled() ? open() : undefined}
      defaultOpen={props.defaultOpen}
      onOpenChange={(details) => props.onOpenChange?.(details.open)}
      disabled={!showToggle()}
      class={FOLD_STACK}
      data-compact={props.compact ? 'true' : undefined}
      data-rail={props.rail === false ? 'false' : undefined}
    >
      <Show
        when={showToggle()}
        fallback={
          <div class={PLAIN_ROW} data-rail-line="">
            {line()}
            <FoldSlot />
          </div>
        }
      >
        <Collapsible.Trigger
          class={ROW}
          data-rail-line=""
          onClick={props.onTriggerClick}
          onKeyDown={props.onTriggerKeyDown}
        >
          {line()}
          <FoldIndicator />
        </Collapsible.Trigger>
      </Show>
      <Show when={props.action}>{(action) => <span class={ACTION}>{action()}</span>}</Show>
      <Show when={hasBody() && !props.hideDetails}>
        <Collapsible.Content data-row-body="">
          <div class={BLOCK}>
            <TraceBodyFrame tone={props.status === 'error' ? 'error' : 'normal'}>
              {hasChildren() ? props.children : undefined}
              <Show when={stopText()}>{(text) => <p class={QUIET_TEXT_CLASS}>{text()}</p>}</Show>
            </TraceBodyFrame>
          </div>
        </Collapsible.Content>
      </Show>
    </Collapsible.Root>
  )
}

type GenericToolInput = Record<string, unknown>

const LABEL_KEYS = ['description', 'query', 'url', 'path', 'pattern', 'name']

const LabelValue = z.string().min(1)

const ArgValue = z.union([z.string(), z.number(), z.boolean()])

function label(input: GenericToolInput | undefined): string | undefined {
  return LABEL_KEYS.flatMap((key) => {
    const parsed = LabelValue.safeParse(input?.[key])
    return parsed.success ? [parsed.data] : []
  })[0]
}

function args(input: GenericToolInput | undefined): string[] {
  if (!input) return []
  return Object.entries(input)
    .filter(([key]) => !LABEL_KEYS.includes(key))
    .flatMap(([key, value]) => {
      const parsed = ArgValue.safeParse(value)
      return parsed.success ? [`${key}=${String(parsed.data)}`] : []
    })
    .slice(0, 3)
}

export function GenericTool(props: {
  tool: string
  status?: string
  hideDetails?: boolean
  input?: GenericToolInput
  output?: string
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}): JSX.Element {
  return (
    <BasicTool
      tool={props.tool}
      status={props.status}
      trigger={{title: `Called ${props.tool}`, subtitle: label(props.input), args: args(props.input)}}
      hideDetails={props.hideDetails}
      hasContent={Boolean(props.output)}
      defaultOpen={props.defaultOpen}
      open={props.open}
      onOpenChange={props.onOpenChange}
    >
      <Show when={props.output}>{(output) => <ShapedText name="result" text={output()} />}</Show>
    </BasicTool>
  )
}
