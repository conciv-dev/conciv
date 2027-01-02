import {z} from 'zod'
import {CHIP} from './chip.js'
import {JsonTree} from './json-tree.js'
import {ErrorBlock} from './error-block.js'
import {ShapedValue} from './shaped-content.js'
import {cardHeader, CardShell} from './card-shell.js'
import {namedArgument} from '../primitives/tool-row.js'
import {createMemo, type JSX, Match, Show, Switch} from 'solid-js'
import {clip, displayValue} from '../primitives/tool-presentation.js'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {parseInput, parseResultPayload, resultText} from '../primitives/tool-util.js'
import {CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton} from './code-block.js'
import type {ToolCardProps, ToolViewCtx, ToolViewError, ToolViewMeta} from '@conciv/types/tool-view-types'

const SUMMARY = 'color-muted text-sm'
const HINT = 'color-faint text-xs leading-normal'

const CATEGORY_ACCENT: Record<string, string> = {
  act: 'inline-flex color-primary',
  react: 'inline-flex color-base',
}
const NEUTRAL_ACCENT = 'inline-flex color-faint'

const InputRecord = z.record(z.string(), z.unknown())

const SchemaRoot = z
  .object({type: z.string().optional(), items: z.object({type: z.string().optional()}).loose().optional()})
  .loose()

type ResultView = 'list' | 'code' | 'chip' | 'json'

function pickResultView(outputSchema: unknown): ResultView {
  const parsed = SchemaRoot.safeParse(outputSchema)
  if (!parsed.success) return 'json'
  const root = parsed.data.type
  if (root === 'array') return parsed.data.items?.type === 'object' ? 'list' : 'json'
  if (root === 'string') return 'code'
  if (root === 'number' || root === 'integer' || root === 'boolean') return 'chip'
  return 'json'
}

const ErrorPayload = z.looseObject({
  error: z.union([z.string(), z.looseObject({message: z.string(), code: z.string().optional()})]),
})

const DECLARED_ERROR_PREFIX = /^((?:[a-z][a-z0-9-]*\.)*[A-Z][A-Z0-9_]+): ([\s\S]*)$/

function declaredErrorParts(error: string | {message: string; code?: string}): {
  message: string
  code: string | undefined
} {
  if (typeof error !== 'string') return {message: error.message, code: error.code}
  const match = DECLARED_ERROR_PREFIX.exec(error)
  if (match === null) return {message: error, code: undefined}
  const [, code, message] = match
  return {message: message ?? error, code}
}

function payloadErrorMessage(payload: unknown, errors: readonly ToolViewError[] | undefined): string | undefined {
  const parsed = ErrorPayload.safeParse(payload)
  if (!parsed.success) return undefined
  const {message, code} = declaredErrorParts(parsed.data.error)
  const declared = code === undefined ? undefined : errors?.find((candidate) => candidate.code === code)
  return declared?.message ?? message
}

function failureText(
  result: ToolResultPart | undefined,
  errors: readonly ToolViewError[] | undefined,
): string | undefined {
  if (result?.state !== 'error') return undefined
  const structured = payloadErrorMessage(parseResultPayload(result), errors)
  if (structured !== undefined) return structured
  const direct = result.error
  if (typeof direct === 'string' && direct.length > 0) return direct
  const text = resultText(result)
  return text.length > 0 ? text : undefined
}

function ResultBlock(props: {contents: string; name: string}): JSX.Element {
  return (
    <CodeBlock label={props.name} text={props.contents}>
      <CodeBlockActions>
        <CodeBlockCopyButton />
      </CodeBlockActions>
      <CodeBlockContent file={{name: props.name, lang: 'text', contents: props.contents}} />
    </CodeBlock>
  )
}

function ResultView(props: {outputSchema: unknown; payload: unknown; raw: string}): JSX.Element {
  const view = createMemo(() => pickResultView(props.outputSchema))
  const list = () => (Array.isArray(props.payload) ? props.payload : undefined)
  const decoded = () => (typeof props.payload === 'string' ? props.payload : props.raw)
  return (
    <Switch fallback={<ShapedValue name="result" value={props.payload} />}>
      <Match when={view() === 'list' && list()}>{(items) => <JsonTree data={items()} />}</Match>
      <Match when={view() === 'code'}>
        <ResultBlock name="result.txt" contents={decoded()} />
      </Match>
      <Match when={view() === 'chip'}>
        <code class={CHIP}>{decoded()}</code>
      </Match>
    </Switch>
  )
}

function summaryLine(part: ToolCallPart, meta: ToolViewMeta | undefined): string | undefined {
  const summary = meta?.summary
  if (summary === undefined || summary.length === 0) return undefined
  return namedArgument(part) === undefined ? undefined : summary
}

export function metaToolHasEmbeddedBody(
  part: ToolCallPart,
  result: ToolResultPart | undefined,
  ctx: ToolViewCtx,
): boolean {
  const meta = ctx.catalog.meta(part.name)
  if (summaryLine(part, meta) !== undefined) return true
  if (meta?.hint !== undefined) return true
  if (failureText(result, meta?.errors) !== undefined) return true
  return resultText(result).length > 0
}

export function MetaToolCard(props: ToolCardProps): JSX.Element {
  const {meta, title} = cardHeader(props)
  const input = createMemo((): Record<string, unknown> => parseInput(InputRecord, props.part) ?? {})
  const positionalValue = (): string | undefined => {
    const key = meta()?.positional
    if (key === undefined) return undefined
    const value = input()[key]
    return value === undefined ? undefined : clip(displayValue(value), 48)
  }
  const headline = (): string => {
    const value = positionalValue()
    return value === undefined ? title() : `${title()} ${value}`
  }
  const errorMessage = createMemo((): string | undefined => failureText(props.result, meta()?.errors))
  const raw = createMemo(() => resultText(props.result))
  const payload = createMemo((): unknown => {
    const text = raw()
    if (!text) return undefined
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  })
  const accent = () => CATEGORY_ACCENT[meta()?.category ?? ''] ?? NEUTRAL_ACCENT
  const bodySummary = () => summaryLine(props.part, meta())
  const ownBody = (): JSX.Element => (
    <>
      <Show when={bodySummary()}>{(summary) => <p class={SUMMARY}>{summary()}</p>}</Show>
      <Show when={meta()?.hint}>{(hint) => <p class={HINT}>{hint()}</p>}</Show>
      <Show when={errorMessage()}>
        {(message) => <ErrorBlock message={message()} outcome={props.result?.outcome} />}
      </Show>
      <Show when={errorMessage() === undefined && raw().length > 0}>
        <ResultView outputSchema={meta()?.outputSchema} payload={payload()} raw={raw()} />
      </Show>
    </>
  )
  return (
    <CardShell
      meta={meta()}
      title={headline()}
      part={props.part}
      result={props.result}
      durationMs={props.durationMs}
      iconClass={accent()}
    >
      {ownBody()}
    </CardShell>
  )
}
