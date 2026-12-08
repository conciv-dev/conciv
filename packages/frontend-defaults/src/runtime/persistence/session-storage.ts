import {log} from '@internal/log'
export function readSessionStorage(): Storage | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch (error) {
    log.error('this page has no sessionStorage', {action: 'persistence', cause: error})
    return undefined
  }
}
