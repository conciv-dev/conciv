import {createMemo, For, Show, type JSX} from 'solid-js'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatCost, formatTokens} from './format.js'
import {Empty, LIST, Loaded, LoadMore, META, ROW, type SectionProps} from './loaded.js'

type SessionPage = Awaited<ReturnType<ConcivClient['sessions']['list']>>
type SessionRow = SessionPage['sessions'][number]

function SessionEntry(props: {ui: InternalUi; session: SessionRow}): JSX.Element {
  return (
    <li class={ROW}>
      <div class="text-chat-sm flex gap-2 min-w-0 items-center">
        <Show when={props.session.running}>
          <props.ui.StatusDot tone="running" />
          <span class="sr-only">Running: </span>
        </Show>
        <span class="text-chat-text font-medium min-w-0 truncate">{props.session.title}</span>
        <span class="text-chat-xs text-chat-text-3 ms-auto shrink-0">
          <Show when={props.session.lastRunAt} fallback="No runs yet">
            {(lastRunAt) => <props.ui.RelativeTime value={new Date(lastRunAt())} />}
          </Show>
        </span>
      </div>
      <div class={META}>
        <span>{props.session.harnessKind}</span>
        <span class="font-chat-mono">{props.session.model ?? 'Default model'}</span>
        <span class="tabular-nums">{formatTokens(props.session.usage)}</span>
        <span class="tabular-nums">{formatCost(props.session.usage?.totalCostUsd)}</span>
      </div>
    </li>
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
    <Loaded ui={props.ui} what="sessions" data={pages.data} error={pages.error} onRetry={() => void pages.refetch()}>
      {(data) => {
        const sessions = createMemo(() => data().pages.flatMap((page) => page.sessions))
        return (
          <Show when={sessions().length > 0} fallback={<Empty>No sessions yet.</Empty>}>
            <ul aria-label="Sessions" class={LIST}>
              <For each={sessions()}>{(session) => <SessionEntry ui={props.ui} session={session} />}</For>
            </ul>
            <LoadMore
              ui={props.ui}
              more={pages.hasNextPage}
              busy={pages.isFetchingNextPage}
              onLoad={() => void pages.fetchNextPage()}
            />
          </Show>
        )
      }}
    </Loaded>
  )
}
