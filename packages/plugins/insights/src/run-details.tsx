import {Stat} from './stat.js'
import type {Run} from './rpc.js'
import {partition} from 'es-toolkit'
import {Cost, Count} from './numbers.js'
import {RelatedLogs} from './log-details.js'
import {useQuery} from '@conciv/frontend-plugin-api'
import {STATUS_LABEL, STATUS_TONE} from './run-rows.js'
import type {InternalUi} from '@internal/frontend-app-api'
import {type KindProps, sessionOptions} from './details-deps.js'
import {createMemo, For, type JSX, Show, Suspense} from 'solid-js'
import {Details, DetailsSection, Fact, formatExact, LinkFact, type StatusPart} from './details.js'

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

type UsageStat = {readonly label: string; readonly value: number; readonly Value: typeof Count}

function usageStats(run: Run): UsageStat[] {
  const usage = run.usage
  if (usage === null) return []
  const stats: readonly [string, number | undefined, typeof Count][] = [
    ['Cost', usage.totalCostUsd, Cost],
    ['Input tokens', usage.inputTokens, Count],
    ['Output tokens', usage.outputTokens, Count],
    ['Cache read', usage.cacheReadTokens, Count],
  ]
  return stats.flatMap(([label, value, Value]) => (value === undefined ? [] : [{label, value, Value}]))
}

function ContextUsed(props: {ui: InternalUi; used: number; window: number}): JSX.Element {
  const share = () => Math.min(1, props.used / props.window)
  return (
    <div class="flex flex-col gap-1.5">
      <div class="text-sm flex gap-2 justify-between">
        <span class="color-faint">Context used</span>
        <span class="color-base tabular-nums">
          <Count ui={props.ui} value={props.used} /> of <Count ui={props.ui} value={props.window} /> tokens
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Context used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share() * 100)}
        aria-valuetext={PERCENT.format(share())}
        class="rounded-pill bg-active h-1.5 overflow-hidden"
      >
        <div class="rounded-pill bg-primary h-full" style={{width: `${share() * 100}%`}} />
      </div>
    </div>
  )
}

function RunBody(props: KindProps<'run'>): JSX.Element {
  const runs = useQuery(() => {
    const sessionId = props.target.run.sessionId
    return props.deps.utils().read((api) => api.runs.list.queryOptions({input: {sessionId, limit: RUNS_SHOWN}}))
  })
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
    ...(run().durationMs === null ? [] : [{duration: run().durationMs ?? 0}]),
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
                <span class="font-mono min-w-0 truncate">{model()}</span>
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
                <span class="tabular-nums">
                  <Count ui={props.deps.ui} value={turns()} />
                </span>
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
                {(code) => <span class="font-mono">{code()}</span>}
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
                      <Stat.ValueText>
                        <stat.Value ui={props.deps.ui} value={stat.value} />
                      </Stat.ValueText>
                    </Stat.Root>
                  )}
                </For>
              </Stat.Group>
            </Show>
            <Show when={run().usage?.contextTokens}>
              {(used) => (
                <Show when={run().usage?.contextWindow}>
                  {(window) => <ContextUsed ui={props.deps.ui} used={used()} window={window()} />}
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
