import {Link} from '../lib/link.js'
import {usePopOut} from './pop-out.js'
import {usePanel} from '../lib/panel.js'
import Plus from 'lucide-solid/icons/plus'
import {AddressBar} from './address-bar.js'
import {usePlacement} from './placement.js'
import type {Placement} from './placement.js'
import {usePane} from '../app/pane-context.js'
import type {SessionMeta} from '@conciv/protocol'
import {SiteCard} from './title-bar/site-card.js'
import {useWidgetAddress} from '../lib/navigate.js'
import ArrowLeft from 'lucide-solid/icons/arrow-left'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import {PositionMenu} from './panel/position-menu.js'
import {TitlebarItem} from '@conciv/frontend-plugin-api'
import type {StatusBarView} from '../pane/status-bar.js'
import {useSettings} from '../app/preferences-provider.js'
import {useAnnounce, useNotices} from './notice-context.js'
import {useCoreTitlebarItems} from './core-titlebar-items.js'
import {SessionPillPending, UsagePending} from './pending.js'
import PanelsTopLeft from 'lucide-solid/icons/panels-top-left'
import {TitleBar, useTitleBar} from './title-bar/title-bar.js'
import MessagesSquare from 'lucide-solid/icons/messages-square'
import {SessionSelector} from '../composer/session-selector.js'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import SlidersHorizontal from 'lucide-solid/icons/sliders-horizontal'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import {ContextSummary, hasContextUsage} from '../pane/context-tracker.js'
import {useSettingsExitLink, useSettingsReturnView} from '../lib/view-link.js'
import {TITLEBAR_BAR_ICON, TITLEBAR_BUTTON} from './title-bar/title-bar-classes.js'
import {Button, buttonClass, ButtonLabel, cn, Popover, Tooltip} from '@conciv/ui-kit-system'
import {createEffect, createMemo, createUniqueId, type JSX, on, onCleanup, Show, Suspense} from 'solid-js'
import {getRouteApi, linkOptions, useCanGoBack, useMatch, useMatchRoute, useRouter} from '@tanstack/solid-router'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

const BAR_MOVABLE = 'touch-none cursor-grab active:cursor-grabbing'
const LIGHTS = 'flex items-center gap-2'
const LIGHT =
  'relative before:content-empty before:absolute before:-inset-1 size-3.5 shrink-0 p-0 rounded-pill cursor-pointer focus-ring hover:opacity-80'
const ROW_BUTTON = `focus-ring rounded-lg ${TITLEBAR_BUTTON}`
const BAR_ACTION = `focus-ring rounded-lg ${TITLEBAR_BAR_ICON} shrink-0`
const ROW_ICON = 'block'
const PRESSED = 'aria-expanded:bg-active aria-expanded:color-base'
const POP_OUT_LIGHT = `${LIGHT} trans-press press-scale bg-warning`
const OPTIONS_BUTTON = `${ROW_BUTTON} ${PRESSED}`
const CURRENT = 'aria-current:bg-active aria-current:color-base'
const RAIL_MENU_CONTENT = 'p-2 w-2xs optical-inset-1.25 cursor-auto'
const RAIL_MENU_CONTENT_STYLE = {
  background: 'var(--chat-canvas)',
  'border-color': 'var(--chat-border)',
  'border-radius': 'var(--radius-sm)',
}
const RAIL_MENU_LABEL =
  'font-mono text-xs leading-inherit uppercase tracking-widest color-faint block px-optical-inset py-0.5'
const RAIL_MENU_SEPARATOR = 'w-full border-base'
const RAIL_MENU_ROW =
  'justify-start pad-optical-2.25 gap-[var(--optical-px)] rounded-sm text-sm leading-inherit color-muted w-full text-start focus-ring trans-color-bg hover:bg-hover hover:color-base'
const SESSIONS_HOLD = 'sessions'

const POP_OUT_LOST_KEY = 'pop-out-lost'

const NEW_SESSION_LINK = linkOptions({to: '/panel'})

function useSettingsLink(sessionId: () => string) {
  const exit = useSettingsExitLink()
  const fromView = useSettingsReturnView()
  return () =>
    exit() ??
    linkOptions({
      to: '/panel/$sessionId/settings',
      params: {sessionId: sessionId()},
      search: {from: fromView()},
    })
}

function SettingsButton(props: {sessionId: string}): JSX.Element {
  const link = useSettingsLink(() => props.sessionId)
  const open = useSettingsExitLink()
  const titleBar = useTitleBar()
  return (
    <Show when={titleBar?.().roomy ?? false}>
      <TitleBar.Fade
        asChild={(fadeProps) => (
          <Tooltip.Root>
            <Tooltip.Trigger
              {...fadeProps({class: `${BAR_ACTION} ${CURRENT}`})}
              asChild={(triggerProps) => (
                <Link
                  {...link()}
                  {...triggerProps({
                    class: cn(buttonClass({variant: 'ghost', size: 'none'})),
                    'aria-label': 'Settings',
                    'aria-current': open() === undefined ? undefined : 'page',
                  })}
                >
                  <SlidersHorizontal class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              )}
            />
            <Tooltip.Content>Settings</Tooltip.Content>
          </Tooltip.Root>
        )}
      />
    </Show>
  )
}

function SettingsRow(props: {sessionId: string}): JSX.Element {
  const exit = useSettingsExitLink()
  const link = useSettingsLink(() => props.sessionId)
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

function PositionRow(props: {place: Placement}): JSX.Element {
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
  const panel = usePanel()
  const settings = useSettings()
  return (
    <TitleBar.Fade
      asChild={(fadeProps) => (
        <span {...fadeProps({class: LIGHTS})}>
          <Show
            when={settings.surface !== 'dock'}
            fallback={<span class={`${LIGHT} trans-color-bg bg-error opacity-40`} aria-hidden="true" />}
          >
            <Tooltip.Root>
              <Tooltip.Trigger
                asChild={(triggerProps) => (
                  <Button
                    {...triggerProps({onClick: () => void panel.verbs.close()})}
                    variant="danger"
                    size="none"
                    class={LIGHT}
                    aria-label="Close chat"
                  />
                )}
              />
              <Tooltip.Content>Close chat</Tooltip.Content>
            </Tooltip.Root>
          </Show>
          <Tooltip.Root>
            <Tooltip.Trigger
              asChild={(triggerProps) => (
                <Link
                  {...props.popOut.link()}
                  {...triggerProps({onClick: props.popOut.click})}
                  class={POP_OUT_LIGHT}
                  aria-label="Pop out"
                />
              )}
            />
            <Tooltip.Content>Pop out</Tooltip.Content>
          </Tooltip.Root>
        </span>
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

export function SessionHeader(props: {views: readonly StatusBarView[]; session: SessionMeta | undefined}): JSX.Element {
  const params = sessionRoute.useParams()
  const router = useRouter()
  const {navigate, invalidate} = useWidgetAddress('session-header')
  const canGoBack = useCanGoBack()
  const pane = usePane()
  const announce = useAnnounce()
  const sessionMenu = useSessionMenu(() => params().sessionId)
  const pluginHost = usePluginHost()
  const coreItems = useCoreTitlebarItems()
  const newSession = () =>
    navigate(NEW_SESSION_LINK).then((arrived) => {
      if (arrived) announce('Started a new session')
    })
  const search = sessionRoute.useSearch()
  const chatShown = useMatch({from: '/panel/_authed/$sessionId/_chat', shouldThrow: false, select: () => true})
  const popOut = usePopOut(() => params().sessionId)
  showPopOutLost(() => (search().popOut === 'lost' ? params().sessionId : undefined), popOut)

  const usage = () => props.session?.usage ?? null
  const sessionName = () => props.session?.title || 'New session'
  const sessionDescription = () =>
    pane.isRefreshing() ? `${sessionName()}, refreshing the conversation` : sessionName()
  const sessionDescriptionId = createUniqueId()
  const optionsId = createUniqueId()
  let backButton: HTMLButtonElement | null = null

  const place = usePlacement()
  const working = () => pane.chat().runInProgress()
  const reload = () => {
    if (chatShown()) return pane.refresh()
    invalidate()
  }

  return (
    <TitleBar.Bar
      class={place.movable() ? BAR_MOVABLE : ''}
      {...(place.movable() ? place.api().getDragHandleProps({from: 'header'}) : {})}
    >
      <TitleBar.Start>
        <TrafficLights popOut={popOut} />
        <TitleBar.Fade
          asChild={(fadeProps) => (
            <Tooltip.Root>
              <Tooltip.Trigger
                {...fadeProps({class: ROW_BUTTON})}
                asChild={(triggerProps) => (
                  <Button
                    {...triggerProps({onClick: () => router.history.back()})}
                    ref={(element) => {
                      backButton = element
                    }}
                    variant="ghost"
                    size="none"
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
      </TitleBar.Start>
      <TitleBar.Center>
        <AddressBar
          sessionId={params().sessionId}
          session={props.session}
          views={props.views}
          working={working()}
          status={[...coreItems(), ...pluginHost.items(TitlebarItem).map((item) => item.value)]}
          onReload={reload}
          onStop={() => void pane.chat().stop()}
          actions={<SettingsButton sessionId={params().sessionId} />}
        >
          <SiteCard.Narrow>
            <SettingsRow sessionId={params().sessionId} />
          </SiteCard.Narrow>
          <Show when={place.positionable()}>
            <PositionRow place={place} />
          </Show>
        </AddressBar>
      </TitleBar.Center>
      <TitleBar.End>
        <TitleBar.Fade
          asChild={(fadeProps) => (
            <Tooltip.Root>
              <Tooltip.Trigger
                {...fadeProps({class: ROW_BUTTON})}
                asChild={(triggerProps) => (
                  <Link
                    {...NEW_SESSION_LINK}
                    {...triggerProps({
                      class: cn(buttonClass({variant: 'ghost', size: 'none'})),
                      'aria-label': 'New session',
                      onClick: () => announce('Started a new session'),
                    })}
                  >
                    <Plus class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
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
          closeOnEscape={false}
          onEscapeKeyDown={(event) => {
            event.stopPropagation()
            sessionMenu.setOpen(false)
          }}
          persistentElements={[() => backButton]}
        >
          <Show when={sessionMenu.open()}>
            <HoldForSessions />
          </Show>
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root ids={{trigger: optionsId}}>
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
                    session={props.session}
                    onActivate={sessionMenu.activate}
                    onNewSession={() => newSession()}
                  />
                </Suspense>
                <div class="py-0.5">
                  <hr class={RAIL_MENU_SEPARATOR} />
                </div>
                <Show when={hasContextUsage(usage())}>
                  <span class={RAIL_MENU_LABEL}>
                    <span class="block text-cap-box">Context</span>
                  </span>
                  <Suspense fallback={<UsagePending />}>
                    <ContextSummary usage={usage()} />
                  </Suspense>
                  <div class="py-0.5">
                    <hr class={RAIL_MENU_SEPARATOR} />
                  </div>
                </Show>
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
                        <RefreshCw class="block shrink-0" aria-hidden="true" />
                        Refresh the conversation
                      </Button>
                    )}
                  />
                </Show>
                <Link
                  {...popOut.link()}
                  class={cn(buttonClass({variant: 'plain', size: 'none'}), RAIL_MENU_ROW)}
                  onClick={popOut.click}
                >
                  <PictureInPicture2 class="block shrink-0" aria-hidden="true" />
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
  const {navigate} = useWidgetAddress('session-menu')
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
      navigate({
        to: '/panel/$sessionId/options',
        params: {sessionId: sessionId()},
        search: true,
        state: {sessionMenuOpened: true},
      })
      return
    }
    navigate({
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
      navigate({to: '/panel/$sessionId', params: {sessionId: sessionId()}, search: true})
      return
    }
    navigate({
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
