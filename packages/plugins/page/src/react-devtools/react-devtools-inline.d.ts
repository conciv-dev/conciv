declare module 'react-devtools-inline/backend' {
  export type DevtoolsWall = {
    listen(onMessage: (data: unknown) => void): () => void
    send(event: string, payload: unknown, transferable?: readonly Transferable[]): void
  }

  export type DevtoolsRelay = {
    shutdown(): void
  }

  export function initialize(target: object): void
  // oxlint-disable-next-line conciv/banned-vocabulary -- react-devtools-inline's own export and option names
  export function createBridge(target: object, wall: DevtoolsWall): DevtoolsRelay
  // oxlint-disable-next-line conciv/banned-vocabulary -- react-devtools-inline's own export and option names
  export function activate(target: object, options?: {bridge?: DevtoolsRelay}): void
}

declare module 'react-devtools-inline/frontend' {
  import type {ComponentType} from 'react'

  export function initialize(pageWindow: Window): ComponentType
}
