import {onCleanup} from 'solid-js'
import type {BaseContext} from '@conciv/frontend-plugin-api'

export function pageWarning(log: BaseContext['log'], message: string) {
  let count = 0
  onCleanup(() => {
    if (count > 1) log.warn({message, action: 'page', count})
  })
  return (fields: Record<string, unknown>) => {
    if (++count === 1) log.warn({message, action: 'page', ...fields})
    return count
  }
}
