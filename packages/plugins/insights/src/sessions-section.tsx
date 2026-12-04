import {createMemo, Show, useTransition, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {useLiveQuery} from '@tanstack/solid-db'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatCost, formatTokens} from './format.js'
import type {InsightsData} from './insights-data.js'
import type {SessionRow} from './rpc.js'
import {Empty, Loaded, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'

const PAGE = 30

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
      cell: (session) => (
        <span class="tabular-nums">
          {formatTokens({inputTokens: session.tokens.input, outputTokens: session.tokens.output})}
        </span>
      ),
    },
  ]
}

function SessionsList(props: {
  ui: InternalUi
  data: InsightsData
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
  return (
    <Show when={sessions().length > 0} fallback={<Empty>No sessions yet.</Empty>}>
      <Table
        ui={props.ui}
        label="Sessions"
        rows={sessions()}
        readKey={(session) => session.id}
        columns={columns()}
        more={loaded().length > props.shown}
        onMore={props.onMore}
        loadingMore={props.loadingMore}
      />
    </Show>
  )
}

export function SessionsSection(props: SectionProps): JSX.Element {
  const [pending, start] = useTransition()
  const [paging, setPaging] = createStore({shown: PAGE})
  const showMore = () => {
    const shown = paging.shown + PAGE
    void start(() => setPaging('shown', shown))
  }
  return (
    <div class={SECTION}>
      <Loaded ui={props.ui} what="sessions">
        <SessionsList ui={props.ui} data={props.data} shown={paging.shown} onMore={showMore} loadingMore={pending()} />
      </Loaded>
    </div>
  )
}
