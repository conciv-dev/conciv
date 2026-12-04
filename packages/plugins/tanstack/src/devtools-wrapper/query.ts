import {createElement, type ComponentProps} from 'react'
import {ReactQueryDevtools as Devtools} from '@tanstack/react-query-devtools'
import {wrapDevtools} from './wrap.js'

export * from '@tanstack/react-query-devtools'

export const ReactQueryDevtools: typeof Devtools = wrapDevtools(
  'query',
  (shown, props: ComponentProps<typeof Devtools>) => (shown ? createElement(Devtools, props) : null),
)
