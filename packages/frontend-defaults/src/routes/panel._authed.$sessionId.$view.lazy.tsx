import type {JSX} from 'solid-js'
import {PluginTabContent} from '../shell/plugin-surfaces.js'
import {createLazyFileRoute, Outlet} from '@tanstack/solid-router'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/$view')({component: PanelView})

function PanelView(): JSX.Element {
  return (
    <>
      <PluginTabContent />
      <Outlet />
    </>
  )
}
