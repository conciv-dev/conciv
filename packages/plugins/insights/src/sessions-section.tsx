import {createMemo, Show, type JSX} from 'solid-js'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatCost, formatTokens} from './format.js'
import {Empty, Loaded, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'

type SessionPage = Awaited<ReturnType<ConcivClient['sessions']['list']>>
type SessionRow = SessionPage['sessions'][number]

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
      cell: (session) => <span class="tabular-nums">{formatCost(session.usage?.totalCostUsd)}</span>,
    },
    {id: 'harness', header: 'Harness', width: 88, shownFrom: 'md', cell: (session) => session.harnessKind},
    {
      id: 'tokens',
      header: 'Tokens',
      width: 136,
      shownFrom: 'xl',
      cell: (session) => <span class="tabular-nums">{formatTokens(session.usage)}</span>,
    },
  ]
}

export function SessionsSection(props: SectionProps): JSX.Element {
  const columns = createMemo(() => sessionColumns(props.ui))
  const pages = useInfiniteQuery(() =>
    props.utils().sessions.list.infiniteOptions({
      input: (cursor: SessionPage['next']) => ({cursor, limit: 30}),
      initialPageParam: null,
      getNextPageParam: (page) => page.next,
    }),
  )
  return (
    <div class={SECTION}>
      <Loaded ui={props.ui} what="sessions" data={pages.data} error={pages.error} onRetry={() => void pages.refetch()}>
        {(data) => {
          const sessions = createMemo(() => data().pages.flatMap((page) => page.sessions))
          return (
            <Show when={sessions().length > 0} fallback={<Empty>No sessions yet.</Empty>}>
              <Table
                ui={props.ui}
                label="Sessions"
                rows={sessions()}
                columns={columns()}
                more={pages.hasNextPage}
                onMore={() => void pages.fetchNextPage()}
                loadingMore={pages.isFetchingNextPage}
              />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
