import {createSignal, Match, Show, Switch, type JSX} from 'solid-js'
import {createElementSize} from '@solid-primitives/resize-observer'
import {compact} from 'es-toolkit'
import {z} from 'zod'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {readRunTranscript, type RunTranscript} from '@conciv/types/code-mode-rows'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import type {EmbeddedBody, ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import {
  clip,
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
  ErrorBlock,
  HEADER_ROW,
  HEADER_TEXT_BOX,
  parseInput,
  parseResultPayload,
  resultText,
  ShapedValue,
  TITLE_ROW,
  ToolCard,
  toolStatus,
  type ToolStatus,
} from '@conciv/ui-kit-chat/tools'
import {
  ExecuteErrorSchema,
  ExecuteInputSchema,
  ExecuteResultSchema,
  EXECUTE_TOOL_NAME,
  type ExecuteError,
  type ExecuteResult,
} from '@conciv/protocol/execute-schemas'
import {CodeRunTranscript, failedCallCount, readShownTranscript} from '../styled/tools/code-run-transcript.js'

const FailedReplySchema = z.object({error: ExecuteErrorSchema, logs: z.array(z.string()).optional()})

function parseOutput(result: ToolCardProps['result']): ExecuteResult | null {
  const payload = parseResultPayload(result)
  const parsed = ExecuteResultSchema.safeParse(payload)
  if (parsed.success) return parsed.data
  const failed = FailedReplySchema.safeParse(payload)
  return failed.success ? {success: false, ...failed.data} : null
}

function firstLine(code: string): string {
  return (
    code
      .split('\n')
      .find((line) => line.trim().length > 0)
      ?.trim() ?? ''
  )
}

function readLogs(output: ExecuteResult | null): string[] {
  return output?.logs ?? []
}

function readError(output: ExecuteResult | null): ExecuteError | undefined {
  return output?.error
}

function isFailed(output: ExecuteResult | null, status: ToolStatus): boolean {
  if (output) return output.success === false
  return status === 'error'
}

function transportErrorText(result: ToolCardProps['result']): string {
  const direct = result?.error
  if (typeof direct === 'string' && direct.length > 0) return direct
  return resultText(result)
}

function hasResult(output: ExecuteResult | null): boolean {
  return output?.success === true && output.result !== undefined
}

const FLAT = 'border-none rounded-none'
const SHELL = '@container min-w-0 w-full'
const BODY = 'grid min-w-0 w-full border border-base rounded-sm overflow-hidden @2xl:grid-cols-2'
const PANE = 'min-w-0 min-h-0'
const PANE_BESIDE = `${PANE} border-t border-base @2xl:border-t-0 @2xl:border-s`
const PANE_UNDER = `${PANE} border-t border-base @2xl:col-span-2`
const ANSWER_PANE = 'flex flex-col gap-1.5 min-w-0 pad-optical-1.5'
const WIDE_CONTAINER_PX = 672

const SECTION_LABEL = 'text-xs color-faint leading-none tracking-chat-caps uppercase font-mono'

function ConsoleLogs(props: {logs: string[]}): JSX.Element {
  const text = () => props.logs.join('\n')
  return (
    <CodeBlock label="console" text={text()} class={FLAT}>
      <CodeBlockHeader>
        <CodeBlockTitle>console</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent file={{name: 'console.txt', lang: 'ansi', contents: text()}} />
    </CodeBlock>
  )
}

function RunResult(props: {output: ExecuteResult | null}): JSX.Element {
  return (
    <Show when={hasResult(props.output)}>
      <span class={SECTION_LABEL}>result</span>
      <ShapedValue name="result" value={props.output?.result} />
    </Show>
  )
}

function errorMessage(error: ExecuteError): string {
  return error.line === undefined ? error.message : `${error.message} · line ${error.line}`
}

function ErrorBox(props: {error: ExecuteError}): JSX.Element {
  return <ErrorBlock label={props.error.name ?? 'Error'} message={errorMessage(props.error)} />
}

function readCode(part: ToolCardProps['part']): string {
  return parseInput(ExecuteInputSchema, part)?.typescriptCode ?? ''
}

function isSettledStatus(status: ToolStatus): boolean {
  return status === 'complete' || status === 'error' || status === 'cancelled'
}

function codeStatusText(status: ToolStatus, failed: boolean): string | undefined {
  if (status === 'cancelled') return 'cancelled'
  if (!isSettledStatus(status)) return undefined
  return failed ? 'failed' : 'ok'
}

const PROGRAM_STATUS: Record<RunTranscript['status'], ToolStatus> = {
  running: 'running',
  succeeded: 'complete',
  failed: 'error',
  cancelled: 'cancelled',
}

function readRunStatus(props: ToolCardProps, transcript: RunTranscript | null): ToolStatus {
  const reported = toolStatus(props.part, props.result)
  if (transcript === null || reported !== 'running') return reported
  return PROGRAM_STATUS[transcript.status]
}

function cardMeta(status: ToolStatus, run: {failed: boolean; failures: number}): string | undefined {
  const meta = compact([codeStatusText(status, run.failed), run.failures > 0 ? `${run.failures} failed` : undefined])
  return meta.length === 0 ? undefined : meta.join(' · ')
}

function runLogText(output: ExecuteResult | null): string {
  const parts = [...readLogs(output)]
  const error = readError(output)
  if (error) parts.push(errorMessage(error))
  return parts.join('\n')
}

type RunView = {
  output: ExecuteResult | null
  code: string
  failed: boolean
  result: ToolCardProps['result']
  transcript: RunTranscript | null
}

function RunScript(props: {code: string; folded: boolean}): JSX.Element {
  return (
    <CodeBlock size="xs" label="run.ts" text={props.code} collapsed={props.folded} class={FLAT}>
      <CodeBlockHeader>
        <CodeBlockTitle>run.ts</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent file={{name: 'run.ts', lang: 'ts', contents: props.code}} />
    </CodeBlock>
  )
}

function hasAnswer(run: RunView): boolean {
  if (hasResult(run.output)) return true
  return readError(run.output) !== undefined || (run.output === null && run.failed)
}

function leadsWithOutput(run: RunView): boolean {
  if (readShownTranscript(run.transcript) !== null) return true
  if (readLogs(run.output).length > 0) return true
  return hasAnswer(run)
}

type RunAnswerProps = {output: ExecuteResult | null; failed: boolean; result: ToolCardProps['result']}

function RunAnswer(props: RunAnswerProps): JSX.Element {
  return (
    <>
      <div class={HEADER_ROW}>
        <span class={TITLE_ROW}>
          <span class={`${HEADER_TEXT_BOX} color-muted font-mono truncate`}>result</span>
        </span>
      </div>
      <div class={ANSWER_PANE}>
        <RunResult output={props.output} />
        <Switch>
          <Match when={readError(props.output)}>{(error) => <ErrorBox error={error()} />}</Match>
          <Match when={props.output === null && props.failed}>
            <ErrorBlock label="Error" message={transportErrorText(props.result)} />
          </Match>
        </Switch>
      </div>
    </>
  )
}

function RunSections(props: RunView): JSX.Element {
  const feed = () => readShownTranscript(props.transcript)
  const logs = () => readLogs(props.output)
  const [shell, setShell] = createSignal<HTMLElement>()
  const size = createElementSize(shell)
  const wide = () => (size.width ?? 0) >= WIDE_CONTAINER_PX
  return (
    <div class={SHELL} ref={setShell}>
      <div class={BODY}>
        <Show when={props.code}>
          {(code) => (
            <div class={PANE}>
              <RunScript code={code()} folded={!wide() && leadsWithOutput(props)} />
            </div>
          )}
        </Show>
        <Show
          when={feed()}
          fallback={
            <Show when={logs().length > 0}>
              <div class={props.code ? PANE_BESIDE : PANE}>
                <ConsoleLogs logs={logs()} />
              </div>
            </Show>
          }
        >
          {(transcript) => (
            <div class={props.code ? PANE_BESIDE : PANE}>
              <CodeRunTranscript transcript={transcript()} class={FLAT} />
            </div>
          )}
        </Show>
        <Show when={hasAnswer(props)}>
          <div class={PANE_UNDER}>
            <RunAnswer output={props.output} failed={props.failed} result={props.result} />
          </div>
        </Show>
      </div>
    </div>
  )
}

export function CodeRunCard(props: ToolCardProps): JSX.Element {
  const code = (): string => readCode(props.part)
  const output = (): ExecuteResult | null => parseOutput(props.result)
  const transcript = (): RunTranscript | null => readRunTranscript(props.part)
  const reported = (): ToolStatus => readRunStatus(props, transcript())
  const failed = (): boolean => isFailed(output(), reported())
  const status = (): ToolStatus => (failed() ? 'error' : reported())
  const failures = () => {
    const run = transcript()
    return run === null ? 0 : failedCallCount(run)
  }
  return (
    <ToolCard
      variant="terminal"
      microlabel="exec"
      title={clip(firstLine(code()), 64)}
      part={props.part}
      result={props.result}
      status={status()}
      meta={cardMeta(status(), {failed: failed(), failures: failures()})}
      defaultOpen={status() === 'running'}
    >
      <RunSections output={output()} code={code()} failed={failed()} result={props.result} transcript={transcript()} />
    </ToolCard>
  )
}

function codeRunHasOutput(part: ToolCallPart, result: ToolResultPart | undefined): boolean {
  const output = parseOutput(result)
  if (readShownTranscript(readRunTranscript(part)) !== null) return true
  if (runLogText(output).length > 0) return true
  if (hasResult(output)) return true
  return output === null && toolStatus(part, result) === 'error'
}

function codeRunHasEmbeddedBody(part: ToolCallPart, result: ToolResultPart | undefined): EmbeddedBody {
  if (codeRunHasOutput(part, result)) return true
  return readCode(part).length > 0 ? 'folded' : false
}

export const codeRunTool: ToolCardEntry = {
  names: [EXECUTE_TOOL_NAME],
  render: CodeRunCard,
  hasEmbeddedBody: codeRunHasEmbeddedBody,
  bareBody: true,
  showsFailure: true,
  icon: 'code',
}
