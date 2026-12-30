import {__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as internals} from 'react'

declare module 'react' {
  // oxlint-disable-next-line no-underscore-dangle -- react's own export name, which @types/react does not declare
  export const __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: {
    readonly A: {getCacheForType<T>(resourceType: () => T): T} | null | undefined
  }
}

const NO_DISPATCHER =
  'React DevTools asked React for a cache outside a render: react-dom holds the async dispatcher only while it renders, so there is no cache to read from here.'

export function unstable_getCacheForType<T>(resourceType: () => T): T {
  const dispatcher = internals.A
  if (dispatcher == null) throw new Error(NO_DISPATCHER)
  return dispatcher.getCacheForType(resourceType)
}
