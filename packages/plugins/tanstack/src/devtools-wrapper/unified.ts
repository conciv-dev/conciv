import {wrapDevtools} from './wrap.js'
import {type ComponentProps, createElement} from 'react'
import {TanStackDevtools as Devtools} from '@tanstack/react-devtools'

export * from '@tanstack/react-devtools'

export const TanStackDevtools: typeof Devtools = wrapDevtools(
  'unified',
  (placement: ComponentProps<typeof Devtools>) => placement.config?.position ?? 'bottom-right',
  (shown, props: ComponentProps<typeof Devtools>) =>
    createElement(Devtools, {...props, key: String(shown), config: {...props.config, triggerHidden: !shown}}),
)
