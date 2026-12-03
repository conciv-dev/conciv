import {createMemo, Show, type JSX} from 'solid-js'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {InternalDataTableColumn, InternalUi} from '@internal/frontend-app-api'
import {formatCost, formatTokens} from './format.js'
import {Empty, Loaded, SECTION, type SectionProps} from './loaded.js'

type SessionPage = Awaited<ReturnType<ConcivClient['sessions']['list']>>
type SessionRow = SessionPage['sessions'][number]

function sessionColumns(ui: InternalUi): InternalDataTableColumn<SessionRow>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      accessorFn: (session) => session.title,
      cell: (context) => (
        <span class="flex gap-1.5 min-w-0 items-center">
          <Show when={context.row.original.running}>
            <ui.StatusDot tone="running" />
            <span class="sr-only">Running: </span>
          </Show>
          <span class="min-w-0 truncate">{context.row.original.title}</span>
        </span>
      ),
    },
    {id: 'harness', header: 'Harness', size: 96, accessorFn: (session) => session.harnessKind},
    {
      id: 'model',
      header: 'Model',
      size: 144,
      accessorFn: (session) => session.model ?? '',
      cell: (context) => <span class="font-chat-mono">{context.row.original.model ?? ''}</span>,
    },
    {
      id: 'lastRun',
      header: 'Last run',
      size: 104,
      accessorFn: (session) => session.lastRunAt ?? 0,
      cell: (context) => (
        <Show when={context.row.original.lastRunAt}>
          {(lastRunAt) => <ui.RelativeTime value={new Date(lastRunAt())} />}
        </Show>
      ),
    },
    {
      id: 'tokens',
      header: 'Tokens',
      size: 144,
      accessorFn: (session) => (session.usage?.inputTokens ?? 0) + (session.usage?.outputTokens ?? 0),
      cell: (context) => <span class="tabular-nums">{formatTokens(context.row.original.usage)}</span>,
    },
    {
      id: 'cost',
      header: 'Cost',
      size: 88,
      accessorFn: (session) => session.usage?.totalCostUsd ?? 0,
      cell: (context) => <span class="tabular-nums">{formatCost(context.row.original.usage?.totalCostUsd)}</span>,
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
              <props.ui.DataTable
                label="Sessions"
                dense
                rows={sessions()}
                columns={columns()}
                getRowId={(session) => session.id}
                more={pages.hasNextPage}
                onReachMore={() => (pages.isFetchingNextPage ? undefined : pages.fetchNextPage())}
              />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
