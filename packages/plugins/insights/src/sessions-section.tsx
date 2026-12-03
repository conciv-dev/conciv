import {createMemo, Show, type JSX} from 'solid-js'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatCost, formatTokens} from './format.js'
import {Empty, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'

const ROW_SIZE = 58

type SessionPage = Awaited<ReturnType<ConcivClient['sessions']['list']>>
type SessionRow = SessionPage['sessions'][number]

function SessionEntry(props: {ui: InternalUi; session: SessionRow}): JSX.Element {
  return (
    <props.ui.SettingsRow
      title={
        <>
          <Show when={props.session.running}>
            <props.ui.StatusDot tone="running" />
            <span class="sr-only">Running: </span>
          </Show>
          <span class="min-w-0 truncate">{props.session.title}</span>
        </>
      }
      description={
        <Parts
          values={[
            props.session.harnessKind,
            props.session.model ?? '',
            formatTokens(props.session.usage),
            formatCost(props.session.usage?.totalCostUsd),
          ]}
        />
      }
    >
      <Show when={props.session.lastRunAt}>
        {(lastRunAt) => (
          <span class="text-chat-xs text-chat-text-3 shrink-0">
            <props.ui.RelativeTime value={new Date(lastRunAt())} />
          </span>
        )}
      </Show>
    </props.ui.SettingsRow>
  )
}

export function SessionsSection(props: SectionProps): JSX.Element {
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
              <props.ui.VirtualList
                label="Sessions"
                rows={sessions()}
                readKey={(session) => session.id}
                readSize={() => ROW_SIZE}
                more={pages.hasNextPage}
                onReachMore={() => (pages.isFetchingNextPage ? undefined : pages.fetchNextPage())}
              >
                {(session) => <SessionEntry ui={props.ui} session={session} />}
              </props.ui.VirtualList>
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
