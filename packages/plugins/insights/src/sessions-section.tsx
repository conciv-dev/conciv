import {createMemo, Show, useTransition, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {useLiveQuery} from '@tanstack/solid-db'
import {useQueryClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {sessionOptions} from './details-deps.js'
import {DetailsDrawer, openDetails} from './details-drawer.js'
import {formatCost, formatCount} from './format.js'
import {ListArea, Loaded, NoRows, SECTION, type SectionProps} from './loaded.js'
import type {SessionRow} from './rpc.js'
import {Table, type Column} from './table.js'
import type {Target} from './view-state.js'

const PAGE = 30

function Blank(): JSX.Element {
  return (
    <span class="text-chat-text-3">
      <span aria-hidden="true">–</span>
      <span class="sr-only">None</span>
    </span>
  )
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
          <span class="min-w-0 truncate">{session.title ?? 'Untitled session'}</span>
        </span>
      ),
    },
    {
      id: 'lastRun',
      header: 'Last run',
      width: 96,
      cell: (session) => (
        <Show when={session.lastRunAt} fallback={<Blank />}>
          {(lastRunAt) => <ui.RelativeTime value={new Date(lastRunAt())} />}
        </Show>
      ),
    },
    {
      id: 'runs',
      header: 'Runs',
      width: 64,
      cell: (session) => (
        <Show when={session.runs > 0} fallback={<Blank />}>
          <span class="tabular-nums">{formatCount(session.runs)}</span>
        </Show>
      ),
    },
    {
      id: 'cost',
      header: 'Cost',
      width: 72,
      cell: (session) => (
        <Show when={session.cost > 0} fallback={<Blank />}>
          <span class="tabular-nums">{formatCost(session.cost)}</span>
        </Show>
      ),
    },
  ]
}

function sessionTargets(sessions: readonly SessionRow[]): Target[] {
  return sessions.map((session) => ({kind: 'session', id: session.id}))
}

function SessionsList(props: SectionProps & {shown: number; onMore: () => void; loadingMore: boolean}): JSX.Element {
  const columns = createMemo(() => sessionColumns(props.ui))
  const queryClient = useQueryClient()
  const loaded = useLiveQuery((q) =>
    q
      .from({session: props.data.sessions(props.host.current())})
      .orderBy(({session}) => session.updated, 'desc')
      .orderBy(({session}) => session.id, 'desc')
      .limit(props.shown + 1),
  )
  const sessions = createMemo(() => loaded().slice(0, props.shown))
  return (
    <Show
      when={sessions().length > 0}
      fallback={
        <NoRows
          ui={props.ui}
          what="sessions"
          icon="message-square"
          range={undefined}
          fills="Sessions appear here once they run the agent."
          filters={[]}
          onClear={() => undefined}
        />
      }
    >
      <Table
        ui={props.ui}
        label="Sessions"
        rows={sessions()}
        readKey={(session) => session.id}
        columns={columns()}
        more={loaded().length > props.shown}
        onMore={props.onMore}
        loadingMore={props.loadingMore}
        onRowClick={(session) => {
          const open = () =>
            openDetails(props.view, 'sessions', {kind: 'session', id: session.id}, sessionTargets(sessions()))
          void queryClient.ensureQueryData(sessionOptions(props.rpc, session.id)).then(open, open)
        }}
        rowHint="Opens the session details"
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
      <ListArea>
        <Loaded ui={props.ui} what="sessions">
          <SessionsList {...props} shown={paging.shown} onMore={showMore} loadingMore={pending()} />
        </Loaded>
        <DetailsDrawer deps={props} section="sessions" />
      </ListArea>
    </div>
  )
}
