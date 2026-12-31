import {z} from 'zod'
import {Dynamic} from 'solid-js/web'
import {CodeRunTranscript} from '@conciv/ui-kit-chat-tools'
import {CaptureContext, SessionCaptures} from './captures.js'
import {StatusDot, TruncatedText} from '@conciv/ui-kit-system'
import {type ToolCaptureView} from './element-capture-types.js'
import {pageSessionCallParts, pageSessionThinkingParts} from './page-session.js'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {readRunTranscript, type RunTranscript} from '@conciv/types/code-mode-rows'
import {createMemo, Index, type JSX, Match, Show, Switch, useContext} from 'solid-js'
import {CodeFence, type GroupRenderProps, MorphLabel, ReasoningText} from '@conciv/ui-kit-chat'
import {PAGE_ACT_TOOL_NAMES, PAGE_TOOL_PREFIX, pageOperation, pageVerbOfTool} from './page-helpers.js'
import {cardErrorMessage, countLabel, mutatingBadge, pageStepView, pageVerbGerund, toolInput} from './shared.js'
import {
  CARD_HEADLINE_TEXT,
  CardHeadline,
  Chip,
  clip,
  CollapsibleSection,
  ErrorBlock,
  GENERIC_TOOL_ICON,
  parseInput,
  parseResultPayload,
  SHIMMER,
  StatusVisual,
  ToolCard,
  type ToolStatus,
  TraceMark,
} from '@conciv/ui-kit-chat/tools'

const SESSION_LABEL = {
  edit: {running: 'Editing the page', done: 'Edited the page', ended: 'Page edit'},
  script: {running: 'Running script on the page', done: 'Ran script on the page', ended: 'Page script'},
}

type EndedStepState = Exclude<PageSessionStep['state'], 'streaming' | 'complete'>

const ENDED_STEP: Record<EndedStepState, {word: string; mark: 'cancelled' | 'denied' | 'fail'}> = {
  aborted: {word: 'cancelled', mark: 'cancelled'},
  denied: {word: 'denied', mark: 'denied'},
  error: {word: 'failed', mark: 'fail'},
}

const ENDED_SESSION: Partial<Record<ToolStatus, string>> = {
  cancelled: 'cancelled',
  denied: 'denied',
  error: 'failed',
}

const SESSION_SUMMARY = 'the AI drove the live page'

const HEAD = 'flex flex-1 items-center gap-2 min-w-0'
const HEAD_DOTS = 'flex gap-2 flex-none'
const HEAD_TITLE = 'flex-initial min-w-9ch text-sm color-base leading-chat-gutter'
const HEAD_COUNT = `hidden @sm:inline flex-none min-w-9ch text-end whitespace-nowrap font-mono text-xs color-faint tabular-nums ${CARD_HEADLINE_TEXT}`
const HEAD_SPACER = 'flex-1 min-w-0 flex items-center max-h-1lh'
const HEAD_URL = 'hidden @md:inline-flex anim-combo flex-1'
const HEAD_STATE =
  'hidden @xs:grid flex-none min-w-9ch justify-items-end whitespace-nowrap font-mono text-xs leading-inherit'
const HEAD_STATE_LIVE = 'text-cap-box color-primary'
const HEAD_STATE_SETTLED = 'text-cap-box color-faint'
const ACTING_LABEL = 'acting'
const RAIL_COLUMNS = {'grid-template-columns': 'auto minmax(5rem, max-content) 1fr minmax(0, max-content)'}

const RAIL = 'p-0 list-none grid gap-x-2.5 w-full border border-base rounded-sm overflow-hidden'
const ROW =
  'group pad-optical-1.75 gap-[var(--optical-px)] grid grid-cols-subgrid col-span-4 items-center min-w-0 border-solid border-base not-last:border-b transition-background-color duration-140 ease-out hover:bg-primary-soft'
const ROW_ENTRANCE = 'in-data-open:anim-msg animate-fill-backwards'
const ROW_DELAYS = [
  'animate-delay-0',
  'animate-delay-25',
  'animate-delay-50',
  'animate-delay-75',
  'animate-delay-100',
  'animate-delay-125',
  'animate-delay-150',
  'animate-delay-175',
] as const
const GLYPH_BOX =
  'flex-none pad-optical-0.75 inline-flex items-center justify-center rounded-md border text-xs leading-inherit font-mono tabular-nums color-faint'
const ROW_GLYPH = `${GLYPH_BOX} border-base`
const ROW_GLYPH_DONE = `${GLYPH_BOX} border-success`
const ROW_GLYPH_ERROR = `${GLYPH_BOX} border-error`
const ROW_GLYPH_ACTIVE = `${GLYPH_BOX} border-primary`
const GLYPH_ICON = 'size-1lh inline-flex items-center justify-center'
const ROW_VERB =
  'inline-flex items-center gap-1 font-mono text-xs leading-inherit transition-color duration-140 ease-out'
const ROW_VERB_NEUTRAL = `${ROW_VERB} color-faint group-hover:color-muted`
const ROW_VERB_DONE = `${ROW_VERB} color-success`
const ROW_VERB_ERROR = `${ROW_VERB} color-error`
const ROW_VERB_LABEL = 'min-w-0 truncate whitespace-nowrap text-cap-box'
const TARGET = 'flex-1 min-w-0 truncate text-cap-box text-sm leading-inherit'
const ROW_TARGET = `${TARGET} color-base`
const ROW_TARGET_ERROR = `${TARGET} color-error`
const ROW_TARGET_ABORTED = `${TARGET} color-faint`
const ROW_TARGET_ACTIVE = `${TARGET} ${SHIMMER}`
const ROW_VALUE = 'hidden @sm:inline-flex anim-combo min-w-0 leading-none'

const RoutePayload = pageOperation('route').output.pick({href: true})

function actionsLabel(count: number): string {
  return countLabel(count, 'action', 'actions')
}

function displayLocation(href: string): string {
  try {
    const parsed = new URL(href)
    return `${parsed.host}${parsed.pathname}`
  } catch {
    return href
  }
}

function sessionLocation(
  parts: ReadonlyArray<ToolCallPart>,
  resultFor: (toolCallId: string) => ToolResultPart | undefined,
  streaming: boolean,
): string | undefined {
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index]
    if (part === undefined || part.name !== `${PAGE_TOOL_PREFIX}route`) continue
    const payload = RoutePayload.safeParse(parseResultPayload(resultFor(part.id)))
    if (payload.success) return displayLocation(payload.data.href)
  }
  if (!streaming) return undefined
  if (typeof location === 'undefined') return 'live page'
  return `${location.host}${location.pathname}`
}

const ScriptInput = z.looseObject({typescriptCode: z.string()})

function sessionScripts(parts: ReadonlyArray<ToolCallPart>): string[] {
  return parts.flatMap((part) => {
    if (PAGE_ACT_TOOL_NAMES.includes(part.name) || part.name.startsWith(PAGE_TOOL_PREFIX)) return []
    const input = parseInput(ScriptInput, part)
    return input ? [input.typescriptCode] : []
  })
}

function sessionTranscripts(parts: ReadonlyArray<ToolCallPart>): RunTranscript[] {
  return parts.flatMap((part) => {
    if (PAGE_ACT_TOOL_NAMES.includes(part.name) || part.name.startsWith(PAGE_TOOL_PREFIX)) return []
    const transcript = readRunTranscript(part)
    return transcript === null ? [] : [transcript]
  })
}

function sessionErrorMessage(
  parts: ReadonlyArray<ToolCallPart>,
  resultFor: (toolCallId: string) => ToolResultPart | undefined,
): string | undefined {
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index]
    if (part === undefined) continue
    const message = cardErrorMessage(resultFor(part.id))
    if (message !== undefined) return message
  }
  return undefined
}

function sessionStatus(
  steps: ReadonlyArray<PageSessionStep>,
  streaming: boolean,
  ended: {errored: boolean; stopped: boolean},
): ToolStatus {
  if (streaming) return 'running'
  if (ended.errored || steps.some((step) => step.state === 'error')) return 'error'
  if (steps.some((step) => step.state === 'denied')) return 'denied'
  return ended.stopped || steps.some((step) => step.state === 'aborted') ? 'cancelled' : 'complete'
}

function sessionStopped(
  parts: ReadonlyArray<ToolCallPart>,
  resultFor: (toolCallId: string) => ToolResultPart | undefined,
): boolean {
  return parts.some((part) => resultFor(part.id)?.outcome === 'cancelled')
}

function activeSentence(step: PageSessionStep): string {
  return `${pageVerbGerund(step.verb)} ${step.target}…`
}

function rowGlyphClass(state: PageSessionStep['state'], streaming: boolean): string {
  if (state === 'error') return ROW_GLYPH_ERROR
  if (state === 'streaming') return ROW_GLYPH_ACTIVE
  return streaming ? ROW_GLYPH_DONE : ROW_GLYPH
}

function rowClass(index: number): string {
  const delay = ROW_DELAYS[Math.min(index, ROW_DELAYS.length - 1)] ?? ''
  return `${ROW} ${ROW_ENTRANCE} ${delay}`
}

function StepGlyph(props: {step: PageSessionStep; ordinal: number; streaming: boolean}): JSX.Element {
  return (
    <span class={rowGlyphClass(props.step.state, props.streaming)}>
      <Switch
        fallback={
          <span class={GLYPH_ICON}>
            <span class="text-cap-box">{props.ordinal}</span>
          </span>
        }
      >
        <Match when={endedStep(props.step.state)}>
          {(ended) => (
            <span class={GLYPH_ICON}>
              <TraceMark mark={ended().mark} />
            </span>
          )}
        </Match>
        <Match when={props.step.state === 'streaming'}>
          <span class={GLYPH_ICON}>
            <StatusVisual status="running" form="icon" />
          </span>
        </Match>
        <Match when={props.streaming}>
          <span class={GLYPH_ICON}>
            <StatusVisual status="complete" form="icon" />
          </span>
        </Match>
      </Switch>
    </span>
  )
}

function rowVerbClass(state: PageSessionStep['state'], streaming: boolean): string {
  if (state === 'error') return ROW_VERB_ERROR
  if (state === 'complete' && streaming) return ROW_VERB_DONE
  return ROW_VERB_NEUTRAL
}

function rowTargetClass(state: PageSessionStep['state']): string {
  if (state === 'error') return ROW_TARGET_ERROR
  if (state === 'streaming') return ROW_TARGET_ACTIVE
  if (state === 'aborted' || state === 'denied') return ROW_TARGET_ABORTED
  return ROW_TARGET
}

function endedStep(state: PageSessionStep['state']): (typeof ENDED_STEP)[EndedStepState] | undefined {
  return state === 'streaming' || state === 'complete' ? undefined : ENDED_STEP[state]
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function stepLabel(step: PageSessionStep, view: ReturnType<typeof pageStepView>): string {
  const ended = endedStep(step.state)
  if (ended !== undefined) return capitalize(ended.word)
  const label = (step.onElement ? ELEMENT_STEP_LABEL[step.verb] : undefined) ?? view?.label
  if (label === undefined) return step.verb
  return step.state === 'complete' ? label.done : label.running
}

function StepRow(props: {step: PageSessionStep; index: number; streaming: boolean}): JSX.Element {
  const view = () => pageStepView(props.step.verb)
  return (
    <li class={rowClass(props.index)}>
      <StepGlyph step={props.step} ordinal={props.index + 1} streaming={props.streaming} />
      <span class={rowVerbClass(props.step.state, props.streaming)}>
        <span class="inline-flex shrink-0" aria-hidden="true">
          <Dynamic component={view()?.icon ?? GENERIC_TOOL_ICON} />
        </span>
        <span class={ROW_VERB_LABEL}>{stepLabel(props.step, view())}</span>
      </span>
      <TruncatedText
        class={rowTargetClass(props.step.state)}
        text={props.step.state === 'streaming' ? activeSentence(props.step) : props.step.target}
      />
      <Show when={props.step.value}>
        {(value) => <Chip kind="pill" tone="accent" compact value={`“${value()}”`} class={ROW_VALUE} />}
      </Show>
    </li>
  )
}

function SessionHeader(props: {
  title: string
  count: string
  url?: string
  streaming: boolean
  status: ToolStatus
}): JSX.Element {
  return (
    <span class={HEAD}>
      <span class={HEAD_DOTS} aria-hidden="true">
        <StatusDot tone="danger" />
        <StatusDot tone="warn" />
        <StatusDot tone="success" />
      </span>
      <CardHeadline class="flex-initial">
        <MorphLabel text={props.title} boxClass={HEAD_TITLE} class="text-cap-box" />
        <span class={HEAD_COUNT}>{props.count}</span>
      </CardHeadline>
      <span class={HEAD_SPACER}>
        <Show when={props.url}>{(url) => <Chip kind="pill" value={url()} class={HEAD_URL} />}</Show>
      </span>
      <MorphLabel
        text={props.streaming ? ACTING_LABEL : (mutatingBadge(true) ?? '')}
        boxClass={HEAD_STATE}
        class={props.streaming ? HEAD_STATE_LIVE : HEAD_STATE_SETTLED}
      />
      <StatusVisual status={props.status} form="dot" />
    </span>
  )
}

export function PageSessionCard(props: GroupRenderProps): JSX.Element {
  return (
    <SessionCaptures sessionID={props.sessionID}>
      <SessionCard {...props} />
    </SessionCaptures>
  )
}

export function SessionCard(props: GroupRenderProps): JSX.Element {
  const captureFor = useContext(CaptureContext)
  const parts = createMemo(() => pageSessionCallParts(props.parts(), props.node.indices))
  const thinking = createMemo(() => pageSessionThinkingParts(props.parts(), props.node.indices))
  const steps = createMemo(() =>
    pageSessionSteps(parts(), props.resultFor, captureFor, PAGE_ACT_TOOL_NAMES, props.streaming),
  )
  const errorMessage = () => sessionErrorMessage(parts(), props.resultFor)
  const status = () =>
    sessionStatus(steps(), props.streaming, {
      errored: errorMessage() !== undefined,
      stopped: sessionStopped(parts(), props.resultFor),
    })
  const title = () => {
    const labels = pageSessionScripted(steps()) ? SESSION_LABEL.script : SESSION_LABEL.edit
    if (props.streaming) return labels.running
    const ended = ENDED_SESSION[status()]
    if (ended === undefined || steps().some((step) => step.state === 'complete')) return labels.done
    return `${labels.ended} ${ended}`
  }
  const scripts = createMemo(() => sessionScripts(parts()))
  const transcripts = createMemo(() => sessionTranscripts(parts()))
  return (
    <Show when={steps().length > 0 ? parts()[0] : undefined}>
      {(anchor) => (
        <ToolCard
          title={title()}
          titleTooltip={SESSION_SUMMARY}
          part={anchor()}
          result={props.resultFor(anchor().id)}
          status={status()}
          autoOpen
          folded={props.folded}
          flushHeader
          class="@container"
          header={
            <SessionHeader
              title={title()}
              count={actionsLabel(steps().length)}
              url={sessionLocation(parts(), props.resultFor, props.streaming)}
              streaming={props.streaming}
              status={status()}
            />
          }
        >
          <ul class={RAIL} style={RAIL_COLUMNS}>
            <Index each={steps()}>
              {(step, index) => <StepRow step={step()} index={index} streaming={props.streaming} />}
            </Index>
          </ul>
          <Show when={thinking().length > 0}>
            <CollapsibleSection header={<span class="text-cap-box">Reasoning</span>}>
              <div class="flex flex-col gap-2 min-w-0">
                <Index each={thinking()}>{(part) => <ReasoningText text={part().content} />}</Index>
              </div>
            </CollapsibleSection>
          </Show>
          <Index each={transcripts()}>{(transcript) => <CodeRunTranscript transcript={transcript()} />}</Index>
          <Index each={scripts()}>
            {(script) => <CodeFence language="ts" title="session.ts" code={script()} collapsed />}
          </Index>
          <Show when={errorMessage()}>{(message) => <ErrorBlock message={message()} />}</Show>
        </ToolCard>
      )}
    </Show>
  )
}

export type PageSessionStep = {
  verb: string
  target: string
  onElement: boolean
  value?: string
  state: 'streaming' | 'complete' | 'error' | 'aborted' | 'denied'
}

const ELEMENT_STEP_LABEL: Record<string, {running: string; done: string}> = {
  fill: {running: 'Typing into', done: 'Typed into'},
  check: {running: 'Checking', done: 'Checked'},
  uncheck: {running: 'Unchecking', done: 'Unchecked'},
  press: {running: 'Pressing a key in', done: 'Pressed a key in'},
  submit: {running: 'Submitting', done: 'Submitted'},
  setattr: {running: 'Setting an attribute on', done: 'Set an attribute on'},
  removeattr: {running: 'Removing an attribute from', done: 'Removed an attribute from'},
  addclass: {running: 'Adding a class to', done: 'Added a class to'},
  removeclass: {running: 'Removing a class from', done: 'Removed a class from'},
  setstyle: {running: 'Styling', done: 'Styled'},
  settext: {running: 'Setting the text of', done: 'Set the text of'},
  sethtml: {running: 'Setting the HTML of', done: 'Set the HTML of'},
  remove: {running: 'Removing', done: 'Removed'},
  insert: {running: 'Inserting content at', done: 'Inserted content at'},
}

const FIXED_TARGETS: Record<string, string> = {css: 'stylesheet', eval: 'script', effect: 'effect'}

const SCRIPT_VERBS: readonly string[] = ['eval', 'css', 'effect']

const CODE_TARGET_KEYS: Record<string, string> = {eval: 'code'}

const CODE_INPUT_KEYS: Record<string, string> = {css: 'text'}

function firstMeaningfulLine(text: string): string | undefined {
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length > 0) return trimmed
  }
  return undefined
}

function pageSessionScripted(steps: ReadonlyArray<PageSessionStep>): boolean {
  return steps.length > 0 && steps.every((step) => SCRIPT_VERBS.includes(step.verb))
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function actedElement(capture: ToolCaptureView | undefined): string | undefined {
  const descriptor = capture?.before?.descriptor ?? capture?.after?.descriptor
  const name = nonEmpty(descriptor?.accessibleName)
  if (name === undefined) return undefined
  const role = nonEmpty(descriptor?.role)
  return role === undefined ? `“${name}”` : `${role} “${name}”`
}

function settledValue(capture: ToolCaptureView | undefined): string | undefined {
  return nonEmpty(capture?.after?.descriptor.value) ?? nonEmpty(capture?.before?.descriptor.value)
}

function codeTargetLine(verb: string, input: Record<string, unknown>): string | undefined {
  const codeKey = CODE_TARGET_KEYS[verb]
  if (codeKey === undefined) return undefined
  const source = nonEmpty(input[codeKey])
  if (source === undefined) return undefined
  const line = firstMeaningfulLine(source)
  return line === undefined ? undefined : clip(line)
}

function stepTarget(
  verb: string,
  input: Record<string, unknown>,
  capture: ToolCaptureView | undefined,
): {target: string; onElement: boolean} {
  const codeLine = codeTargetLine(verb, input)
  if (codeLine !== undefined) return {target: codeLine, onElement: false}
  const fixed = FIXED_TARGETS[verb]
  if (fixed !== undefined) return {target: fixed, onElement: false}
  const acted = actedElement(capture)
  if (acted !== undefined) return {target: acted, onElement: true}
  const located = nonEmpty(input.selector) ?? nonEmpty(input.ref)
  if (located !== undefined) return {target: located, onElement: true}
  const componentName = nonEmpty(input.name)
  if (componentName !== undefined) return {target: `“${componentName}”`, onElement: false}
  return {target: 'page', onElement: false}
}

function stepValue(
  verb: string,
  input: Record<string, unknown>,
  capture: ToolCaptureView | undefined,
): string | undefined {
  const codeKey = CODE_INPUT_KEYS[verb]
  if (codeKey !== undefined) {
    const source = nonEmpty(input[codeKey])
    if (source === undefined) return undefined
    return clip(firstMeaningfulLine(source) ?? source)
  }
  return nonEmpty(input.value) ?? settledValue(capture)
}

function stepState(result: ToolResultPart | undefined, streaming: boolean): PageSessionStep['state'] {
  if (result?.outcome === 'cancelled') return 'aborted'
  if (result?.outcome === 'denied') return 'denied'
  if (result?.state === 'error') return 'error'
  if (result?.state === 'complete') return 'complete'
  return streaming ? 'streaming' : 'aborted'
}

function pageSessionSteps(
  parts: ReadonlyArray<ToolCallPart>,
  resultFor: (toolCallId: string) => ToolResultPart | undefined,
  captureFor: (toolCallId: string) => ToolCaptureView | undefined,
  actNames: readonly string[],
  streaming: boolean,
): PageSessionStep[] {
  return parts
    .filter((part) => actNames.includes(part.name))
    .map((part) => {
      const verb = pageVerbOfTool(part.name)
      const input = toolInput(part)
      const capture = captureFor(part.id)
      return {
        verb,
        ...stepTarget(verb, input, capture),
        value: stepValue(verb, input, capture),
        state: stepState(resultFor(part.id), streaming),
      }
    })
}
