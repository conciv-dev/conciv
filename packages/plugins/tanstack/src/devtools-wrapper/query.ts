import {createElement, type ComponentProps} from 'react'
import {createRoot} from 'react-dom/client'
import {ReactQueryDevtools as Devtools, ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools'
import {announcePanel, wrapDevtools} from './wrap.js'

export * from '@tanstack/react-query-devtools'

announcePanel({devtool: 'query', createElement, createRoot, Panel: ReactQueryDevtoolsPanel})

export const ReactQueryDevtools: typeof Devtools = wrapDevtools(
  'query',
  (shown, props: ComponentProps<typeof Devtools>) => (shown ? createElement(Devtools, props) : null),
)
