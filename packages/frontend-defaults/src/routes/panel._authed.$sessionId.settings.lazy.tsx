import {
  Outlet,
  createLazyFileRoute,
  type RegisteredRouter,
  type RouteById,
  linkOptions,
  useMatchRoute,
  useRouter,
  useRouterState,
} from '@tanstack/solid-router'
import {Link} from '../lib/link.js'
import {For, Show, createMemo, type JSX} from 'solid-js'
import {Switch, TabsPrimitive as Tabs} from '@conciv/ui-kit-system'
import {SettingsHeader} from '@internal/frontend-app-api/plugin/settings-layout'
import {MICRO} from '../settings/settings-ui.js'
import type {SettingsScope} from '@conciv/protocol'
import {useAppData, useAppQueryClient} from '../app/context.js'
import {usePluginListChange} from '../runtime/plugin/root.js'
import {createSettingsPages} from '@internal/frontend-app-api/plugin/settings-pages'
import {panelKey} from '@internal/frontend-app-api/plugin/panel-keys'
import type {IconName} from '@conciv/frontend-plugin-api'
import {Icon} from '@conciv/ui-kit-chat'
import {Route as SettingsRoute} from './panel._authed.$sessionId.settings'

const PAGE = 'flex flex-1 flex-col min-h-0'
const SCOPE = 'min-h-11 px-1.5'
const SPLIT = 'flex flex-1 min-h-0 flex-row'
const RAIL =
  'relative flex flex-col shrink-0 gap-0.5 w-37.5 py-2.5 ps-chat-inset pe-2 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [border-inline-end:1px_solid_var(--chat-line-soft)]'
const TAB =
  'group relative z-1 flex shrink-0 items-center gap-2.25 py-2 px-2.5 rounded-chat-sm bg-transparent [border:none] font-chat text-[0.78125rem] font-medium whitespace-nowrap text-start text-chat-text-2 cursor-pointer trans-color hover:text-chat-text-hi data-[selected]:text-chat-text-hi data-[focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] data-[focus-visible]:[outline-offset:-0.125rem]'
const TAB_ICON = 'size-3.75 shrink-0 group-data-[selected]:text-chat-accent'
const INDICATOR =
  'rounded-chat-sm bg-chat-fill-strong [left:var(--left)] [top:var(--top)] [width:var(--width)] [height:var(--height)] [--transition-duration:var(--chat-duration-slow)] [--transition-timing-function:var(--chat-ease-expo)] before:content-[""] before:absolute before:start-0 before:top-1.25 before:bottom-1.25 before:w-0.5 before:rounded-chat-pill before:bg-chat-accent'
const SPACER = 'flex-1 min-h-3'
const BODY =
  'flex flex-1 min-h-0 min-w-0 flex-col overflow-y-auto py-3.5 ps-3.5 pe-chat-inset focus-visible:outline-none'
const TAB_PAGE = 'flex shrink-0 flex-col gap-3.5 anim-rise [&>*]:shrink-0'
const FOOTER =
  'flex h-8.5 shrink-0 items-center justify-between ps-chat-inset pe-3 [border-block-start:1px_solid_var(--chat-line-soft)]'
const SAVED_DOT = 'inline-block size-1.5 me-1.5 rounded-chat-pill bg-chat-success'
const ROUTE = `${MICRO} min-w-0 ps-3 truncate`

type SettingsTab = {
  id: string
  label: string
  icon: IconName
  pinned?: true
  selected: () => unknown
  link: ReturnType<typeof sectionLink> | ReturnType<typeof pageLink>
}

type SettingsSection = NonNullable<RouteById<RegisteredRouter['routeTree'], typeof SettingsRoute.id>['children']>

const sectionLink = (sessionId: string, section: SettingsSection[keyof SettingsSection]) =>
  linkOptions({to: section.to, params: {sessionId}, replace: true})
const pageLink = (sessionId: string, page: string) =>
  linkOptions({to: '/panel/$sessionId/settings/plugins/$page', params: {sessionId, page}, replace: true})

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings')({component: SettingsLayout})

function TabTrigger(props: {tab: SettingsTab}): JSX.Element {
  return (
    <Tabs.Trigger class={TAB} value={props.tab.id} asChild={(trigger) => <Link {...trigger()} {...props.tab.link} />}>
      <Icon name={props.tab.icon} class={TAB_ICON} />
      {props.tab.label}
    </Tabs.Trigger>
  )
}

function SettingsLayout(): JSX.Element {
  const params = Route.useParams()
  const router = useRouter()
  const matchRoute = useMatchRoute()
  const navigating = useRouterState({select: (state) => state.status === 'pending'})
  const opened = (link: SettingsTab['link'], fuzzy: boolean) => {
    const next = matchRoute({...link, fuzzy, includeSearch: false, pending: true})
    const settled = matchRoute({...link, fuzzy, includeSearch: false})
    return () => (navigating() ? next() : settled())
  }
  const search = Route.useSearch()
  const sectionTabs = createMemo(() =>
    Object.values({...router.routesById[SettingsRoute.id].children})
      .flatMap((section) => {
        const face = section.options.staticData?.settingsTab
        return face ? [{section, face}] : []
      })
      .sort((a, b) => a.face.order - b.face.order)
      .map(({section, face}): SettingsTab => {
        const link = sectionLink(params().sessionId, section)
        return {id: section.path, ...face, link, selected: opened(link, true)}
      }),
  )
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  usePluginListChange(() => void queryClient.invalidateQueries({queryKey: appData.utils.plugin.list.key()}))
  const settingsPages = createSettingsPages()
  const pageTabs = createMemo(() =>
    settingsPages.pages().map((item): SettingsTab => {
      const page = panelKey(item.plugin, item.value.id)
      const link = pageLink(params().sessionId, page)
      return {
        id: `plugins/${page}`,
        label: item.value.title,
        icon: item.value.icon ?? 'puzzle',
        link,
        selected: opened(link, false),
      }
    }),
  )
  const tabs = () => [...pageTabs(), ...sectionTabs()]
  const current = () => tabs().find((tab) => tab.selected())?.id ?? 'general'
  const select = (id: string) => {
    const tab = tabs().find((candidate) => candidate.id === id)
    if (tab) void router.navigate(tab.link)
  }
  const changeScope = (scope: SettingsScope) =>
    void router.navigate({to: '.', search: (previous) => ({...previous, scope}), replace: true})
  return (
    <div class={PAGE}>
      <SettingsHeader
        class="ps-chat-inset pe-3"
        title="Settings"
        actions={
          <Switch.Root
            class={SCOPE}
            checked={search().scope === 'global'}
            onCheckedChange={(details) => changeScope(details.checked ? 'global' : 'project')}
          >
            <Switch.Label>All projects</Switch.Label>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Switch.HiddenInput />
          </Switch.Root>
        }
      />
      <Tabs.Root
        class={SPLIT}
        value={current()}
        orientation="vertical"
        onValueChange={(details, change) => change.event?.type !== 'click' && select(details.value)}
      >
        <Tabs.List class={RAIL} aria-label="Settings sections">
          <Tabs.Indicator class={INDICATOR} />
          <For each={[...sectionTabs().filter((tab) => !tab.pinned), ...pageTabs()]}>
            {(tab) => <TabTrigger tab={tab} />}
          </For>
          <span class={SPACER} aria-hidden="true" />
          <For each={sectionTabs().filter((tab) => tab.pinned)}>{(tab) => <TabTrigger tab={tab} />}</For>
        </Tabs.List>
        <Tabs.Content class={BODY} value={current()}>
          <Show when={current()} keyed>
            <div class={TAB_PAGE}>
              <Outlet />
            </div>
          </Show>
        </Tabs.Content>
      </Tabs.Root>
      <footer class={FOOTER}>
        <span class={MICRO}>
          <span class={SAVED_DOT} aria-hidden="true" />
          Saved automatically
        </span>
        <span class={ROUTE}>{`${SettingsRoute.fullPath}/${current()}`}</span>
      </footer>
    </div>
  )
}
