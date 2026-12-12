import {getRouteApi, linkOptions, useCanGoBack, useMatch, useMatchRoute, useRouter} from '@tanstack/solid-router'
import {useQuery} from '@conciv/client'
import {Button, ButtonLabel, Popover, Tooltip, buttonClass} from '@conciv/ui-kit-system'
import SlidersHorizontal from 'lucide-solid/icons/sliders-horizontal'
import MessagesSquare from 'lucide-solid/icons/messages-square'
import ArrowLeft from 'lucide-solid/icons/arrow-left'
import Plus from 'lucide-solid/icons/plus'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import PanelsTopLeft from 'lucide-solid/icons/panels-top-left'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import {Show, Suspense, createEffect, createMemo, createUniqueId, on, onCleanup, type JSX} from 'solid-js'
import {AddressBar} from './address-bar.js'
import {SESSION_UNAVAILABLE, useCoreTitlebarItems} from './core-titlebar-items.js'
import {TitlebarItem} from '@conciv/frontend-plugin-api'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import type {StatusBarView} from '../pane/status-bar.js'
import {useAnnounce, useAppData, useSettings} from '../app/context.js'
import {usePane} from '../app/pane-context.js'
import {SessionSelector} from '../composer/session-selector.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {ContextSummary} from '../pane/context-tracker.js'
import {SessionPillPending, UsagePending} from './pending.js'
import {useNotices} from './notice-context.js'
import {usePopOut} from './pop-out.js'
import {Link} from '../lib/link.js'
import {useSettingsExitLink, useSettingsReturnView} from '../lib/view-link.js'
import {useStartSession} from '../app/start-session.js'
import {PositionMenu} from './panel/position-menu.js'
import type {PanelPlace} from './panel/place.js'
import {TitleBar, useTitleBar} from './title-bar/title-bar.js'
import {SiteCard} from './title-bar/site-card.js'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

const BAR_MOVABLE = 'touch-none cursor-grab active:cursor-grabbing'
const LIGHTS = 'flex items-center gap-2'
const LIGHT =
  'relative before:content-empty before:absolute before:-inset-1.25 !size-3.5 shrink-0 !p-0 border-0 !rounded-chat-pill cursor-pointer focus-ring trans-color-bg hover:opacity-80'
const ROW_BUTTON = 'titlebar-button'
const ROW_ICON = 'icon-line block'
const PRESSED = 'aria-expanded:bg-active aria-expanded:color-base'
const POP_OUT_LIGHT = buttonClass({variant: 'ghost', size: 'icon-custom', class: `${LIGHT} !bg-warning`})
const OPTIONS_BUTTON = `focus-ring rounded-chat-surface-md titlebar-button ${PRESSED}`
const CURRENT = 'aria-current:bg-active aria-current:color-base'
const RAIL_MENU_CONTENT = 'p-2 w-72 optical-inset-1.25 cursor-auto'
const RAIL_MENU_CONTENT_STYLE = {
  background: 'var(--chat-canvas)',
  'border-color': 'var(--chat-border)',
  'border-radius': 'var(--chat-radius-md)',
}
const RAIL_MENU_LABEL =
  'font-chat-mono text-chat-micro leading-inherit uppercase tracking-widest color-faint block px-optical-inset py-0.5'
const RAIL_MENU_SEPARATOR = 'w-full border-base'
const RAIL_MENU_ROW =
  '!justify-start !pad-optical-2.25 rounded-chat-sm text-chat-base leading-inherit color-muted w-full text-start focus-ring trans-color-bg hover:bg-hover hover:color-base disabled:opacity-40 disabled:cursor-default'
const SESSIONS_HOLD = 'sessions'

const POP_OUT_LOST_KEY = 'pop-out-lost'

function SettingsRow(props: {sessionId: string}): JSX.Element {
  const exit = useSettingsExitLink()
  const fromView = useSettingsReturnView()
  const link = () =>
    exit() ??
    linkOptions({
      to: '/panel/$sessionId/settings',
      params: {sessionId: props.sessionId},
      search: {from: fromView()},
    })
  return (
    <Popover.Context>
      {(popover) => (
        <SiteCard.Row
          asChild={(rowProps) => (
            <Link
              {...link()}
              {...rowProps({
                class: CURRENT,
                'aria-current': exit() === undefined ? undefined : 'page',
                onClick: () => popover().setOpen(false),
              })}
            >
              <SlidersHorizontal strokeWidth={1.75} aria-hidden="true" />
              Settings
            </Link>
          )}
        />
      )}
    </Popover.Context>
  )
}

function PositionRow(props: {place: PanelPlace}): JSX.Element {
  return (
    <Popover.Context>
      {(popover) => (
        <PositionMenu
          place={props.place}
          onValueChange={() => popover().setOpen(false)}
          asChild={(menuProps) => (
            <SiteCard.Row
              asChild={(rowProps) => (
                <button type="button" {...rowProps(menuProps())}>
                  <PanelsTopLeft strokeWidth={1.75} aria-hidden="true" />
                  Panel position
                </button>
              )}
            />
          )}
        />
      )}
    </Popover.Context>
  )
}

function TrafficLights(props: {popOut: ReturnType<typeof usePopOut>}): JSX.Element {
  const panelChrome = usePanelChrome()
  const settings = useSettings()
  return (
    <TitleBar.Fade
      asChild={(fadeProps) => (
        <span {...fadeProps({class: LIGHTS})}>
          <Show
            when={settings.surface !== 'dock'}
            fallback={<span class={`${LIGHT} !bg-error opacity-40`} aria-hidden="true" />}
          >
            <Tooltip.Root positioning={{placement: 'bottom'}}>
              <Tooltip.Trigger
                onClick={() => panelChrome.close()}
                asChild={(triggerProps) => (
                  <Button
                    {...triggerProps()}
                    variant="ghost"
                    size="icon-custom"
                    class={`${LIGHT} !bg-error`}
                    aria-label="Close chat"
                  />
                )}
              />
              <Tooltip.Content>Close chat</Tooltip.Content>
            </Tooltip.Root>
          </Show>
          <PopOutLight popOut={props.popOut} />
        </span>
      )}
    />
  )
}

function PopOutLight(props: {popOut: ReturnType<typeof usePopOut>}): JSX.Element {
  return (
    <Tooltip.Root positioning={{placement: 'bottom'}}>
      <Tooltip.Trigger
        class={POP_OUT_LIGHT}
        aria-label="Pop out"
        asChild={(triggerProps) => <Link {...props.popOut.link()} {...triggerProps({onClick: props.popOut.click})} />}
      />
      <Tooltip.Content>Pop out</Tooltip.Content>
    </Tooltip.Root>
  )
}

function BackButton(props: {ref: (element: HTMLButtonElement) => void}): JSX.Element {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  return (
    <TitleBar.Fade
      asChild={(fadeProps) => (
        <Tooltip.Root positioning={{placement: 'bottom'}}>
          <Tooltip.Trigger
            {...fadeProps({class: ROW_BUTTON})}
            onClick={() => router.history.back()}
            asChild={(triggerProps) => (
              <Button
                {...triggerProps()}
                ref={props.ref}
                variant="ghost"
                size="icon-custom"
                aria-label="Back"
                disabled={!canGoBack()}
              >
                <ArrowLeft class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            )}
          />
          <Tooltip.Content>Back</Tooltip.Content>
        </Tooltip.Root>
      )}
    />
  )
}

function HoldForSessions(): JSX.Element {
  const titleBar = useTitleBar()
  titleBar?.().hold(SESSIONS_HOLD)
  onCleanup(() => titleBar?.().release(SESSIONS_HOLD))
  return <></>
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

export function SessionHeader(props: {views: readonly StatusBarView[]}): JSX.Element {
  const params = sessionRoute.useParams()
  const appData = useAppData()
  const router = useRouter()
  const pane = usePane()
  const announce = useAnnounce()
  const sessionMenu = useSessionMenu(() => params().sessionId)
  const startSession = useStartSession()
  const pluginHost = usePluginHost()
  const coreItems = useCoreTitlebarItems()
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
  const sessionName = () => {
    if (session.isError) return SESSION_UNAVAILABLE
    if (session.isPending) return 'Session'
    return row()?.title || 'New session'
  }
  const sessionDescription = () =>
    pane.isRefreshing() ? `${sessionName()}, refreshing the conversation` : sessionName()
  const sessionDescriptionId = createUniqueId()
  const optionsId = createUniqueId()
  let backButton: HTMLButtonElement | null = null

  const panelChrome = usePanelChrome()
  const working = () => pane.chat().runInProgress()
  const reload = () => {
    if (chatShown()) return pane.refresh()
    void router.invalidate()
  }

  return (
    <TitleBar.Bar
      class={panelChrome.place.movable() ? BAR_MOVABLE : ''}
      {...(panelChrome.place.movable() ? panelChrome.place.api().getDragHandleProps({from: 'header'}) : {})}
    >
      <TitleBar.Start>
        <TrafficLights popOut={popOut} />
        <BackButton
          ref={(element) => {
            backButton = element
          }}
        />
      </TitleBar.Start>
      <TitleBar.Center>
        <AddressBar
          sessionId={params().sessionId}
          views={props.views}
          working={working()}
          status={[...coreItems(), ...pluginHost.items(TitlebarItem).map((item) => item.value)]}
          onReload={reload}
          onStop={() => void pane.chat().stop()}
        >
          <SettingsRow sessionId={params().sessionId} />
          <Show when={panelChrome.place.positionable()}>
            <PositionRow place={panelChrome.place} />
          </Show>
        </AddressBar>
      </TitleBar.Center>
      <TitleBar.End>
        <TitleBar.Fade
          asChild={(fadeProps) => (
            <Tooltip.Root positioning={{placement: 'bottom'}}>
              <Tooltip.Trigger
                {...fadeProps({class: ROW_BUTTON})}
                onClick={() => void newSession()}
                asChild={(triggerProps) => (
                  <Button {...triggerProps()} variant="ghost" size="icon-custom" aria-label="New session">
                    <Plus class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                )}
              />
              <Tooltip.Content>New session</Tooltip.Content>
            </Tooltip.Root>
          )}
        />
        <Popover.Root
          ids={{trigger: optionsId}}
          positioning={{placement: 'bottom-end'}}
          open={sessionMenu.open()}
          onOpenChange={(details) => sessionMenu.setOpen(details.open)}
          persistentElements={[() => backButton]}
        >
          <Show when={sessionMenu.open()}>
            <HoldForSessions />
          </Show>
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root ids={{trigger: optionsId}} positioning={{placement: 'bottom'}}>
                <Tooltip.Trigger
                  class={OPTIONS_BUTTON}
                  aria-label="Session options"
                  asChild={(triggerProps) => (
                    <Popover.Trigger
                      asChild={(popoverProps) => (
                        <Button
                          {...triggerProps(popoverProps(fadeProps({})))}
                          variant="ghost"
                          size="none"
                          aria-describedby={sessionDescriptionId}
                          aria-busy={pane.isRefreshing()}
                        >
                          <MessagesSquare class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                        </Button>
                      )}
                    />
                  )}
                />
                <Tooltip.Content>Session options</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
          <span id={sessionDescriptionId} hidden>
            {sessionDescription()}
          </span>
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
      </TitleBar.End>
    </TitleBar.Bar>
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
