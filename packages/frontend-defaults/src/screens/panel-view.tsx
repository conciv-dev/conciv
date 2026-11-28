import {Outlet, createLazyRoute} from '@tanstack/solid-router'
import type {JSX} from 'solid-js'
import {PluginTabContent} from '../shell/plugin-surfaces.js'

export const PanelViewRoute = createLazyRoute('/panel/$sessionId/$view')({component: PanelView})

function PanelView(): JSX.Element {
  return (
    <>
      <PluginTabContent />
      <Outlet />
    </>
  )
}
