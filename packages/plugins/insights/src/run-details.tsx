import {createMemo, For, Show, Suspense, type JSX} from 'solid-js'
import {partition} from 'es-toolkit'
import {useQuery} from '@conciv/client'
import {sessionOptions, type KindProps} from './details-deps.js'
import {Details, DetailsSection, Fact, LinkFact, formatExact, type StatusPart} from './details.js'
import {formatCost, formatCount, formatDuration} from './format.js'
import {RelatedLogs} from './log-details.js'
import type {Run} from './rpc.js'
import {STATUS_LABEL, STATUS_TONE} from './run-rows.js'
import {Stat} from './stat.js'

const RUNS_SHOWN = 50

const RUN_LOGS_SHOWN = 50

const PERCENT = new Intl.NumberFormat(undefined, {style: 'percent', maximumFractionDigits: 0})

function quoted(text: string): string {
  return JSON.stringify(text)
}

function runLogsWhere(run: Run): string {
  const since = new Date(run.startedAt).toISOString()
  const until = new Date(run.finishedAt ?? Date.now()).toISOString()
  return `sessionId == ${quoted(run.sessionId)} && timestamp >= ${quoted(since)} && timestamp <= ${quoted(until)}`
}

function errorsFirst<Row extends {readonly level: string}>(rows: readonly Row[]): Row[] {
  const [errors, rest] = partition(rows, (row) => row.level === 'error' || row.level === 'fatal')
  return [...errors, ...rest]
}

type UsageStat = {readonly label: string; readonly value: string}

function usageStats(run: Run): UsageStat[] {
  const usage = run.usage
  if (usage === null) return []
  const stats: readonly [string, number | undefined, (value: number) => string][] = [
    ['Cost', usage.totalCostUsd, formatCost],
    ['Input tokens', usage.inputTokens, formatCount],
    ['Output tokens', usage.outputTokens, formatCount],
    ['Cache read', usage.cacheReadTokens, formatCount],
  ]
  return stats.flatMap(([label, value, format]) => (value === undefined ? [] : [{label, value: format(value)}]))
}

function ContextUsed(props: {used: number; window: number}): JSX.Element {
  const share = () => Math.min(1, props.used / props.window)
  return (
    <div class="flex flex-col gap-1.5">
      <div class="text-chat-sm flex gap-2 justify-between">
        <span class="text-chat-text-3">Context used</span>
        <span class="text-chat-text tabular-nums">{`${formatCount(props.used)} of ${formatCount(props.window)} tokens`}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Context used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share() * 100)}
        aria-valuetext={PERCENT.format(share())}
        class="rounded-chat-pill bg-chat-fill-strong h-1.5 overflow-hidden"
      >
        <div class="rounded-chat-pill bg-chat-accent h-full" style={{width: PERCENT.format(share())}} />
      </div>
    </div>
  )
}

function RunBody(props: KindProps<'run'>): JSX.Element {
  const runs = useQuery(() =>
    props.deps.utils().runs.list.queryOptions({input: {sessionId: props.target.run.sessionId, limit: RUNS_SHOWN}}),
  )
  const run = createMemo(
    () =>
      (runs.isSuccess ? runs.data.runs.find((live) => live.runId === props.target.run.runId) : undefined) ??
      props.target.run,
  )
  const session = useQuery(() => sessionOptions(props.deps.rpc, props.target.run.sessionId))
  const title = () => session.data?.title ?? 'Untitled session'
  const stats = createMemo(() => usageStats(run()))
  const status = (): StatusPart[] => [
    STATUS_LABEL[run().status],
    run().harnessId,
    {moment: run().startedAt},
    ...(run().durationMs === null ? [] : [formatDuration(run().durationMs)]),
  ]
  return (
    <Details
      ui={props.deps.ui}
      tone={STATUS_TONE[run().status]}
      status={status()}
      title={title()}
      focusTitle={props.focusTitle}
      facts={
        <>
          <Show when={run().model}>
            {(model) => (
              <Fact label="Model">
                <span class="font-chat-mono min-w-0 truncate">{model()}</span>
              </Fact>
            )}
          </Show>
          <LinkFact
            ui={props.deps.ui}
            label="Session"
            text={title()}
            onOpen={() => props.navigation.follow({kind: 'session', id: run().sessionId}, [])}
          />
          <Fact label="Started">
            <span class="tabular-nums">{formatExact(run().startedAt)}</span>
          </Fact>
          <Show when={run().finishedAt}>
            {(finished) => (
              <Fact label="Finished">
                <span class="tabular-nums">{formatExact(finished())}</span>
              </Fact>
            )}
          </Show>
          <Show when={run().usage?.numTurns}>
            {(turns) => (
              <Fact label="Turns">
                <span class="tabular-nums">{formatCount(turns())}</span>
              </Fact>
            )}
          </Show>
        </>
      }
    >
      <Show when={run().status === 'failed' && (run().error ?? run().errorCode)}>
        {(error) => (
          <DetailsSection title="Error">
            <props.deps.ui.Callout tone="danger" title={error()}>
              <Show when={run().error !== null && run().errorCode}>
                {(code) => <span class="font-chat-mono">{code()}</span>}
              </Show>
            </props.deps.ui.Callout>
          </DetailsSection>
        )}
      </Show>
      <Show when={stats().length > 0 || (run().usage?.contextTokens && run().usage?.contextWindow)}>
        <DetailsSection title="Usage">
          <div class="flex flex-col gap-3">
            <Show when={stats().length > 0}>
              <Stat.Group>
                <For each={stats()}>
                  {(stat) => (
                    <Stat.Root>
                      <Stat.Label>{stat.label}</Stat.Label>
                      <Stat.ValueText>{stat.value}</Stat.ValueText>
                    </Stat.Root>
                  )}
                </For>
              </Stat.Group>
            </Show>
            <Show when={run().usage?.contextTokens}>
              {(used) => (
                <Show when={run().usage?.contextWindow}>
                  {(window) => <ContextUsed used={used()} window={window()} />}
                </Show>
              )}
            </Show>
          </div>
        </DetailsSection>
      </Show>
      <Suspense fallback={<props.deps.ui.Loading title="Loading the logs of this run" />}>
        <RelatedLogs
          deps={props.deps}
          navigation={props.navigation}
          title="Logs during this run"
          where={runLogsWhere(run())}
          limit={RUN_LOGS_SHOWN}
          order={errorsFirst}
          empty={
            <props.deps.ui.Empty
              icon={<props.deps.ui.Icon name="file-text" />}
              title="No logs during this run"
              description="Nothing was logged in this session while it ran."
            />
          }
        />
      </Suspense>
    </Details>
  )
}

export function RunDetails(props: KindProps<'run'>): JSX.Element {
  return (
    <Suspense fallback={<props.deps.ui.Loading title="Loading the run" />}>
      <RunBody {...props} />
    </Suspense>
  )
}
