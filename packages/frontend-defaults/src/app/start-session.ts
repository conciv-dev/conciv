import {useRouter} from '@tanstack/solid-router'
import {useAppData} from './context.js'
import {useNotices} from '../shell/notice-context.js'

const START_FAILED = 'Could not start a new session. Check that the engine is running, then try again.'

export function useStartFailed(): (error: unknown) => void {
  const notices = useNotices()
  const log = useRouter().options.context.log
  return (error) => {
    log.error('could not start a new session', {action: 'sessions', cause: error})
    notices.notify(START_FAILED, {tone: 'danger'})
  }
}

export function useStartSession(): () => Promise<{sessionId: string}> {
  const appData = useAppData()
  const startFailed = useStartFailed()
  return () =>
    appData.createSession().catch((error: unknown) => {
      startFailed(error)
      throw error
    })
}
