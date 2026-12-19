import {
  Outlet,
  createLazyFileRoute,
  type RegisteredRouter,
  type RouteById,
  linkOptions,
  useMatch,
  useRouter,
} from '@tanstack/solid-router'
import {Link} from '../lib/link.js'
import {useQueryClient} from '@conciv/client'
import {For, Show, createMemo, type JSX} from 'solid-js'
import {Switch, TabsPrimitive as Tabs} from '@conciv/ui-kit-system'
import {SettingsHeader} from '@internal/frontend-app-api/plugin/settings-layout'
import {MICRO} from '../settings/settings-ui.js'
import type {SettingsScope} from '@conciv/protocol'
import {usePluginListChange} from '../runtime/plugin/root.js'
import {createSettingsPages} from '@internal/frontend-app-api/plugin/settings-pages'
import {panelKey} from '@internal/frontend-app-api/plugin/panel-keys'
import type {IconName} from '@conciv/frontend-plugin-api'
import {Icon} from '@conciv/ui-kit-chat'
import {Route as SettingsRoute} from './panel._authed.$sessionId.settings'
import {CHAT_INSET_END} from '../pane/inset-classes.js'
import {useRpc} from '../app/engine-provider.js'
import {onEscape} from '../lib/escape.js'
import {useSettingsExitLink} from '../lib/view-link.js'

const PAGE = 'flex flex-1 flex-col min-h-0'
const SCOPE = 'min-h-11 px-1.5'
const SPLIT = 'flex flex-1 min-h-0 flex-row'
const RAIL =
  'relative flex flex-col shrink-0 gap-0.5 w-40 py-2.5 ps-chat-inset pe-2 overflow-x-hidden overflow-y-auto scrollbar-none border-e border-base'
const TAB =
  'group relative flex shrink-0 items-center pad-optical-2.5 rounded-sm bg-transparent border-none font-sans text-sm leading-inherit font-medium whitespace-nowrap text-start color-muted cursor-pointer trans-color hover:color-base data-selected:color-base data-focus-visible:outline-focus data-focus-visible:-outline-offset-2'
const TAB_ICON = 'shrink-0 group-data-selected:color-primary'
const INDICATOR =
  'rounded-sm bg-active left-$left top-$top w-$width h-$height [--transition-duration:300ms] [--transition-timing-function:var(--ease-expo)] motion-reduce:[--transition-duration:0ms] before:content-empty before:absolute before:start-0 before:top-1 before:bottom-1 before:w-0.5 before:rounded-pill before:bg-primary'
const SPACER = 'flex-1 min-h-3'
const BODY = `flex flex-1 min-h-0 min-w-0 flex-col overflow-y-auto py-3 ps-3 ${CHAT_INSET_END} focus-visible:outline-none`
const TAB_PAGE = 'flex shrink-0 flex-col gap-3 anim-rise *:shrink-0'
const FOOTER = 'flex shrink-0 items-center justify-between py-2.5 ps-chat-inset pe-3 border-bs border-base'
const SAVED_DOT = 'inline-block size-1.5 rounded-pill bg-success'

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
  linkOptions({to: section.to, params: {sessionId}})
const pageLink = (sessionId: string, page: string) =>
  linkOptions({to: '/panel/$sessionId/settings/plugins/$page', params: {sessionId, page}})

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings')({component: SettingsLayout})

function TabTrigger(props: {tab: SettingsTab}): JSX.Element {
  return (
    <Tabs.Trigger class={TAB} value={props.tab.id} asChild={(trigger) => <Link {...trigger()} {...props.tab.link} />}>
      <Icon name={props.tab.icon} class={TAB_ICON} />
      <span class="block text-cap-box">{props.tab.label}</span>
    </Tabs.Trigger>
  )
}

function SettingsLayout(): JSX.Element {
  const params = Route.useParams()
  const router = useRouter()
  const openedPage = useMatch({
    from: '/panel/_authed/$sessionId/settings/plugins/$page',
    shouldThrow: false,
    select: (match) => match.params.page,
  })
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
        const selected = useMatch({from: section.id, shouldThrow: false, select: () => true})
        return {id: section.path, ...face, link, selected}
      }),
  )
  const {utils} = useRpc()
  const queryClient = useQueryClient()
  usePluginListChange(() => void queryClient.invalidateQueries({queryKey: utils.plugin.list.key()}))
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
        selected: () => openedPage() === page,
      }
    }),
  )
  const tabs = () => [...pageTabs(), ...sectionTabs()]
  const current = () => tabs().find((tab) => tab.selected())?.id ?? 'general'
  const select = (id: string) => {
    const tab = tabs().find((candidate) => candidate.id === id)
    if (tab) void router.navigate(tab.link)
  }
  const exit = useSettingsExitLink()
  const escape = onEscape(() => {
    const link = exit()
    if (link) void router.navigate(link)
  })
  const changeScope = (scope: SettingsScope) =>
    void router.navigate({to: '.', search: (previous) => ({...previous, scope})})
  return (
    <div class={PAGE} onKeyDown={escape}>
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
          <span class="ps-1.5">Saved automatically</span>
        </span>
      </footer>
    </div>
  )
}
