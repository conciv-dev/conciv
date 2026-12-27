import {createMemo} from 'solid-js'
import {kebabCase} from 'es-toolkit'
import {linkOptions, useMatchRoute, useRouter, type NavigateOptions} from '@tanstack/solid-router'
import {createSettingsPages} from '@internal/frontend-app-api/plugin/settings-pages'
import {panelKey} from '@internal/frontend-app-api/plugin/panel-keys'
import type {StatusBarView} from '../pane/status-bar.js'
import type {AddressItem} from './address-item.js'
import {viewLinkOptions} from '../lib/view-link.js'
import {useWidgetAddress} from '../lib/navigate.js'

type Place = {item: AddressItem; open: () => boolean}

const PLUGINS_ROUTE = '/panel/_authed/$sessionId/settings/plugins'

function readSlug(label: string): string {
  return kebabCase(label.toLowerCase().replace(/['’]/g, ''))
}

function readChatPath(sessionName: string): string {
  const slug = readSlug(sessionName)
  return slug === '' ? '/chat' : `/chat/${slug}`
}

export function usePlaces(props: {
  sessionId: () => string
  views: () => readonly StatusBarView[]
  sessionName: () => string
}): {items: () => AddressItem[]; current: () => AddressItem | undefined} {
  const router = useRouter()
  const {navigate} = useWidgetAddress('places')
  const matchRoute = useMatchRoute()
  const settingsPages = createSettingsPages()
  const sections = Object.values({...router.routesById['/panel/_authed/$sessionId/settings'].children})
    .flatMap((section) => {
      const tab = section.options.staticData?.settingsTab
      return tab ? [{section, tab}] : []
    })
    .toSorted((left, right) => left.tab.order - right.tab.order)
  const place = (item: Omit<AddressItem, 'action'>, link: NavigateOptions, open: () => unknown): Place => ({
    item: {...item, action: () => navigate(link)},
    open: () => open() !== false,
  })
  const places = createMemo((): Place[] => {
    const sessionId = props.sessionId()
    const views = props.views().map((view) => {
      const link = viewLinkOptions(sessionId, view.id)
      const hint = view.id === 'chat' ? readChatPath(props.sessionName()) : `/${readSlug(view.label)}`
      return place(
        {value: `view:${view.id}`, label: view.label, group: 'This session', hint},
        link,
        matchRoute({...link, fuzzy: true}),
      )
    })
    const pages = settingsPages.pages().map((page) => {
      const link = linkOptions({
        to: '/panel/$sessionId/settings/plugins/$page',
        params: {sessionId, page: panelKey(page.plugin, page.value.id)},
      })
      return place(
        {
          value: `page:${link.params.page}`,
          label: page.value.title,
          group: 'Settings',
          hint: `/settings/plugins/${readSlug(page.value.title)}`,
        },
        link,
        matchRoute(link),
      )
    })
    const settings = sections.flatMap(({section, tab}) => {
      const link = linkOptions({to: section.to, params: {sessionId}})
      return [
        place(
          {value: section.id, label: tab.label, group: 'Settings', hint: `/settings/${section.path}`},
          link,
          matchRoute({...link, fuzzy: true}),
        ),
        ...(section.id === PLUGINS_ROUTE ? pages : []),
      ]
    })
    return [...views, ...settings]
  })
  return {
    items: () => places().map((entry) => entry.item),
    current: () => places().findLast((entry) => entry.open())?.item,
  }
}
