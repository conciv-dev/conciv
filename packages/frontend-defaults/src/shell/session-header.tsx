import {
  getRouteApi,
  linkOptions,
  useCanGoBack,
  useLocation,
  useMatch,
  useMatchRoute,
  useRouter,
} from '@tanstack/solid-router'
import {useMutation, useQuery} from '@conciv/client'
import {
  Button,
  ButtonLabel,
  Editable,
  Popover,
  TooltipIconButton,
  TooltipIconButtonSlot,
  TruncatedText,
  buttonClass,
} from '@conciv/ui-kit-system'
import X from 'lucide-solid/icons/x'
import Settings from 'lucide-solid/icons/settings'
import Pencil from 'lucide-solid/icons/pencil'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import {Show, Suspense, createEffect, createMemo, createUniqueId, on, onCleanup, type JSX} from 'solid-js'
import {useAnnounce, useAppData, useSettings} from '../app/context.js'
import {usePane} from '../app/pane-context.js'
import {SessionSelector} from '../composer/session-selector.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {ContextSummary} from '../pane/context-tracker.js'
import {PaneAlert} from '../pane/pane-alert.js'
import {SessionPillPending, UsagePending} from './pending.js'
import {useNotices} from './notice-context.js'
import {usePopOut} from './pop-out.js'
import {Link} from '../lib/link.js'
import {useSettingsExitLink} from '../lib/view-link.js'
import {useStartSession} from '../app/start-session.js'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

const RAIL = 'flex shrink-0 items-center gap-2.5 pe-3 ps-chat-inset py-2 border-be border-chat-line-soft'
const RAIL_LEFT = 'flex flex-1 flex-col justify-center min-w-0 gap-0.5'
const RAIL_MICROLABEL =
  'block text-cap-box font-chat-mono text-chat-micro leading-inherit uppercase tracking-chat-caps text-chat-microlabel whitespace-nowrap'
const RAIL_SEPARATOR = 'chat-rail-context-full text-chat-separator px-1.25'
const RAIL_TITLE_ROW =
  'group flex items-center gap-1 min-w-0 font-chat-display text-chat-body leading-inherit font-semibold tracking-chat-tight text-chat-text-hi'
const RAIL_TITLE = 'min-w-0 truncate text-cap-box'
const RAIL_TITLE_LINE = 'flex items-center gap-2 min-w-0'
const ROW_FAILED = 'Couldn’t load this session'
const ROW_FAILED_LABEL = 'This session could not be loaded'
const RAIL_TITLE_TRIGGER =
  'respect-hidden !justify-start gap-1.5 min-w-0 p-0 text-start inherit-font tracking-inherit text-inherit rounded-chat-sm focus-ring aria-busy:cursor-progress'
const RAIL_TITLE_RENAME =
  'size-7 shrink-0 respect-hidden opacity-0 transition-opacity duration-120 ease-chat motion-reduce:transition-none group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100'
const GHOST =
  'bg-transparent border border-transparent text-chat-text-2 cursor-pointer inline-flex items-center justify-center size-7 rounded-chat-sm trans-chip hover:bg-chat-fill hover:border-chat-line-soft hover:text-chat-text'
const CURRENT = 'aria-current:bg-chat-fill aria-current:border-chat-line-soft aria-current:text-chat-text-hi'
const RAIL_MENU_CONTENT = 'p-2 w-72 optical-inset-1.25'
const RAIL_MENU_CONTENT_STYLE = {
  background: 'var(--chat-bg)',
  'border-color': 'var(--chat-line)',
  'border-radius': 'var(--chat-radius-md)',
}
const RAIL_MENU_LABEL =
  'font-chat-mono text-chat-micro leading-inherit uppercase tracking-widest text-chat-microlabel block px-optical-inset py-0.5'
const RAIL_MENU_SEPARATOR = 'w-full border-chat-line-soft'
const RAIL_MENU_ROW =
  '!justify-start !pad-optical-2.25 rounded-chat-sm text-chat-base leading-inherit text-chat-text-2 w-full text-start focus-ring trans-color-bg hover:bg-chat-fill hover:text-chat-text-hi disabled:opacity-40 disabled:cursor-default'

const POP_OUT_LOST_KEY = 'pop-out-lost'
function SessionTitle(props: {
  sessionId: string
  savedTitle: string | undefined
  loading: boolean
  failed: boolean
  refreshing: boolean
}): JSX.Element {
  const appData = useAppData()
  const announce = useAnnounce()
  const rename = useMutation(() =>
    appData.utils.sessions.rename.mutationOptions({
      onSuccess: (result) => announce(`Renamed to ${result.title}`),
      onError: () => announce('Rename failed', true),
      onSettled: (_result, _error, input) => appData.invalidateSession(input.sessionId),
    }),
  )
  const title = () => {
    if (rename.isPending && rename.variables?.sessionId === props.sessionId) return rename.variables.title
    if (props.loading) return ''
    if (props.failed) return 'Session'
    return props.savedTitle || 'New session'
  }
  const name = () => (props.failed ? ROW_FAILED_LABEL : title() || 'Session')
  const description = () => (props.refreshing ? `${name()}, refreshing the conversation` : name())
  const descriptionId = createUniqueId()
  const commit = (value: string) => {
    const next = value.trim()
    if (!next || next === title()) return
    rename.mutate({sessionId: props.sessionId, title: next})
  }
  return (
    <Editable.Root
      class={props.failed ? RAIL_TITLE_ROW : `${RAIL_TITLE_ROW} flex-1`}
      activationMode="none"
      translations={{edit: 'Rename session', input: 'Session title'}}
      onValueCommit={(details) => commit(details.value)}
    >
      <Editable.Context>
        {(titleEditor) => (
          <>
            <Editable.Area class={titleEditor().editing ? 'flex-1' : undefined}>
              <Editable.Input />
              <Popover.Trigger
                asChild={(triggerProps) => (
                  <Button
                    {...triggerProps()}
                    variant="plain"
                    size="none"
                    class={RAIL_TITLE_TRIGGER}
                    hidden={titleEditor().editing}
                    aria-label="Session options"
                    aria-describedby={descriptionId}
                    aria-busy={props.refreshing || rename.isPending}
                  >
                    <TruncatedText class={RAIL_TITLE} text={title()} side="bottom" />
                    <Show when={props.refreshing}>
                      <RefreshCw
                        class="size-3.5 block shrink-0 text-chat-text-2 origin-center anim-tool-spin"
                        aria-hidden="true"
                      />
                    </Show>
                  </Button>
                )}
              />
              <span id={descriptionId} hidden>
                {description()}
              </span>
            </Editable.Area>
            <TooltipIconButtonSlot tooltip="Rename session" class={RAIL_TITLE_RENAME} side="bottom">
              {(buttonProps) => (
                <Editable.EditTrigger
                  asChild={(triggerProps) => (
                    <button {...buttonProps()} {...triggerProps({onClick: () => titleEditor().setValue(title())})}>
                      <Pencil class="size-3.5 block" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                />
              )}
            </TooltipIconButtonSlot>
          </>
        )}
      </Editable.Context>
    </Editable.Root>
  )
}

function SettingsToggle(props: {sessionId: string}): JSX.Element {
  const exit = useSettingsExitLink()
  const router = useRouter()
  const pathname = useLocation({select: (location) => location.pathname})
  const fromView = createMemo(
    () =>
      router
        .matchRoutes(pathname())
        .flatMap((match) => (match.routeId === '/panel/_authed/$sessionId/$view' ? [match.params.view] : []))[0] ??
      'chat',
  )
  const link = () =>
    exit() ??
    linkOptions({
      to: '/panel/$sessionId/settings',
      params: {sessionId: props.sessionId},
      search: {from: fromView()},
    })
  return (
    <TooltipIconButtonSlot tooltip="Settings" side="bottom" class={`${GHOST} ${CURRENT}`}>
      {(buttonProps) => (
        <Link
          {...link()}
          class={buttonProps().class}
          aria-label={buttonProps()['aria-label']}
          aria-describedby={buttonProps()['aria-describedby']}
          aria-current={exit() === undefined ? undefined : 'page'}
        >
          <Settings class="size-3.5 block" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      )}
    </TooltipIconButtonSlot>
  )
}

function CloseChatButton(): JSX.Element {
  const panelChrome = usePanelChrome()
  const settings = useSettings()
  return (
    <Show when={settings.surface !== 'dock'}>
      <TooltipIconButton tooltip="Close chat" class={GHOST} onClick={() => panelChrome.close()}>
        <X class="size-3.5 block" strokeWidth={1.75} aria-hidden="true" />
      </TooltipIconButton>
    </Show>
  )
}

function showPopOutLost(lostSession: () => string | undefined, popOut: ReturnType<typeof usePopOut>): void {
  const notices = useNotices()
  const lost = createMemo(lostSession)
  onCleanup(() => notices.remove(POP_OUT_LOST_KEY))
  createEffect(
    on(lost, (sessionId) => {
      if (sessionId === undefined) {
        notices.remove(POP_OUT_LOST_KEY)
        return
      }
      notices.notify('The pop-out window could not be reopened.', {
        key: POP_OUT_LOST_KEY,
        linkAction: {label: 'Pop out again', link: popOut.link(), onClick: popOut.click},
      })
    }),
  )
}

export function SessionHeader(): JSX.Element {
  const params = sessionRoute.useParams()
  const appData = useAppData()
  const pane = usePane()
  const announce = useAnnounce()
  const sessionMenu = useSessionMenu(() => params().sessionId)
  const startSession = useStartSession()
  const newSession = () =>
    startSession()
      .then(({sessionId}) => sessionMenu.activate(sessionId))
      .then(() => announce('Started a new session'))
      .catch(() => undefined)
  const search = sessionRoute.useSearch()
  const chatShown = useMatch({from: '/panel/_authed/$sessionId/_chat', shouldThrow: false, select: () => true})
  const popOut = usePopOut(() => params().sessionId)
  showPopOutLost(() => (search().popOut === 'lost' ? params().sessionId : undefined), popOut)

  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: params().sessionId}}))
  const row = () => (session.isPending ? undefined : session.data)
  const usage = () => row()?.usage ?? null
  const taskContext = () => {
    const kind = pane.status().kind
    if (kind === 'unstarted') return undefined
    return kind === 'done' || kind === 'stopped' ? 'LAST' : 'ACTIVE'
  }

  return (
    <header class={RAIL}>
      <Popover.Root
        positioning={{placement: 'bottom-start'}}
        open={sessionMenu.open()}
        onOpenChange={(details) => sessionMenu.setOpen(details.open)}
      >
        <div class={RAIL_LEFT}>
          <span class={RAIL_MICROLABEL}>
            <Show when={taskContext()} fallback="CONCIV">
              {(context) => (
                <>
                  <span class="chat-rail-context-full">
                    CONCIV <span class={RAIL_SEPARATOR}>/</span> {context()} TASK
                  </span>
                  <span class="chat-rail-context-narrow">{context()}</span>
                </>
              )}
            </Show>
          </span>
          <div class={RAIL_TITLE_LINE}>
            <SessionTitle
              sessionId={params().sessionId}
              savedTitle={row()?.title}
              loading={session.isPending}
              failed={session.isError}
              refreshing={pane.isRefreshing()}
            />
            <Show when={session.isError}>
              <PaneAlert message={ROW_FAILED} busy={session.isFetching} onRetry={() => void session.refetch()} />
            </Show>
          </div>
        </div>
        <Popover.Positioner>
          <Popover.Content aria-label="Session options" class={RAIL_MENU_CONTENT} style={RAIL_MENU_CONTENT_STYLE}>
            <div>
              <span class={RAIL_MENU_LABEL}>
                <span class="block text-cap-box">Session</span>
              </span>
              <Suspense fallback={<SessionPillPending />}>
                <SessionSelector
                  activeId={() => params().sessionId}
                  onActivate={sessionMenu.activate}
                  onNewSession={() => void newSession()}
                />
              </Suspense>
              <div class="py-0.5">
                <hr class={RAIL_MENU_SEPARATOR} />
              </div>
              <span class={RAIL_MENU_LABEL}>
                <span class="block text-cap-box">Context</span>
              </span>
              <Suspense fallback={<UsagePending />}>
                <ContextSummary usage={usage()} />
              </Suspense>
              <div class="py-0.5">
                <hr class={RAIL_MENU_SEPARATOR} />
              </div>
              <Show when={chatShown()}>
                <Popover.CloseTrigger
                  asChild={(closeProps) => (
                    <Button
                      {...closeProps({
                        'aria-label': 'Refresh the conversation',
                        onClick: () => pane.refresh(),
                      })}
                      variant="plain"
                      size="none"
                      class={RAIL_MENU_ROW}
                      disabled={pane.chat().runInProgress() || pane.isRefreshing()}
                    >
                      <RefreshCw class="icon-line block shrink-0" aria-hidden="true" />
                      Refresh the conversation
                    </Button>
                  )}
                />
              </Show>
              <Link
                {...popOut.link()}
                class={buttonClass({variant: 'plain', size: 'none', class: RAIL_MENU_ROW})}
                onClick={popOut.click}
              >
                <PictureInPicture2 class="icon-line block shrink-0" aria-hidden="true" />
                <ButtonLabel>Pop out to a window</ButtonLabel>
              </Link>
            </div>
          </Popover.Content>
        </Popover.Positioner>
      </Popover.Root>
      <SettingsToggle sessionId={params().sessionId} />
      <CloseChatButton />
    </header>
  )
}

function useSessionMenu(sessionId: () => string): {
  open: () => boolean
  setOpen: (open: boolean) => void
  activate: (id: string) => Promise<void>
} {
  const router = useRouter()
  const matchRoute = useMatchRoute()
  const canGoBack = useCanGoBack()
  const view = useMatch({
    from: '/panel/_authed/$sessionId/$view',
    shouldThrow: false,
    select: (match) => match.params.view,
  })
  const chatOptionsMatch = matchRoute({to: '/panel/$sessionId/options', includeSearch: false})
  const viewOptionsMatch = matchRoute({to: '/panel/$sessionId/$view/options', includeSearch: false})
  const open = () => [chatOptionsMatch(), viewOptionsMatch()].some(Boolean)
  const openedInApp = () => open() && canGoBack() && router.state.location.state.sessionMenuOpened === true
  const show = () => {
    const activeView = view()
    if (activeView === undefined) {
      void router.navigate({
        to: '/panel/$sessionId/options',
        params: {sessionId: sessionId()},
        search: true,
        state: {sessionMenuOpened: true},
      })
      return
    }
    void router.navigate({
      to: '/panel/$sessionId/$view/options',
      params: {sessionId: sessionId(), view: activeView},
      search: true,
      state: {sessionMenuOpened: true},
    })
  }
  const hide = () => {
    if (openedInApp()) return router.history.back()
    const activeView = view()
    if (activeView === undefined) {
      void router.navigate({to: '/panel/$sessionId', params: {sessionId: sessionId()}, search: true})
      return
    }
    void router.navigate({
      to: '/panel/$sessionId/$view',
      params: {sessionId: sessionId(), view: activeView},
      search: true,
    })
  }
  const setOpen = (next: boolean) => {
    if (next === open()) return
    if (next) return show()
    hide()
  }
  const activate = async (id: string) => {
    if (id === sessionId() && open()) return hide()
    await router.navigate({to: '/panel/$sessionId', params: {sessionId: id}})
  }
  return {open, setOpen, activate}
}
