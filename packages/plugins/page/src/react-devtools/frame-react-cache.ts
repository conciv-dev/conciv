import {__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as internals} from 'react'

export function unstable_getCacheForType<T>(resourceType: () => T): T {
  const dispatcher = internals.A
  return dispatcher === null ? resourceType() : dispatcher.getCacheForType(resourceType)
}
