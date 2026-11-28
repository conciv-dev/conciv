import type {Component} from 'solid-js'
import type {AnyRouter, LazyRoute, RouteById, RouteIds} from '@tanstack/solid-router'
import type {routeTree} from './routeTree.gen'
import {RootComponent} from './screens/root.js'
import {Closed} from './screens/closed.js'
import {PanelLayout} from './screens/panel.js'

type RouteTree = typeof routeTree

export type RouterIds = RouteIds<RouteTree>

type LazyRouteFn<TRouteId extends RouterIds> = () => Promise<LazyRoute<RouteById<RouteTree, TRouteId>>>

type EagerRoute = {readonly component: Component}

export type RouterMap = {
  [K in Exclude<RouterIds, '__root__'>]: LazyRouteFn<K> | EagerRoute | null
}

export const routeMap: RouterMap = {
  '/': {component: Closed},
  '/panel': {component: PanelLayout},
  '/panel/latest': null,
  '/panel/connect': () => import('./screens/panel-connect.js').then((screen) => screen.PanelConnectRoute),
  '/panel/$sessionId': () => import('./screens/panel-session.js').then((screen) => screen.PanelSessionRoute),
  '/panel/$sessionId/_chat': () => import('./screens/panel-chat.js').then((screen) => screen.PanelChatRoute),
  '/panel/$sessionId/_chat/': null,
  '/panel/$sessionId/_chat/options': null,
  '/panel/$sessionId/$view': () => import('./screens/panel-view.js').then((screen) => screen.PanelViewRoute),
  '/panel/$sessionId/$view/options': null,
  '/panel/$sessionId_/settings': () => import('./screens/settings.js').then((screen) => screen.SettingsLayoutRoute),
  '/panel/$sessionId_/settings/': null,
  '/panel/$sessionId_/settings/general': () =>
    import('./screens/settings-general.js').then((screen) => screen.SettingsGeneralRoute),
  '/panel/$sessionId_/settings/shortcuts': () =>
    import('./screens/settings-shortcuts.js').then((screen) => screen.SettingsShortcutsRoute),
  '/panel/$sessionId_/settings/advanced': () =>
    import('./screens/settings-advanced.js').then((screen) => screen.SettingsAdvancedRoute),
  '/panel/$sessionId_/settings/advanced/reset': () =>
    import('./screens/settings-reset.js').then((screen) => screen.SettingsResetRoute),
  '/panel/$sessionId_/settings/plugins': null,
  '/panel/$sessionId_/settings/plugins/': () =>
    import('./screens/settings-plugins.js').then((screen) => screen.SettingsPluginsRoute),
  '/panel/$sessionId_/settings/plugins/$page': () =>
    import('./screens/settings-plugin-page.js').then((screen) => screen.SettingsPluginPageRoute),
  '/quick': () => import('./screens/quick.js').then((screen) => screen.QuickRoute),
  '/pip/$sessionId': () => import('./screens/pip.js').then((screen) => screen.PipRoute),
}

export function bindRouteMap(router: AnyRouter): void {
  router.routesById['__root__'].update({component: RootComponent})
  Object.entries(routeMap).forEach(([id, binding]) => {
    if (binding === null) return
    const route = router.routesById[id]
    if (typeof binding === 'function') {
      route.lazy(binding)
      return
    }
    route.update({component: binding.component})
  })
}
