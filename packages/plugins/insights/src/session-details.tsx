import {Stat} from './stat.js'
import {Table} from './table.js'
import {Cost, Count} from './numbers.js'
import {runColumns} from './run-rows.js'
import type {Target} from './view-state.js'
import {RelatedLogs} from './log-details.js'
import type {Run, SessionRow} from './rpc.js'
import type {InternalUi} from '@internal/frontend-app-api'
import {useInfiniteQuery, useQuery} from '@conciv/client/solid'
import {createMemo, For, type JSX, Show, Suspense} from 'solid-js'
import {useInfiniteQuery, useQuery} from '@conciv/frontend-plugin-api'
import {Details, DetailsSection, Fact, formatExact, IdFact, type StatusPart} from './details.js'
import {type DetailsDeps, type KindProps, type Navigation, sessionOptions} from './details-deps.js'

const RUNS_PAGE = 20

const ERRORS_SHOWN = 10

export function runTargets(runs: readonly Run[]): Target[] {
  return runs.map((run) => ({kind: 'run', run}))
}

function OpenInChat(props: {deps: DetailsDeps; id: string}): JSX.Element {
  return (
    <props.deps.ui.Button
      size="small"
      variant="neutral"
      icon="message-square"
      onClick={() => props.deps.host.openSession(props.id)}
    >
      Open in chat
    </props.deps.ui.Button>
  )
}

function SessionRuns(props: {deps: DetailsDeps; navigation: Navigation; id: string}): JSX.Element {
  const columns = createMemo(() => runColumns(props.deps.ui))
  const pages = useInfiniteQuery(() =>
    props.deps.utils().read((api) =>
      api.runs.list.infiniteOptions({
        input: (cursor: string | undefined) => ({sessionId: props.id, limit: RUNS_PAGE, cursor}),
        initialPageParam: undefined,
        getNextPageParam: (page) => page.next ?? undefined,
      }),
    ),
  )
  const runs = createMemo(() => pages.data?.pages.flatMap((page) => page.runs) ?? [])
  return (
    <DetailsSection title="Runs">
      <Show
        when={runs().length > 0}
        fallback={
          <props.deps.ui.Empty
            icon={<props.deps.ui.Icon name="list-checks" />}
            title="No runs yet"
            description="This session has not run the agent."
          >
            <OpenInChat deps={props.deps} id={props.id} />
          </props.deps.ui.Empty>
        }
      >
        <Table
          ui={props.deps.ui}
          label="Runs of this session"
          rows={runs()}
          readKey={(run) => run.runId}
          columns={columns()}
          onRowClick={(run) => props.navigation.follow({kind: 'run', run}, runTargets(runs()))}
          rowHint="Opens the run details"
          more={pages.hasNextPage}
          loadingMore={pages.isFetchingNextPage}
          onMore={() => void pages.fetchNextPage()}
        />
      </Show>
    </DetailsSection>
  )
}

function Totals(props: {ui: InternalUi; session: SessionRow}): JSX.Element {
  const stats = () => [
    {label: 'Runs', value: props.session.runs, Value: Count},
    {label: 'Failed', value: props.session.failedRuns, Value: Count},
    {label: 'Cost', value: props.session.cost, Value: Cost},
    {label: 'Tokens', value: props.session.tokens.input + props.session.tokens.output, Value: Count},
  ]
  return (
    <DetailsSection title="Totals">
      <Stat.Group>
        <For each={stats()}>
          {(stat) => (
            <Stat.Root>
              <Stat.Label>{stat.label}</Stat.Label>
              <Stat.ValueText>
                <stat.Value ui={props.ui} value={stat.value} />
              </Stat.ValueText>
            </Stat.Root>
          )}
        </For>
      </Stat.Group>
    </DetailsSection>
  )
}

function readStatus(session: SessionRow): StatusPart[] {
  const lead: StatusPart = session.lastRunAt === null ? 'Never run' : {prefix: 'Last run', moment: session.lastRunAt}
  return [session.running ? 'Running' : lead, session.harnessKind ?? '', session.model ?? ''].filter(
    (part) => part !== '',
  )
}

function SessionBody(props: KindProps<'session'> & {session: SessionRow}): JSX.Element {
  return (
    <Details
      ui={props.deps.ui}
      tone={props.session.running ? 'running' : 'neutral'}
      status={readStatus(props.session)}
      title={props.session.title ?? 'Untitled session'}
      focusTitle={props.focusTitle}
      action={<OpenInChat deps={props.deps} id={props.session.id} />}
      facts={
        <>
          <Fact label="Created">
            <span class="tabular-nums">{formatExact(props.session.created)}</span>
          </Fact>
          <Fact label="Last active">
            <span class="tabular-nums">{formatExact(props.session.updated)}</span>
          </Fact>
          <IdFact ui={props.deps.ui} label="Session id" id={props.session.id} />
        </>
      }
    >
      <Show when={props.session.runs > 0}>
        <Totals ui={props.deps.ui} session={props.session} />
      </Show>
      <Suspense fallback={<props.deps.ui.Loading title="Loading the runs of this session" />}>
        <SessionRuns deps={props.deps} navigation={props.navigation} id={props.session.id} />
      </Suspense>
      <Suspense fallback={<props.deps.ui.Loading title="Loading the errors of this session" />}>
        <RelatedLogs
          deps={props.deps}
          navigation={props.navigation}
          title="Errors"
          where={`sessionId == ${JSON.stringify(props.session.id)} && level in ["error", "fatal"]`}
          limit={ERRORS_SHOWN}
        />
      </Suspense>
    </Details>
  )
}

function SessionLoaded(props: KindProps<'session'>): JSX.Element {
  const session = useQuery(() => sessionOptions(props.deps.rpc, props.target.id))
  return (
    <Show
      when={session.data}
      fallback={
        <props.deps.ui.Empty
          icon={<props.deps.ui.Icon name="message-square" />}
          title="This session is gone"
          description="It was deleted after this view was opened."
        />
      }
    >
      {(row) => <SessionBody {...props} session={row()} />}
    </Show>
  )
}

export function SessionDetails(props: KindProps<'session'>): JSX.Element {
  return (
    <Suspense fallback={<props.deps.ui.Loading title="Loading the session" />}>
      <SessionLoaded {...props} />
    </Suspense>
  )
}
