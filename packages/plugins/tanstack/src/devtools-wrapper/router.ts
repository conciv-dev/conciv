import {createElement, type ComponentProps} from 'react'
import {TanStackRouterDevtools as Devtools} from '@tanstack/react-router-devtools'
import {wrapDevtools} from './wrap.js'

export * from '@tanstack/react-router-devtools'

export const TanStackRouterDevtools: typeof Devtools = wrapDevtools(
  'router',
  (shown, props: ComponentProps<typeof Devtools>) => (shown ? createElement(Devtools, props) : null),
)
