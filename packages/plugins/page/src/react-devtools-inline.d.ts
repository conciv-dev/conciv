declare module 'react-devtools-inline/backend' {
  export function initialize(target: object): void
  export function activate(target: object): void
}

declare module 'react-devtools-inline/frontend' {
  import type {ComponentType} from 'react'

  export function initialize(windowOrGlobal: Window): ComponentType
}
