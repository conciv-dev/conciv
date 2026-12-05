import {createElement, type ComponentProps} from 'react'
import {createRoot} from 'react-dom/client'
import {TanStackRouterDevtools as Devtools, TanStackRouterDevtoolsPanel} from '@tanstack/react-router-devtools'
import {announcePanel, wrapDevtools} from './wrap.js'

export * from '@tanstack/react-router-devtools'

announcePanel({devtool: 'router', createElement, createRoot, Panel: TanStackRouterDevtoolsPanel})

export const TanStackRouterDevtools: typeof Devtools = wrapDevtools(
  'router',
  (placement: ComponentProps<typeof Devtools>) => placement.position ?? 'bottom-left',
  (shown, props: ComponentProps<typeof Devtools>) => (shown ? createElement(Devtools, props) : null),
)
