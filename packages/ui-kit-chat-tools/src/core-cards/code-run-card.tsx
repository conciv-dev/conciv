import {Match, Show, Switch, type JSX} from 'solid-js'
import {compact} from 'es-toolkit'
import {z} from 'zod'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {readRunTranscript, type RunTranscript} from '@conciv/types/code-mode-rows'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import type {EmbeddedBody, ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import {CodeFence} from '@conciv/ui-kit-chat'
import {
  clip,
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
  ErrorBlock,
  parseInput,
  parseResultPayload,
  resultText,
  ShapedValue,
  ToolCard,
  toolStatus,
  useEmbeddedCard,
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

const SECTION_LABEL = 'text-xs color-faint leading-none tracking-chat-caps uppercase font-mono'

function ConsoleLogs(props: {logs: string[]}): JSX.Element {
  const text = () => props.logs.join('\n')
  return (
    <CodeBlock label="console" text={text()}>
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

type FullOutputProps = {
  output: ExecuteResult | null
  code: string
  failed: boolean
  result: ToolCardProps['result']
  transcript: RunTranscript | null
}

function EmbeddedOutput(props: FullOutputProps): JSX.Element {
  const text = () => runLogText(props.output)
  const transcript = () => readShownTranscript(props.transcript)
  return (
    <>
      <Show
        when={props.output === null && props.failed}
        fallback={
          <>
            <Show when={transcript()}>{(shown) => <CodeRunTranscript transcript={shown()} />}</Show>
            <Show when={transcript() === null && text()}>
              {(value) => (
                <CodeBlock
                  size="xs"
                  tone={props.failed ? 'error' : 'normal'}
                  label={props.failed ? 'Error output' : 'Output'}
                  text={value()}
                >
                  <CodeBlockHeader>
                    <CodeBlockTitle>{props.failed ? 'Error' : 'Output'}</CodeBlockTitle>
                    <CodeBlockActions>
                      <CodeBlockCopyButton />
                    </CodeBlockActions>
                  </CodeBlockHeader>
                  <CodeBlockContent file={{name: 'output.log', lang: 'ansi', contents: value()}} />
                </CodeBlock>
              )}
            </Show>
            <RunResult output={props.output} />
          </>
        }
      >
        <ErrorBlock label="Error" message={transportErrorText(props.result)} />
      </Show>
      <Show when={props.code}>{(code) => <CodeFence language="ts" title="script.ts" code={code()} collapsed />}</Show>
    </>
  )
}

function RunScript(props: {code: string; folded: boolean}): JSX.Element {
  return (
    <CodeBlock size="xs" label="run.ts" text={props.code} collapsed={props.folded}>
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

function FullOutput(props: FullOutputProps): JSX.Element {
  const leadsWithOutput = (): boolean => {
    if (readShownTranscript(props.transcript) !== null) return true
    if (readLogs(props.output).length > 0) return true
    if (hasResult(props.output)) return true
    return readError(props.output) !== undefined || (props.output === null && props.failed)
  }
  return (
    <div class="flex flex-col gap-2 min-w-0">
      <Show
        when={readShownTranscript(props.transcript)}
        fallback={
          <Show when={readLogs(props.output).length > 0}>
            <ConsoleLogs logs={readLogs(props.output)} />
          </Show>
        }
      >
        {(transcript) => <CodeRunTranscript transcript={transcript()} />}
      </Show>
      <RunResult output={props.output} />
      <Switch>
        <Match when={readError(props.output)}>{(error) => <ErrorBox error={error()} />}</Match>
        <Match when={props.output === null && props.failed}>
          <ErrorBlock label="Error" message={transportErrorText(props.result)} />
        </Match>
      </Switch>
      <Show when={props.code}>{(code) => <RunScript code={code()} folded={leadsWithOutput()} />}</Show>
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
  const embedded = useEmbeddedCard()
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
      <Show
        when={embedded()}
        fallback={
          <FullOutput
            output={output()}
            code={code()}
            failed={failed()}
            result={props.result}
            transcript={transcript()}
          />
        }
      >
        <EmbeddedOutput
          output={output()}
          code={code()}
          failed={failed()}
          result={props.result}
          transcript={transcript()}
        />
      </Show>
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
