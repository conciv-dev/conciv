import {createMemo, Show, useTransition, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {useLiveQuery} from '@tanstack/solid-db'
import {useQuery, type QueryUtils} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {countLabel, formatCost, formatMoment, formatTokens} from './format.js'
import type {InsightsData} from './insights-data.js'
import type {SessionRow} from './rpc.js'
import {Empty, Fields, Loaded, SECTION, type SectionProps} from './loaded.js'
import {runColumns} from './runs-section.js'
import {Table, type Column} from './table.js'
import type {View} from './view-state.js'

const PAGE = 30

const RUNS_SHOWN = 50

function readTokens(session: SessionRow): string {
  return formatTokens({inputTokens: session.tokens.input, outputTokens: session.tokens.output})
}

function sessionColumns(ui: InternalUi): Column<SessionRow>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      cell: (session) => (
        <span class="flex gap-1.5 min-w-0 items-center">
          <Show when={session.running}>
            <ui.StatusDot tone="running" />
            <span class="sr-only">Running: </span>
          </Show>
          <span class="min-w-0 truncate">{session.title}</span>
        </span>
      ),
    },
    {
      id: 'lastRun',
      header: 'Last run',
      width: 96,
      cell: (session) => (
        <Show when={session.lastRunAt}>{(lastRunAt) => <ui.RelativeTime value={new Date(lastRunAt())} />}</Show>
      ),
    },
    {
      id: 'cost',
      header: 'Cost',
      width: 72,
      cell: (session) => <span class="tabular-nums">{formatCost(session.cost)}</span>,
    },
    {id: 'harness', header: 'Harness', width: 88, shownFrom: 'md', cell: (session) => session.harnessKind ?? ''},
    {
      id: 'tokens',
      header: 'Tokens',
      width: 136,
      shownFrom: 'xl',
      cell: (session) => <span class="tabular-nums">{readTokens(session)}</span>,
    },
  ]
}

function SessionRuns(props: {ui: InternalUi; utils: () => QueryUtils; sessionId: string}): JSX.Element {
  const columns = createMemo(() => runColumns(props.ui))
  const runs = useQuery(() => ({
    ...props.utils().runs.list.queryOptions({input: {sessionId: props.sessionId, limit: RUNS_SHOWN}}),
    throwOnError: true,
  }))
  const count = (shown: number, more: boolean): string => {
    const runCount = countLabel(shown, 'run', 'runs')
    return more ? `Latest ${runCount}` : runCount
  }
  return (
    <Show when={runs.data}>
      {(page) => (
        <Show when={page().runs.length > 0} fallback={<Empty>No runs yet.</Empty>}>
          <p class="text-chat-sm text-chat-text m-0">{count(page().runs.length, page().next !== null)}</p>
          <Table
            ui={props.ui}
            label="Runs of this session"
            rows={page().runs}
            readKey={(run) => run.runId}
            columns={columns()}
          />
        </Show>
      )}
    </Show>
  )
}

function SessionDetails(props: {ui: InternalUi; utils: () => QueryUtils; session: SessionRow}): JSX.Element {
  return (
    <div class="flex flex-col gap-3 min-w-0">
      <Fields
        fields={[
          {label: 'Title', value: props.session.title},
          {label: 'Harness', value: props.session.harnessKind},
          {label: 'Cost', value: formatCost(props.session.cost)},
          {label: 'Tokens', value: readTokens(props.session)},
          {label: 'Last run', value: formatMoment(props.session.lastRunAt)},
          {label: 'Created', value: formatMoment(props.session.created)},
          {label: 'Updated', value: formatMoment(props.session.updated)},
        ]}
      />
      <Loaded ui={props.ui} what="runs">
        <SessionRuns ui={props.ui} utils={props.utils} sessionId={props.session.id} />
      </Loaded>
    </div>
  )
}

function SessionsList(props: {
  ui: InternalUi
  utils: () => QueryUtils
  data: InsightsData
  view: View
  shown: number
  onMore: () => void
  loadingMore: boolean
}): JSX.Element {
  const columns = createMemo(() => sessionColumns(props.ui))
  const loaded = useLiveQuery((q) =>
    q
      .from({session: props.data.sessions})
      .orderBy(({session}) => session.updated, 'desc')
      .orderBy(({session}) => session.id, 'desc')
      .limit(props.shown + 1),
  )
  const sessions = createMemo(() => loaded().slice(0, props.shown))
  const opened = createMemo(() => sessions().find((session) => session.id === props.view.state.sessions.opened))
  const shownSession = createMemo((previous: SessionRow | undefined) => opened() ?? previous)
  const close = (open: boolean): void => {
    if (open) return
    props.view.set('sessions', 'opened', undefined)
  }
  return (
    <Show when={sessions().length > 0} fallback={<Empty>No sessions yet.</Empty>}>
      <div class="flex flex-1 flex-col min-h-0 relative overflow-hidden isolate">
        <Table
          ui={props.ui}
          label="Sessions"
          rows={sessions()}
          readKey={(session) => session.id}
          columns={columns()}
          more={loaded().length > props.shown}
          onMore={props.onMore}
          loadingMore={props.loadingMore}
          onRowClick={(session) => props.view.set('sessions', 'opened', session.id)}
          rowHint="Opens the session details"
        />
        <props.ui.Drawer open={opened() !== undefined} onOpenChange={close} title="Session details" contained>
          <Show when={shownSession()}>
            {(session) => <SessionDetails ui={props.ui} utils={props.utils} session={session()} />}
          </Show>
        </props.ui.Drawer>
      </div>
    </Show>
  )
}

export function SessionsSection(props: SectionProps & {view: View}): JSX.Element {
  const [pending, start] = useTransition()
  const [paging, setPaging] = createStore({shown: PAGE})
  const showMore = () => {
    const shown = paging.shown + PAGE
    void start(() => setPaging('shown', shown))
  }
  return (
    <div class={SECTION}>
      <Loaded ui={props.ui} what="sessions">
        <SessionsList
          ui={props.ui}
          utils={props.utils}
          data={props.data}
          view={props.view}
          shown={paging.shown}
          onMore={showMore}
          loadingMore={pending()}
        />
      </Loaded>
    </div>
  )
}
